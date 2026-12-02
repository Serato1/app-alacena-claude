import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AVATARS, C, PROFILE_KEY, type Profile } from "../lib/alacena";
import { loadSoundPref, play, setSoundPref, vibrate } from "../lib/sound";
import { useAlacena } from "../lib/useAlacena";
import { Logo } from "../components/Logo";
import { Inicio } from "./tabs/Inicio";
import { Despensa } from "./tabs/Despensa";
import { Compras } from "./tabs/Compras";
import { Hogar } from "./tabs/Hogar";

export type Tab = "inicio" | "despensa" | "comprar" | "hogar";

export function MainApp({ householdId, session }: { householdId: string; session: Session }) {
  const profileKey = `${PROFILE_KEY}:${session.user.id}`;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [tab, setTab] = useState<Tab>("inicio");
  const { data, loaded, actions, error, retry } = useAlacena(profile, householdId);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => setSoundOn(loadSoundPref()), []);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(profileKey);
      if (raw) setProfile(JSON.parse(raw));
      else setEditingProfile(true);
    } catch {
      setEditingProfile(true);
    }
    setProfileLoaded(true);
  }, [profileKey]);

  function saveProfile(p: Profile) {
    setProfile(p);
    setEditingProfile(false);
    try {
      localStorage.setItem(profileKey, JSON.stringify(p));
    } catch {
      /* ignorar */
    }
  }

  if (error && !loaded) {
    return (
      <div className="ha-management">
        <h1>No pudimos cargar tu despensa</h1>
        <p role="alert">{error}</p>
        <button className="ha-button" onClick={() => void retry()}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!profileLoaded || !loaded) {
    return (
      <div style={{ minHeight: "70vh", display: "grid", placeItems: "center", color: C.textMuted }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <div className="ala-pulse">
            <Logo size={56} />
          </div>
          Cargando alacena…
        </div>
      </div>
    );
  }
  if (editingProfile) {
    const meta = session.user.user_metadata as { full_name?: string; name?: string } | undefined;
    const suggested = (meta?.full_name || meta?.name || "").split(" ")[0] ?? "";
    return (
      <ProfileSetup
        initial={profile ?? { name: suggested, avatar: "🙂" }}
        onSave={saveProfile}
        onCancel={profile ? () => setEditingProfile(false) : null}
      />
    );
  }

  return (
    <div style={{ background: C.bg, paddingBottom: "calc(84px + env(safe-area-inset-bottom))", color: C.text }}>
      {error && (
        <div className="ha-error ha-banner" role="alert">
          {error}
          <button className="ha-small" onClick={() => void retry()}>
            Reintentar
          </button>
        </div>
      )}
      <Header
        tab={tab}
        profile={profile}
        onEditProfile={() => setEditingProfile(true)}
        soundOn={soundOn}
        onToggleSound={() => {
          setSoundPref(!soundOn);
          setSoundOn(!soundOn);
        }}
      />
      <div className="ala-view" style={{ padding: "16px 14px", maxWidth: 560, margin: "0 auto" }} key={tab}>
        {tab === "inicio" && <Inicio data={data} profileName={profile?.name ?? null} onGo={setTab} />}
        {tab === "despensa" && <Despensa data={data} actions={actions} />}
        {tab === "comprar" && <Compras data={data} actions={actions} />}
        {tab === "hogar" && <Hogar data={data} actions={actions} />}
      </div>
      <TabBar tab={tab} setTab={setTab} />
    </div>
  );
}

function ProfileSetup({
  initial,
  onSave,
  onCancel,
}: {
  initial: Profile;
  onSave: (p: Profile) => void;
  onCancel: (() => void) | null;
}) {
  const [name, setName] = useState(initial.name);
  const [avatar, setAvatar] = useState(initial.avatar);
  const [shake, setShake] = useState(false);
  return (
    <div className="ala-hero" style={{ minHeight: "calc(100dvh - 70px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className={`ala-pop${shake ? " ala-shake" : ""}`} style={{ background: C.card, borderRadius: 24, padding: 26, width: "100%", maxWidth: 400, boxShadow: "0 24px 80px rgba(0,0,0,0.25)" }}>
        <Logo size={48} />
        <h1 style={{ fontSize: 24, fontWeight: 800, color: C.text, margin: "16px 0 4px", letterSpacing: -0.5 }}>¿Quién eres?</h1>
        <div style={{ fontSize: 13.5, color: C.textMuted, marginBottom: 18 }}>
          Así sabremos quién agrega o quita cosas de la casa.
        </div>
        <input
          className="ala-input"
          placeholder="Tu nombre"
          aria-label="Tu nombre"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          style={{ width: "100%", fontSize: 15, marginBottom: 14 }}
        />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 22 }}>
          {AVATARS.map((a) => (
            <button
              className="ala-press"
              aria-label={`Avatar ${a}`}
              aria-pressed={a === avatar}
              onClick={() => {
                play("tap");
                setAvatar(a);
              }}
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                fontSize: 21,
                border: a === avatar ? `2px solid ${C.green}` : `1px solid ${C.border}`,
                background: a === avatar ? C.greenSoft : C.inputBg,
                cursor: "pointer",
              }}
              key={a}
            >
              {a}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {onCancel && (
            <button
              onClick={onCancel}
              style={{ flex: 1, padding: "12px 0", borderRadius: 12, border: `1px solid ${C.border}`, background: C.inputBg, fontWeight: 700, cursor: "pointer", color: C.text }}
            >
              Cancelar
            </button>
          )}
          <button
            className="ala-press"
            onClick={() => {
              if (!name.trim()) {
                play("error");
                setShake(true);
                setTimeout(() => setShake(false), 350);
                return;
              }
              play("add");
              onSave({ name: name.trim(), avatar });
            }}
            style={{ flex: 2, padding: "12px 0", borderRadius: 12, border: "none", background: C.green, color: "#fff", fontWeight: 700, cursor: "pointer" }}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

const TITLES: Record<Tab, [string, string]> = {
  inicio: ["Mi Alacena", "Un vistazo a cómo está tu casa"],
  despensa: ["Mi despensa", "Lo que tienes guardado en casa"],
  comprar: ["Compras", "Tu lista, precios y dónde comprar"],
  hogar: ["Hogar", "Mascotas, deseos y actividad de la casa"],
};

function Header({
  tab,
  profile,
  onEditProfile,
  soundOn,
  onToggleSound,
}: {
  tab: Tab;
  profile: Profile | null;
  onEditProfile: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}) {
  const [title, subtitle] = TITLES[tab];
  const glass = { background: "rgba(255,255,255,0.14)", border: "1px solid rgba(255,255,255,0.18)" };
  return (
    <div className="ala-hero" style={{ color: C.headerText, padding: "22px 18px 20px", borderRadius: "0 0 26px 26px" }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, letterSpacing: -0.6 }}>{title}</h1>
            <div style={{ fontSize: 13, color: C.headerSub, marginTop: 3 }}>{subtitle}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              className="ala-press"
              onClick={onToggleSound}
              aria-label={soundOn ? "Silenciar sonidos" : "Activar sonidos"}
              title={soundOn ? "Silenciar sonidos" : "Activar sonidos"}
              style={{ ...glass, width: 36, height: 36, borderRadius: "50%", color: "#fff", fontSize: 15, cursor: "pointer" }}
            >
              {soundOn ? "🔊" : "🔇"}
            </button>
            {profile && (
              <button
                className="ala-press"
                onClick={onEditProfile}
                aria-label="Editar mi perfil"
                style={{ ...glass, display: "flex", alignItems: "center", gap: 6, borderRadius: 20, padding: "5px 11px 5px 5px", cursor: "pointer" }}
              >
                <span style={{ width: 26, height: 26, borderRadius: "50%", background: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15 }}>
                  {profile.avatar}
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "#fff", maxWidth: 90, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {profile.name}
                </span>
              </button>
            )}
          </div>
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#CDEFE6", marginTop: 12, ...glass, borderRadius: 999, padding: "4px 10px" }}>
          <span className="ala-live" /> Sincronizado en tiempo real con tu hogar
        </div>
      </div>
    </div>
  );
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "inicio", label: "Inicio", icon: "🏠" },
  { id: "despensa", label: "Despensa", icon: "🥫" },
  { id: "comprar", label: "Compras", icon: "🛒" },
  { id: "hogar", label: "Hogar", icon: "🐾" },
];

function TabBar({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <nav
      aria-label="Secciones"
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 20,
        padding: "8px 12px calc(8px + env(safe-area-inset-bottom))",
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          pointerEvents: "auto",
          display: "flex",
          width: "100%",
          maxWidth: 520,
          background: "rgba(255,255,255,0.88)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          border: `1px solid ${C.border}`,
          borderRadius: 22,
          boxShadow: "0 10px 30px rgba(16,24,40,0.12)",
          padding: 5,
        }}
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              className={`ala-tab ala-press${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                if (!active) {
                  play("tap");
                  vibrate(8);
                }
                setTab(t.id);
                window.scrollTo({ top: 0 });
              }}
              style={{
                flex: 1,
                padding: "7px 0 6px",
                border: "none",
                borderRadius: 17,
                background: active ? C.greenSoft : "transparent",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 1,
                cursor: "pointer",
              }}
              key={t.id}
            >
              <span style={{ fontSize: 19, opacity: active ? 1 : 0.55 }}>{t.icon}</span>
              <span style={{ fontSize: 10.5, fontWeight: active ? 800 : 600, color: active ? C.green : C.textMuted }}>{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
