import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { AVATARS, C, PROFILE_KEY, type Profile } from "../lib/alacena";
import { loadSoundPref, play, setSoundPref, vibrate } from "../lib/sound";
import { useAlacena } from "../lib/useAlacena";
import { useSessionUI } from "../auth/session";
import { Logo } from "../components/Logo";
import { Segmented } from "../components/ui";
import { Inicio } from "./tabs/Inicio";
import { Despensa } from "./tabs/Despensa";
import { Donde, Lista, Precios } from "./tabs/Compras";
import { Actividad, Deseos, Mascotas } from "./tabs/Hogar";
import { Assistant } from "./Assistant";
import { Gastos } from "./Extras";
import { NotifyButton, ThemeRow } from "./Settings";
import { Ofertas, useNewOffersCount } from "./Ofertas";
import { Seguimiento } from "./Seguimiento";
import { activeCountry, detectedCountry, setActiveCountry } from "../lib/country";
import { COUNTRIES, formatMoney } from "../../shared/countries";
import { setUnitMoney } from "../../shared/units";

export type Tab = "inicio" | "lista" | "despensa" | "precios" | "ofertas" | "mas";
export type MoreView = null | "mascotas" | "deseos" | "actividad" | "ia" | "gastos" | "seguimiento" | "pais";

