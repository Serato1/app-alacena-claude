import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { ArrowRight, Check, Copy, LogOut, MessageCircle, Plus, Share2, Users } from "lucide-react";
import { supabase } from "../lib/supabase";
import { errorMessage } from "../lib/alacena";
import { Logo } from "../components/Logo";
import { AuthCard } from "./AuthGate";
import { HouseholdContext } from "./household";
import { SessionUIContext } from "./session";

type Household = { id: string; name: string; owner_id: string };
type Member = { user_id: string; display_name: string };
type Invitation = { id: string; email: string; expires_at: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function HouseholdGate({ session, children }: { session: Session; children: (id: string, s: Session) => ReactNode }) {
  const [households, setHouseholds] = useState<Household[]>([]);
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [managing, setManaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newName, setNewName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [createdCode, setCreatedCode] = useState("");
  const [createdFor, setCreatedFor] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const activeRef = useRef(activeId);
  activeRef.current = activeId;

  const storageKey = `alacena-household:${session.user.id}`;
  const active = households.find((h) => h.id === activeId);
  const isOwner = active?.owner_id === session.user.id;

  const loadHouseholds = useCallback(async () => {
    const { data, error: e } = await supabase.from("households").select("id,name,owner_id").order("created_at");
    if (e) throw e;
    const list = (data ?? []) as Household[];
    setHouseholds(list);
    setActiveId((current) => {
      let wanted = current;
      try {
        wanted ||= localStorage.getItem(storageKey) ?? "";
      } catch {
        /* ignorar */
      }
      return list.some((h) => h.id === wanted) ? wanted : (list[0]?.id ?? "");
    });
  }, [storageKey]);

  useEffect(() => {
    let alive = true;
    const run = () =>
      void loadHouseholds()
        .catch((e) => {
          if (alive) setError(errorMessage(e));
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    run();
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    const timer = window.setInterval(onVisible, 30000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadHouseholds]);

  useEffect(() => {
    setCreatedCode("");
    setMembers([]);
    setInvitations([]);
    setInviteEmail("");
    try {
      if (activeId) localStorage.setItem(storageKey, activeId);
    } catch {
      /* ignorar */
    }
  }, [activeId, storageKey]);

  const loadMembers = useCallback(async () => {
    if (!activeId) return;
    const m = await supabase.from("household_members").select("user_id,display_name").eq("household_id", activeId);
    if (m.error) throw m.error;
    if (activeRef.current !== activeId) return;
    setMembers((m.data ?? []) as Member[]);
    if (isOwner) {
      const inv = await supabase
        .from("household_invitations")
        .select("id,email,expires_at")
        .eq("household_id", activeId)
        .is("used_at", null)
        .gt("expires_at", new Date().toISOString());
      if (inv.error) throw inv.error;
      if (activeRef.current !== activeId) return;
      setInvitations((inv.data ?? []) as Invitation[]);
    }
  }, [activeId, isOwner]);

  useEffect(() => {
    if (managing) loadMembers().catch((e) => setError(errorMessage(e)));
  }, [managing, loadMembers]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function createHousehold() {
    const res = await supabase.rpc("create_household", { household_name: newName.trim() });
    if (res.error) throw res.error;
    await loadHouseholds();
    setActiveId(res.data as string);
    setNewName("");
    setManaging(false);
  }

  async function acceptInvitation() {
    const code = inviteCode.trim();
    if (!UUID_RE.test(code)) throw new Error("Pega el código completo de la invitación.");
    const res = await supabase.rpc("accept_household_invitation", { invitation_token: code });
    if (res.error) throw res.error;
    await loadHouseholds();
    setActiveId(res.data as string);
    setInviteCode("");
    setManaging(false);
  }

  if (loading) {
    return (
      <AuthCard>
        <p role="status">Buscando tus hogares…</p>
      </AuthCard>
    );
  }

  const showManagement = !active || managing;

  const signOut = () =>
    void run(async () => {
      const r = await supabase.auth.signOut();
      if (r.error) throw r.error;
      clearLocalHouseholdData();
    });

  if (!showManagement) {
    return (
      <SessionUIContext.Provider
        value={{
          email: session.user.email ?? "",
          households,
          activeId,
          switchTo: (id) => {
            setActiveId(id);
            setError("");
          },
          openManage: () => setManaging(true),
          signOut,
        }}
      >
        <HouseholdContext.Provider value={active.id} key={`${session.user.id}:${active.id}`}>
          {error && (
            <div className="ha-error ha-banner" role="alert">
              {error}
              <button className="ha-small" disabled={busy} onClick={() => void run(loadHouseholds)}>
                Reintentar
              </button>
            </div>
          )}
          {children(active.id, session)}
        </HouseholdContext.Provider>
      </SessionUIContext.Provider>
    );
  }

  return (
    <div className="ha-shell">
      <header className="ala-topbar">
        <div className="ala-topbar-inner">
          {active ? (
            <button className="ala-back-btn" onClick={() => setManaging(false)} aria-label={`Volver a ${active.name}`}>
              ←
            </button>
          ) : (
            <Logo size={34} />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="ala-home-label">Kasa</div>
            <div className="ala-home-name">Hogares e invitaciones</div>
          </div>
          <button className="ala-signout-btn" disabled={busy} onClick={signOut}>
            <LogOut size={16} /> Salir
          </button>
        </div>
      </header>

      {error && (
        <div className="ha-error ha-banner" role="alert">
          {error}
          <button className="ha-small" disabled={busy} onClick={() => void run(loadHouseholds)}>
            Reintentar
          </button>
        </div>
      )}

      {showManagement ? (
        <main className="ha-management">
          <span className="ha-eyebrow">TU CUENTA · {session.user.email}</span>
          <h1>{active ? "Tus hogares" : "Dale un lugar a tu hogar"}</h1>
          <p>Crea tu casa o acepta una invitación. Cada hogar tiene su propia despensa y lista de compras.</p>
          {households.length > 0 && (
            <div className="ala-menu-group" style={{ marginTop: 8 }}>
              {households.map((h) => (
                <button
                  key={h.id}
                  className="ala-menu-row"
                  onClick={() => {
                    setActiveId(h.id);
                    setError("");
                    setManaging(false);
                  }}
                >
                  <span className="ala-menu-icon">🏠</span>
                  <span style={{ flex: 1, textAlign: "left", minWidth: 0 }}>
                    <span style={{ display: "block", fontWeight: 800, fontSize: 15 }}>{h.name}</span>
                    <span style={{ display: "block", fontSize: 12.5, color: "var(--c-textMuted)" }}>
                      {h.id === activeId ? "Hogar actual · toca para volver" : "Toca para entrar"}
                      {h.owner_id === session.user.id ? " · Administras este hogar" : ""}
                    </span>
                  </span>
                  <ArrowRight size={18} color="var(--c-green)" />
                </button>
              ))}
            </div>
          )}
          <div className="ha-grid">
            <section className="ha-panel">
              <h2>
                <Plus size={20} /> Crear un hogar
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(createHousehold);
                }}
              >
                <label htmlFor="home-name">Nombre del hogar</label>
                <input
                  id="home-name"
                  maxLength={80}
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Casa de mamá"
                />
                <button className="ha-button" disabled={busy || !newName.trim()}>
                  Crear hogar
                </button>
              </form>
            </section>
            <section className="ha-panel">
              <h2>
                <Users size={20} /> Tengo una invitación
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(acceptInvitation);
                }}
              >
                <label htmlFor="invite-code">Código de invitación</label>
                <input
                  id="invite-code"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Pega el código que te compartieron"
                />
                <p className="ha-caption">Usa la cuenta del correo al que te invitaron.</p>
                <button className="ha-button ha-secondary" disabled={busy}>
                  Unirme al hogar
                </button>
              </form>
            </section>
          </div>

          {active && (
            <section className="ha-panel">
              <h2>Integrantes de {active.name}</h2>
              <ul className="ha-members">
                {members.map((m) => (
                  <li key={m.user_id}>
                    <span>
                      {m.display_name}
                      {m.user_id === active.owner_id && <small>Administración</small>}
                    </span>
                    {isOwner && m.user_id !== session.user.id && (
                      <button
                        className="ha-small"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`¿Quitar el acceso de ${m.display_name} a ${active.name}?`)) return;
                          void run(async () => {
                            const r = await supabase.rpc("remove_household_member", { target: activeId, member_id: m.user_id });
                            if (r.error) throw r.error;
                            await loadMembers();
                          });
                        }}
                      >
                        Quitar acceso
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              {isOwner && (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => {
                        setCreatedCode("");
                        const email = inviteEmail.trim();
                        const r = await supabase.rpc("invite_household_member", { target: activeId, invited_email: email });
                        if (r.error) throw r.error;
                        setCreatedCode(String(r.data));
                        setCreatedFor(email);
                        await loadMembers();
                      });
                    }}
                  >
                    <label htmlFor="invite-email">Invitar a un familiar por su correo</label>
                    <input
                      id="invite-email"
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="familiar@correo.com"
                    />
                    <button className="ha-button" disabled={busy}>
                      Generar invitación
                    </button>
                  </form>
                  {createdCode && <InviteShare code={createdCode} household={active.name} email={createdFor} />}
                  {invitations.length > 0 && (
                    <>
                      <h3>Invitaciones pendientes</h3>
                      <ul className="ha-members">
                        {invitations.map((inv) => (
                          <li key={inv.id}>
                            <span>
                              {inv.email}
                              <small>Vence {new Date(inv.expires_at).toLocaleDateString("es-CL")}</small>
                            </span>
                            <button
                              className="ha-small"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  const r = await supabase.rpc("revoke_household_invitation", { invitation_id: inv.id });
                                  if (r.error) throw r.error;
                                  setCreatedCode("");
                                  await loadMembers();
                                })
                              }
                            >
                              Cancelar
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </section>
          )}
        </main>
      ) : null}
    </div>
  );
}

function inviteMessage(household: string, code: string, email: string) {
  return [
    `Te invito a nuestra despensa "${household}" en Kasa.`,
    "",
    `1. Entra a ${window.location.origin}`,
    `2. Inicia sesión con ${email}`,
    "3. Pega este código de invitación:",
    code,
    "",
    "El código sirve una sola vez y vence en 7 días.",
  ].join("\n");
}

function InviteShare({ code, household, email }: { code: string; household: string; email: string }) {
  const [copied, setCopied] = useState<"codigo" | "texto" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function copy(text: string, what: "codigo" | "texto") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setError(null);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setError("No pudimos copiarlo. Selecciona el código y cópialo tú.");
    }
  }

  async function share() {
    const text = inviteMessage(household, code, email);
    if (navigator.share) {
      try {
        await navigator.share({ title: "Invitación a Kasa", text });
        return;
      } catch {
        /* cancelado: copiamos */
      }
    }
    await copy(text, "texto");
  }

  return (
    <div className="ha-success" role="status">
      <p>
        Invitación creada para <strong>{email}</strong>. Sirve una sola vez, vence en 7 días y solo funciona con ese correo.
      </p>
      <code className="ha-code">{code}</code>
      <div className="ha-compartir">
        <button type="button" className="ha-small" onClick={() => void copy(code, "codigo")}>
          {copied === "codigo" ? <Check size={15} /> : <Copy size={15} />}
          {copied === "codigo" ? "Copiado" : "Copiar código"}
        </button>
        <button
          type="button"
          className="ha-small"
          onClick={() =>
            window.open(`https://wa.me/?text=${encodeURIComponent(inviteMessage(household, code, email))}`, "_blank", "noopener,noreferrer")
          }
        >
          <MessageCircle size={15} /> WhatsApp
        </button>
        <button type="button" className="ha-small" onClick={() => void share()}>
          <Share2 size={15} />
          {copied === "texto" ? "Mensaje copiado" : "Compartir"}
        </button>
      </div>
      {error && <p className="ha-caption">{error}</p>}
    </div>
  );
}

/** Al cerrar sesión se borran las copias locales del hogar (datos y conversación con el asistente). */
export function clearLocalHouseholdData() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith("kasa-datos:") || k.startsWith("kasa-chat:") || k.startsWith("kasa-mi-plata:") || k.startsWith("alacena-carro:")) localStorage.removeItem(k);
    }
  } catch {
    /* sin almacenamiento */
  }
}