export function MainApp({ householdId, session }: { householdId: string; session: Session }) {
  const ui = useSessionUI();
  const profileKey = `${PROFILE_KEY}:${session.user.id}`;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [tab, setTab] = useState<Tab>("inicio");
  const [more, setMore] = useState<MoreView>(null);
  const [preciosView, setPreciosView] = useState<"buscar" | "donde">("buscar");
  const [assistant, setAssistant] = useState(false);
  const [homeMenu, setHomeMenu] = useState(false);
  const { data, loaded, actions, error, retry } = useAlacena(profile, householdId);
  // País del hogar (o el detectado en este dispositivo): moneda, supermercados y ofertas.
  setActiveCountry(data.interests?.country ?? null);
  const country = activeCountry();
  setUnitMoney(country.code === "CL" ? null : (n) => formatMoney(n, country.code));
  const newOffers = useNewOffersCount(data.interests);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => setSoundOn(loadSoundPref()), []);

  // Aviso de recordatorios al llegar su hora (mientras la app está abierta).
  const [dueToast, setDueToast] = useState<string | null>(null);
  const remindersRef = useRef(data.reminders);
  remindersRef.current = data.reminders;
  useEffect(() => {
    const key = `alacena-notified:${householdId}`;
    const check = () => {
      let seen: string[] = [];
      try {
        seen = JSON.parse(localStorage.getItem(key) ?? "[]");
      } catch {
        /* ignorar */
      }
      const due = remindersRef.current.filter((r) => !r.done && r.dueAt !== null && r.dueAt <= Date.now() && r.dueAt > Date.now() - 864e5 && !seen.includes(r.id));
      if (!due.length) return;
      const text = due.map((r) => r.text).join(" · ");
      setDueToast(text);
      play("feed");
      vibrate(200);
      try {
        if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("⏰ Kasa", { body: text, icon: "/icons/icon-192.png" });
      } catch {
        /* algunos teléfonos solo permiten avisos desde el service worker */
      }
      try {
        localStorage.setItem(key, JSON.stringify([...seen, ...due.map((r) => r.id)].slice(-200)));
      } catch {
        /* ignorar */
      }
    };
    check();
    const t = window.setInterval(check, 30000);
    return () => window.clearInterval(t);
  }, [householdId]);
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

  function go(t: Tab, sub?: MoreView) {
    if (t !== tab) {
      play("tap");
      vibrate(8);
    }
    setTab(t);
    setMore(sub ?? null);
    window.scrollTo({ top: 0 });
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
      <div style={{ minHeight: "80vh", display: "grid", placeItems: "center", color: C.textMuted }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <div className="ala-pulse">
            <Logo size={56} />
          </div>
          Cargando tu Kasa…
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

  const active = ui.households.find((h) => h.id === ui.activeId);

  let content: ReactNode;
  if (tab === "inicio") content = <Inicio data={data} actions={actions} profileName={profile?.name ?? null} onGo={go} onAssistant={() => setAssistant(true)} newOffers={newOffers} />;
  else if (tab === "lista")
    content = (
      <Page title="Lista de compras" subtitle="Anota lo que falta. Te avisamos si ya lo tienes en casa.">
        <Lista data={data} actions={actions} />
      </Page>
    );
  else if (tab === "despensa")
    content = (
      <Page title="Despensa" subtitle="Lo que tienes guardado en casa.">
        <Despensa data={data} actions={actions} />
      </Page>
    );
  else if (tab === "precios")
    content = (
      <Page title="Precios" subtitle="Compara supermercados. Se actualizan solos cada 10 minutos.">
        <Segmented
          value={preciosView}
          onChange={setPreciosView}
          options={[
            { id: "buscar", label: "🔍 Buscar un producto" },
            { id: "donde", label: "📍 ¿Dónde conviene?" },
          ]}
        />
        <div className="ala-view" key={preciosView}>
          {preciosView === "buscar" ? <Precios data={data} actions={actions} /> : <Donde data={data} />}
        </div>
      </Page>
    );
  else if (tab === "ofertas")
    content = (
      <Page title="Ofertas" subtitle="Descuentos de internet, elegidos para tu hogar.">
        <Ofertas data={data} actions={actions} />
      </Page>
    );
  else if (more === "pais")
    content = (
      <Page title="País del hogar" subtitle="Define la moneda, los supermercados y las ofertas que ves." onBack={() => setMore(null)}>
        <CountryPicker
          current={data.interests?.country ?? null}
          onPick={(code) => {
            void actions.saveCountry(code);
            setMore(null);
          }}
        />
      </Page>
    );
  else if (more === "seguimiento")
    content = (
      <Page title="Seguimiento de precios" subtitle="Te avisamos cuando bajan y si conviene comprar." onBack={() => setMore(null)}>
        <Seguimiento data={data} actions={actions} />
      </Page>
    );
  else if (more === "mascotas")
    content = (
      <Page title="Mascotas" subtitle="Cuánta comida les queda y para cuántos días." onBack={() => setMore(null)}>
        <Mascotas data={data} actions={actions} />
      </Page>
    );
  else if (more === "deseos")
    content = (
      <Page title="Deseos" subtitle="Cosas que quieren comprar más adelante." onBack={() => setMore(null)}>
        <Deseos data={data} actions={actions} />
      </Page>
    );
  else if (more === "actividad")
    content = (
      <Page title="Actividad" subtitle="Quién agregó, compró o quitó cada cosa." onBack={() => setMore(null)}>
        <Actividad data={data} />
      </Page>
    );
  else if (more === "gastos")
    content = (
      <Page title="Gastos del mes" subtitle="Lo que compraron, sumado por mes y categoría." onBack={() => setMore(null)}>
        <Gastos data={data} actions={actions} />
      </Page>
    );
  else if (more === "ia")
    content = (
      <Page title="Asistente con IA" subtitle="Gratis con una clave de Google Gemini (sin tarjeta)." onBack={() => setMore(null)}>
        <div className="ala-menu-group" style={{ padding: 16, fontSize: 14.5, lineHeight: 1.6 }}>
          <p style={{ margin: "0 0 10px" }}>
            Con la IA, el asistente entiende cualquier frase o nota de voz, responde preguntas (recetas, consejos, cuánto alcanza algo), crea recordatorios y
            cambia tus listas.
          </p>
          <ol style={{ margin: 0, paddingLeft: 20 }}>
            <li>
              Entra a <b>aistudio.google.com/apikey</b> con tu cuenta de Google y toca <b>“Create API key”</b>. Es gratis.
            </li>
            <li>Copia la clave (no la compartas por chat).</li>
            <li>
              En Netlify: <b>mi-alacena-app → Project configuration → Environment variables → Add a variable</b>. Key: <code>GEMINI_API_KEY</code>, Value: tu
              clave.
            </li>
            <li>Vuelve a publicar la app (Deploys → Trigger deploy) y listo.</li>
          </ol>
          <p style={{ margin: "10px 0 0", color: C.textMuted, fontSize: 13 }}>
            El plan gratuito de Google tiene un límite diario de uso, suficiente para una familia. Los mensajes al asistente se envían a Google para
            procesarlos.
          </p>
        </div>
      </Page>
    );
  else
    content = (
      <Page title="Más" subtitle={active ? `Hogar: ${active.name}` : undefined}>
        <MenuGroup>
          <MenuItem
            icon="📈"
            title="Seguimiento de precios"
            desc={data.tracked.length ? `${data.tracked.length} ${data.tracked.length === 1 ? "producto" : "productos"} · ¿sube o baja?` : "Sigue un producto y te avisamos si baja"}
            onClick={() => setMore("seguimiento")}
          />
          <MenuItem icon="💰" title="Gastos del mes" desc="Cuánto gastan y en qué" onClick={() => setMore("gastos")} />
          <MenuItem icon="🐾" title="Mascotas" desc="Comida y días que alcanza" onClick={() => setMore("mascotas")} />
          <MenuItem icon="⭐" title="Deseos" desc="Lista de cosas para más adelante" onClick={() => setMore("deseos")} />
          <MenuItem icon="📋" title="Actividad del hogar" desc="Últimos movimientos" onClick={() => setMore("actividad")} />
          <MenuItem icon="✨" title="Asistente con IA" desc="Cómo activarlo gratis" onClick={() => setMore("ia")} />
        </MenuGroup>
        <MenuGroup>
          <MenuItem
            icon={country.flag}
            title={`País: ${country.name}`}
            desc={data.interests?.country ? "Elegido para este hogar · toca para cambiar" : "Detectado en este dispositivo · toca para cambiar"}
            onClick={() => setMore("pais")}
          />
          <MenuItem icon="👨‍👩‍👧" title="Hogares e invitaciones" desc="Invitar a tu familia, cambiar de hogar" onClick={ui.openManage} />
          <NotifyButton />
          <ThemeRow />
          <MenuItem icon={profile?.avatar ?? "🙂"} title="Mi perfil" desc={`${profile?.name ?? ""} · ${ui.email}`} onClick={() => setEditingProfile(true)} />
          <MenuItem
            icon={soundOn ? "🔊" : "🔇"}
            title={soundOn ? "Sonidos activados" : "Sonidos desactivados"}
            desc="Toca para cambiar"
            onClick={() => {
              setSoundPref(!soundOn);
              setSoundOn(!soundOn);
            }}
          />
        </MenuGroup>
        <MenuGroup>
          <MenuItem icon="🔒" title="Privacidad y condiciones" desc="Cómo cuidamos tus datos" onClick={() => (window.location.href = "/privacidad")} />
          <MenuItem icon="🚪" title="Cerrar sesión" desc="Salir de esta cuenta en este dispositivo" onClick={ui.signOut} danger />
        </MenuGroup>
      </Page>
    );

  return (
    <div style={{ minHeight: "100dvh", background: C.bg, color: C.text, paddingBottom: "calc(96px + env(safe-area-inset-bottom))" }}>
      <header className="ala-topbar">
        <div className="ala-topbar-inner">
          <Logo size={34} />
          <button className="ala-home-btn" onClick={() => setHomeMenu(true)} aria-label="Cambiar de hogar">
            <span className="ala-home-label">Hogar</span>
            <span className="ala-home-name">
              {active?.name ?? "Mi hogar"} <span aria-hidden="true">▾</span>
            </span>
          </button>
          <span className="ala-live-pill" title="Los cambios se ven al instante en todos los dispositivos del hogar">
            <span className="ala-live" /> En vivo
          </span>
          <button className="ala-avatar-btn" onClick={() => go("mas")} aria-label="Mi perfil y opciones">
            {profile?.avatar ?? "🙂"}
          </button>
        </div>
      </header>

      {error && (
        <div className="ha-error ha-banner" role="alert">
          {error}
          <button className="ha-small" onClick={() => void retry()}>
            Reintentar
          </button>
        </div>
      )}

      {dueToast && (
        <div className="ala-toast" role="alert">
          <span style={{ fontSize: 20 }}>⏰</span>
          <span style={{ flex: 1 }}>{dueToast}</span>
          <button className="ala-icon-btn" aria-label="Cerrar aviso" onClick={() => setDueToast(null)}>
            ✕
          </button>
        </div>
      )}

      <main className="ala-view" style={{ padding: "16px 16px 0", maxWidth: 600, margin: "0 auto" }} key={`${tab}:${more ?? ""}`}>
        {content}
      </main>

      <button className="ala-fab ala-press" onClick={() => setAssistant(true)} aria-label="Abrir asistente" title="Asistente">
        ✨
      </button>

      <TabBar tab={tab} onGo={go} counts={{ lista: data.shopping.length, ofertas: newOffers }} />

      {assistant && <Assistant data={data} actions={actions} onClose={() => setAssistant(false)} />}
      {homeMenu && (
        <div className="ala-sheet-backdrop" onClick={() => setHomeMenu(false)}>
          <div className="ala-sheet ala-sheet-small" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Elegir hogar">
            <div style={{ padding: "16px 16px 6px", fontWeight: 800, fontSize: 17 }}>Tus hogares</div>
            <div style={{ padding: "0 8px 8px" }}>
              {ui.households.map((h) => (
                <button
                  key={h.id}
                  className="ala-menu-row"
                  onClick={() => {
                    ui.switchTo(h.id);
                    setHomeMenu(false);
                  }}
                >
                  <span style={{ fontSize: 20 }}>🏠</span>
                  <span style={{ flex: 1, textAlign: "left", fontWeight: h.id === ui.activeId ? 800 : 600 }}>{h.name}</span>
                  {h.id === ui.activeId && <span style={{ color: C.green, fontWeight: 800 }}>✓</span>}
                </button>
              ))}
              <button
                className="ala-menu-row"
                onClick={() => {
                  setHomeMenu(false);
                  ui.openManage();
                }}
              >
                <span style={{ fontSize: 20 }}>＋</span>
                <span style={{ flex: 1, textAlign: "left", color: C.green, fontWeight: 700 }}>Crear hogar, invitar o unirme</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Page({ title, subtitle, onBack, children }: { title: string; subtitle?: string; onBack?: () => void; children: ReactNode }) {
  return (
    <div>
      {onBack && (
        <button className="ala-link" onClick={onBack} style={{ color: C.green, marginBottom: 8 }}>
          ← Volver
        </button>
      )}
      <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: -0.6, margin: "0 0 2px" }}>{title}</h1>
      {subtitle && <p style={{ fontSize: 14, color: C.textMuted, margin: "0 0 16px" }}>{subtitle}</p>}
      {children}
    </div>
  );
}

function MenuGroup({ children }: { children: ReactNode }) {
  return <div className="ala-menu-group">{children}</div>;
}

function MenuItem({ icon, title, desc, onClick, danger }: { icon: string; title: string; desc?: string; onClick: () => void; danger?: boolean }) {
  return (
    <button className="ala-menu-row" onClick={onClick}>
      <span className="ala-menu-icon">{icon}</span>
      <span style={{ flex: 1, textAlign: "left", minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 700, fontSize: 15, color: danger ? C.red : C.text }}>{title}</span>
        {desc && <span style={{ display: "block", fontSize: 12.5, color: C.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{desc}</span>}
      </span>
      <span style={{ color: C.textMuted, fontSize: 18 }}>›</span>
    </button>
  );
}

function ProfileSetup({ initial, onSave, onCancel }: { initial: Profile; onSave: (p: Profile) => void; onCancel: (() => void) | null }) {
  const [name, setName] = useState(initial.name);
  const [avatar, setAvatar] = useState(initial.avatar);
  const [shake, setShake] = useState(false);
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: C.bg }}>
      <div className={`ala-pop${shake ? " ala-shake" : ""}`} style={{ background: C.card, borderRadius: 24, padding: 26, width: "100%", maxWidth: 400, boxShadow: "0 24px 80px rgba(16,24,40,0.12)", border: `1px solid ${C.border}` }}>
        <Logo size={48} />
        <h1 style={{ fontSize: 24, fontWeight: 800, color: C.text, margin: "16px 0 4px", letterSpacing: -0.5 }}>¿Cómo te llamas?</h1>
        <div style={{ fontSize: 14, color: C.textMuted, marginBottom: 18 }}>Así tu familia sabrá quién agregó o compró cada cosa.</div>
        <input
          className="ala-input"
          placeholder="Tu nombre"
          aria-label="Tu nombre"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          style={{ width: "100%", fontSize: 16, marginBottom: 14 }}
        />
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Elige un ícono</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 22 }}>
          {AVATARS.map((a) => (
            <button
              className="ala-press"
              aria-label={`Ícono ${a}`}
              aria-pressed={a === avatar}
              onClick={() => {
                play("tap");
                setAvatar(a);
              }}
              style={{
                width: 46,
                height: 46,
                borderRadius: 14,
                fontSize: 22,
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
            <button onClick={onCancel} className="ala-btn-secondary" style={{ flex: 1 }}>
              Cancelar
            </button>
          )}
          <button
            className="ala-press ala-btn-primary"
            style={{ flex: 2 }}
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
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "inicio", label: "Inicio", icon: "🏠" },
  { id: "lista", label: "Lista", icon: "🛒" },
  { id: "despensa", label: "Despensa", icon: "🥫" },
  { id: "precios", label: "Precios", icon: "💲" },
  { id: "ofertas", label: "Ofertas", icon: "🔥" },
  { id: "mas", label: "Más", icon: "☰" },
];

function TabBar({ tab, onGo, counts }: { tab: Tab; onGo: (t: Tab) => void; counts: { lista: number; ofertas: number } }) {
  return (
    <nav aria-label="Secciones" className="ala-tabbar">
      <div className="ala-tabbar-inner">
        {TABS.map((t) => {
          const active = tab === t.id;
          const badge = t.id === "lista" && counts.lista > 0 ? counts.lista : t.id === "ofertas" && counts.ofertas > 0 && tab !== "ofertas" ? counts.ofertas : null;
          return (
            <button
              className={`ala-tab ala-press${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => onGo(t.id)}
              key={t.id}
            >
              <span className="ala-tab-icon">
                {t.icon}
                {badge && <span className="ala-badge">{badge > 99 ? "99+" : badge}</span>}
              </span>
              <span className="ala-tab-label">{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function CountryPicker({ current, onPick }: { current: string | null; onPick: (code: string | null) => void }) {
  const detected = detectedCountry();
  const active = current ?? detected;
  return (
    <div className="ala-menu-group" style={{ padding: 8 }}>
      <button className="ala-menu-row" onClick={() => onPick(null)} style={{ borderRadius: 12 }}>
        <span className="ala-menu-icon">📍</span>
        <span style={{ flex: 1, textAlign: "left" }}>
          <span style={{ display: "block", fontWeight: 700, fontSize: 15, color: C.text }}>Detectar automáticamente</span>
          <span style={{ display: "block", fontSize: 12.5, color: C.textMuted }}>
            Este dispositivo está en {COUNTRIES.find((c) => c.code === detected)?.flag} {COUNTRIES.find((c) => c.code === detected)?.name}
          </span>
        </span>
        {current === null && <span style={{ color: C.green, fontWeight: 800 }}>✓</span>}
      </button>
      {COUNTRIES.map((c) => {
        const info = c.code === "CL" ? "Supermercados, Descuentos Rata, Knasta y SoloTodo" : c.stores.length ? c.stores.map((s) => s.name).join(", ") : "Aún sin tiendas conectadas";
        return (
          <button key={c.code} className="ala-menu-row" onClick={() => onPick(c.code)} style={{ borderRadius: 12 }}>
            <span className="ala-menu-icon">{c.flag}</span>
            <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 15, color: C.text }}>
                {c.name} <span style={{ fontWeight: 600, fontSize: 12, color: C.textMuted }}>· {c.currency}</span>
              </span>
              <span style={{ display: "block", fontSize: 12.5, color: C.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{info}</span>
            </span>
            {current === c.code && <span style={{ color: C.green, fontWeight: 800 }}>✓</span>}
            {current === null && active === c.code && <span style={{ color: C.textMuted, fontSize: 11.5 }}>detectado</span>}
          </button>
        );
      })}
    </div>
  );
}
