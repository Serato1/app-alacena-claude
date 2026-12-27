import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { AVATARS, C, PROFILE_KEY, type Profile } from "../lib/alacena";
import { loadSoundPref, play, setSoundPref, vibrate } from "../lib/sound";
import { useAlacena } from "../lib/useAlacena";
import { useSessionUI } from "../auth/session";
import { Logo } from "../components/Logo";
import { Avatar, isPhoto } from "../components/Avatar";
import { supabase } from "../lib/supabase";
import { clearLocalHouseholdData } from "../auth/HouseholdGate";
import type { PickedImage } from "../lib/image";
import { Segmented } from "../components/ui";
import { Inicio } from "./tabs/Inicio";
// Pantallas que se descargan solo al abrirlas (la app abre más rápido).
const Despensa = lazy(() => import("./tabs/Despensa").then((m) => ({ default: m.Despensa })));
const Lista = lazy(() => import("./tabs/Compras").then((m) => ({ default: m.Lista })));
const Precios = lazy(() => import("./tabs/Compras").then((m) => ({ default: m.Precios })));
const Donde = lazy(() => import("./tabs/Compras").then((m) => ({ default: m.Donde })));
const Mascotas = lazy(() => import("./tabs/Hogar").then((m) => ({ default: m.Mascotas })));
const Deseos = lazy(() => import("./tabs/Hogar").then((m) => ({ default: m.Deseos })));
const Actividad = lazy(() => import("./tabs/Hogar").then((m) => ({ default: m.Actividad })));
const Assistant = lazy(() => import("./Assistant").then((m) => ({ default: m.Assistant })));
const SecuritySettings = lazy(() => import("../auth/AppLock").then((m) => ({ default: m.SecuritySettings })));
const Guia = lazy(() => import("./Guia").then((m) => ({ default: m.Guia })));
const CasaPlata = lazy(() => import("./CasaPlata").then((m) => ({ default: m.CasaPlata })));
const Gastos = lazy(() => import("./Extras").then((m) => ({ default: m.Gastos })));
const Ofertas = lazy(() => import("./Ofertas").then((m) => ({ default: m.Ofertas })));
const MiPlata = lazy(() => import("./MiPlata").then((m) => ({ default: m.MiPlata })));
const Seguimiento = lazy(() => import("./Seguimiento").then((m) => ({ default: m.Seguimiento })));

function Loading() {
  return (
    <div style={{ padding: 40, display: "grid", placeItems: "center", color: C.textMuted, fontSize: 14 }}>
      <span className="ala-pulse">Cargando…</span>
    </div>
  );
}
import { NotifyButton, ThemeRow } from "./Settings";
import { useNewOffersCount } from "../lib/offers";
import { Tour, tourPending } from "./Tour";
import { activeCountry, detectCountryOnline, detectedCountry, setActiveCountry } from "../lib/country";
import { formatMoney } from "../../shared/countries";
import { setUnitMoney } from "../../shared/units";
import type { GuideTopicId } from "./Guia";
import { getLock } from "../lib/applock";

function HowItWorks({ onClick, text = "¿Cómo funciona esto?" }: { onClick: () => void; text?: string }) {
  return (
    <div style={{ textAlign: "center", margin: "4px 0 14px" }}>
      <button className="ala-link" onClick={onClick} style={{ fontSize: 13.5 }}>
        📖 {text}
      </button>
    </div>
  );
}

export type Tab = "inicio" | "lista" | "despensa" | "precios" | "ofertas" | "plata" | "mas";
export type MoreView = null | "mascotas" | "deseos" | "actividad" | "ia" | "gastos" | "seguimiento" | "memoria" | "miplata" | "guia" | "seguridad";

export function MainApp({ householdId, session }: { householdId: string; session: Session }) {
  const ui = useSessionUI();
  const profileKey = `${PROFILE_KEY}:${session.user.id}`;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [tab, setTab] = useState<Tab>("inicio");
  const [more, setMore] = useState<MoreView>(null);
  const [preciosView, setPreciosView] = useState<"buscar" | "donde" | "ofertas" | "seguimiento">("buscar");
  const lockOn = more === null && tab === "mas" ? !!getLock(session.user.id) : false;
  const [guideTopic, setGuideTopic] = useState<GuideTopicId | null>(null);
  const openGuide = (t: GuideTopicId | null = null) => {
    setGuideTopic(t);
    go("mas", "guia");
  };
  const [casaView, setCasaView] = useState<"cuentas" | "compras">("cuentas");
  const [plataView, setPlataViewState] = useState<"casa" | "mia">(() => {
    try {
      return localStorage.getItem("kasa-plata-view") === "mia" ? "mia" : "casa";
    } catch {
      return "casa";
    }
  });
  const setPlataView = (v: "casa" | "mia") => {
    setPlataViewState(v);
    try {
      localStorage.setItem("kasa-plata-view", v);
    } catch {
      /* ignorar */
    }
  };
  const [assistant, setAssistant] = useState<false | { ask?: string; image?: PickedImage }>(false);
  const scanReceipt = (image: PickedImage) => setAssistant({ image });
  const [tour, setTour] = useState(tourPending);
  const [homeMenu, setHomeMenu] = useState(false);
  const { data, loaded, actions, error, retry, offline } = useAlacena(profile, householdId);
  // País detectado automáticamente al entrar (por la conexión; si no, la zona horaria del celular).
  // Define la moneda, los supermercados y las ofertas que se muestran.
  const [geoCountry, setGeoCountry] = useState(detectedCountry);
  useEffect(() => {
    let alive = true;
    void detectCountryOnline().then((c) => alive && setGeoCountry(c));
    return () => {
      alive = false;
    };
  }, []);
  setActiveCountry(geoCountry);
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
    // Ofertas y seguimiento viven dentro de "Precios"; gastos y Mi plata, dentro de "Plata".
    if (t === "ofertas") {
      t = "precios";
      setPreciosView("ofertas");
    } else if (t === "mas" && sub === "seguimiento") {
      t = "precios";
      setPreciosView("seguimiento");
      sub = null;
    } else if (t === "mas" && (sub === "gastos" || sub === "miplata")) {
      t = "plata";
      setPlataView(sub === "miplata" ? "mia" : "casa");
      sub = null;
    }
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
        userId={session.user.id}
        onCancel={profile ? () => setEditingProfile(false) : null}
      />
    );
  }

  const active = ui.households.find((h) => h.id === ui.activeId);

  let content: ReactNode;
  if (tab === "inicio") content = <Inicio data={data} actions={actions} profileName={profile?.name ?? null} onGo={go} onAssistant={(ask?: string) => setAssistant({ ask })} newOffers={newOffers} />;
  else if (tab === "lista")
    content = (
      <Page title="Lista de compras" subtitle="Lo que hay que comprar para la casa. Kasa te avisa qué falta según tu despensa.">
        <Lista data={data} actions={actions} onScanReceipt={scanReceipt} />
        <HowItWorks onClick={() => openGuide("lista")} />
      </Page>
    );
  else if (tab === "despensa")
    content = (
      <Page title="Despensa" subtitle="Lo que tienes guardado en casa.">
        <Despensa data={data} actions={actions} />
        <HowItWorks onClick={() => openGuide("despensa")} />
      </Page>
    );
  else if (tab === "precios")
    content = (
      <Page title="Precios y ofertas" subtitle="Compara supermercados y encuentra descuentos. Se actualizan solos.">
        <Segmented
          value={preciosView}
          onChange={setPreciosView}
          options={[
            { id: "buscar", label: "🔍 Buscar" },
            { id: "donde", label: "📍 Dónde" },
            { id: "ofertas", label: newOffers > 0 ? `🔥 Ofertas (${newOffers > 99 ? "99+" : newOffers})` : "🔥 Ofertas" },
            { id: "seguimiento", label: "📈 Sigo" },
          ]}
        />
        <div className="ala-view" key={preciosView}>
          {preciosView === "buscar" ? (
            <Precios data={data} actions={actions} />
          ) : preciosView === "donde" ? (
            <Donde data={data} />
          ) : preciosView === "ofertas" ? (
            <Ofertas data={data} actions={actions} />
          ) : (
            <>
              <div style={{ fontSize: 13, color: C.textMuted, margin: "0 4px 12px", lineHeight: 1.45 }}>Productos que sigues: te avisamos cuando bajan y si conviene comprar.</div>
              <Seguimiento data={data} actions={actions} />
            </>
          )}
        </div>
        <HowItWorks onClick={() => openGuide(preciosView === "ofertas" || preciosView === "seguimiento" ? "ofertas" : "precios")} />
      </Page>
    );
  else if (tab === "plata")
    content = (
      <Page title="Plata" subtitle={plataView === "casa" ? "El presupuesto del hogar: aportes, cuentas y lo que queda." : "Tu cuenta personal. 🔒 Solo tú la ves."}>
        <Segmented
          value={plataView}
          onChange={setPlataView}
          options={[
            { id: "casa", label: "🏠 De la casa" },
            { id: "mia", label: "👛 Mía 🔒" },
          ]}
        />
        <div className="ala-view" key={plataView}>
          {plataView === "casa" ? (
            <>
              <Segmented
                value={casaView}
                onChange={setCasaView}
                options={[
                  { id: "cuentas", label: "📋 Presupuesto" },
                  { id: "compras", label: "🛒 Compras del súper" },
                ]}
              />
              {casaView === "cuentas" ? (
                <CasaPlata householdId={householdId} ownerId={active?.owner_id ?? null} userId={session.user.id} purchases={data.purchases} />
              ) : (
                <>
                  <div style={{ fontSize: 13, color: C.textMuted, margin: "0 4px 12px", lineHeight: 1.45 }}>
                    Análisis de lo que compran: se arma solo con lo que marcan como comprado y las boletas que escanean.
                  </div>
                  <Gastos data={data} actions={actions} onScanReceipt={scanReceipt} onAssistant={(ask) => setAssistant({ ask })} />
                </>
              )}
              <HowItWorks onClick={() => openGuide(casaView === "cuentas" ? "gastos-fijos" : "compras")} />
            </>
          ) : (
            <>
              <div style={{ fontSize: 13, color: C.textMuted, margin: "0 4px 12px", lineHeight: 1.45 }}>
                Tu sueldo, lo que pones para la casa y lo que te queda libre para tus gastos y ahorros. <b>Nadie más del hogar lo ve.</b>
              </div>
              <MiPlata userId={session.user.id} />
              <HowItWorks onClick={() => openGuide("mia")} />
            </>
          )}
        </div>
      </Page>
    );
  else if (more === "memoria")
    content = (
      <Page title="Lo que Kasa recuerda" subtitle="Datos de tu hogar que el asistente usa para ayudarte mejor." onBack={() => setMore(null)}>
        <MemoryList data={data} actions={actions} />
      </Page>
    );
  else if (more === "guia")
    content = (
      <Page title="📖 Guía de Kasa" subtitle="Cómo funciona cada cosa, paso a paso." onBack={() => setMore(null)}>
        <Guia initial={guideTopic} />
        <HowItWorks text="Ver de nuevo el recorrido de bienvenida" onClick={() => setTour(true)} />
      </Page>
    );
  else if (more === "seguridad")
    content = (
      <Page title="🔐 Bloqueo de la app" subtitle="Que Kasa pida Face ID, huella o un PIN para abrirse en este dispositivo." onBack={() => setMore(null)}>
        <SecuritySettings userId={session.user.id} />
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
      <Page title="Más" subtitle={`${active ? `Hogar: ${active.name} · ` : ""}${country.flag} ${country.name}`}>
        <MenuGroup>
          <MenuItem icon="📖" title="Guía de Kasa" desc="Cómo funciona cada cosa, paso a paso" onClick={() => openGuide(null)} />
          <MenuItem
            icon="🧠"
            title="Lo que Kasa recuerda"
            desc={data.memory.length ? `${data.memory.length} ${data.memory.length === 1 ? "dato" : "datos"} del hogar` : "Cuéntale al asistente sus gustos y preferencias"}
            onClick={() => setMore("memoria")}
          />
          <MenuItem icon="🐾" title="Mascotas" desc="Comida y días que alcanza" onClick={() => setMore("mascotas")} />
          <MenuItem icon="⭐" title="Deseos" desc="Lista de cosas para más adelante" onClick={() => setMore("deseos")} />
          <MenuItem icon="📋" title="Actividad del hogar" desc="Últimos movimientos" onClick={() => setMore("actividad")} />
          <MenuItem icon="✨" title="Asistente con IA" desc="Cómo activarlo gratis" onClick={() => setMore("ia")} />
        </MenuGroup>
        <MenuGroup>
          <MenuItem icon="🎓" title="Recorrido de bienvenida" desc="Verlo de nuevo" onClick={() => setTour(true)} />
          <MenuItem icon="👨‍👩‍👧" title="Hogares e invitaciones" desc="Invitar a tu familia, cambiar de hogar" onClick={ui.openManage} />
          <MenuItem icon="🔐" title="Bloqueo de la app" desc={lockOn ? "Activado en este dispositivo" : "Face ID, huella o PIN para abrir Kasa"} onClick={() => setMore("seguridad")} />
          <NotifyButton />
          <ThemeRow />
          <MenuItem icon={<Avatar value={profile?.avatar} size={26} />} title="Mi perfil" desc={`${profile?.name ?? ""} · ${ui.email}`} onClick={() => setEditingProfile(true)} />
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
          <MenuItem
            icon="🛡️"
            title="Cerrar sesión en todos los dispositivos"
            desc="Si perdiste un teléfono o crees que alguien entró"
            onClick={() => {
              if (!confirm("Se cerrará tu sesión en todos los teléfonos y computadores. ¿Continuar?")) return;
              void supabase.auth.signOut({ scope: "global" }).finally(() => {
                clearLocalHouseholdData();
                window.location.reload();
              });
            }}
            danger
          />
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
            <Avatar value={profile?.avatar} size={30} />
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

      {offline && (
        <div className="ala-offline" role="status">
          📡 Sin conexión · ves lo último guardado. Los cambios se sincronizan al volver la señal.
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
        <Suspense fallback={<Loading />}>{content}</Suspense>
      </main>

      <button className="ala-fab ala-press" onClick={() => setAssistant({})} aria-label="Abrir asistente" title="Asistente">
        ✨
      </button>

      <TabBar tab={tab} onGo={go} counts={{ lista: data.shopping.length, ofertas: newOffers }} />

      {tour && !editingProfile && <Tour name={profile?.name ?? null} onClose={() => setTour(false)} onGuide={() => openGuide(null)} />}
      {assistant && (
        <Suspense fallback={null}>
          <Assistant data={data} actions={actions} initialAsk={assistant.ask} initialImage={assistant.image} userName={profile?.name ?? null} onClose={() => setAssistant(false)} />
        </Suspense>
      )}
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

function MenuItem({ icon, title, desc, onClick, danger }: { icon: ReactNode; title: string; desc?: string; onClick: () => void; danger?: boolean }) {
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

const EMOJI_GROUPS: Array<{ label: string; items: string[] }> = [
  { label: "Caras", items: ["🙂", "😀", "😎", "🥰", "😇", "🤓", "🥳", "😴", "🤠", "😺", "🤖", "👽"] },
  { label: "Personas", items: ["👩", "👨", "🧑", "👧", "👦", "👶", "👵", "👴", "🧑‍🍳", "👩‍🍳", "👨‍🍳", "🧕", "👱‍♀️", "👱‍♂️", "🧔", "👩‍🦱", "👨‍🦱", "👩‍🦰", "👩‍🦳", "🧑‍🎓"] },
  { label: "Animales", items: ["🐶", "🐱", "🐰", "🦊", "🐼", "🐨", "🦁", "🐯", "🐸", "🐵", "🦄", "🐝", "🦋", "🐢", "🐙", "🦜"] },
  { label: "Comida", items: ["🍎", "🥑", "🍕", "🍔", "🌮", "🍣", "🍩", "🧁", "🍓", "🍉", "☕", "🧋"] },
  { label: "Otros", items: ["⭐", "🌈", "🔥", "🌸", "🌻", "⚽", "🎮", "🎸", "🚀", "💎", "🏡", "❤️"] },
];

/** Recorta al centro y achica la foto (256 px, JPEG) para subirla rápido. */
async function squareJpeg(file: File, size = 256): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("foto"))), "image/jpeg", 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** ¿El texto es un solo emoji (incluye combinados como 👩‍🍳 y banderas)? */
function singleEmoji(t: string): string | null {
  const v = t.trim();
  if (!v) return null;
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new (Intl as unknown as { Segmenter: new (l: string, o: object) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter("es", { granularity: "grapheme" }).segment(v)].map((x) => x.segment) : [v];
  const last = seg[seg.length - 1];
  return last && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(last) ? last : null;
}

function ProfileSetup({ initial, onSave, onCancel, userId }: { initial: Profile; onSave: (p: Profile) => void; onCancel: (() => void) | null; userId: string }) {
  const [name, setName] = useState(initial.name);
  const [avatar, setAvatar] = useState(initial.avatar);
  const [shake, setShake] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [custom, setCustom] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError("");
    setUploading(true);
    try {
      const blob = await squareJpeg(file);
      const path = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      setAvatar(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
      play("add");
    } catch {
      setPhotoError("No pudimos subir la foto. Prueba con otra o revisa tu conexión.");
      play("error");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const emojiBtn = (a: string) => (
    <button
      className="ala-press"
      aria-label={`Ícono ${a}`}
      aria-pressed={a === avatar}
      onClick={() => {
        play("tap");
        setAvatar(a);
      }}
      style={{
        width: 44,
        height: 44,
        borderRadius: 14,
        fontSize: 24,
        border: a === avatar ? `2px solid ${C.green}` : `1px solid ${C.border}`,
        background: a === avatar ? C.greenSoft : C.inputBg,
        cursor: "pointer",
        flexShrink: 0,
      }}
      key={a}
    >
      {a}
    </button>
  );

  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: C.bg }}>
      <div className={`ala-pop${shake ? " ala-shake" : ""}`} style={{ background: C.card, borderRadius: 24, padding: 22, width: "100%", maxWidth: 420, boxShadow: "0 24px 80px rgba(16,24,40,0.12)", border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div className="ala-avatar-preview">
            <Avatar value={avatar} size={76} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: C.text, margin: "0 0 2px", letterSpacing: -0.5 }}>Tu perfil</h1>
            <div style={{ fontSize: 13, color: C.textMuted }}>Así tu familia sabrá quién agregó o compró cada cosa.</div>
          </div>
        </div>
        <input
          className="ala-input"
          placeholder="Tu nombre"
          aria-label="Tu nombre"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          style={{ width: "100%", fontSize: 16, margin: "16px 0 14px" }}
        />

        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void pickPhoto(e.target.files?.[0])} />
        <button className="ala-press ala-photo-btn" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? "Subiendo foto…" : isPhoto(avatar) ? "📷 Cambiar foto" : "📷 Usar una foto de mi galería"}
        </button>
        {photoError && <div style={{ fontSize: 12.5, color: C.red, marginTop: 6 }}>{photoError}</div>}

        <div style={{ fontSize: 13, fontWeight: 700, margin: "14px 0 6px" }}>O elige un emoji</div>
        <div style={{ maxHeight: 210, overflowY: "auto", paddingRight: 2 }}>
          {EMOJI_GROUPS.map((g) => (
            <div key={g.label} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 11, color: C.textMuted, fontWeight: 700, margin: "2px 0 4px" }}>{g.label}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{g.items.map(emojiBtn)}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
          <input
            className="ala-input"
            placeholder="O escribe cualquier emoji 😊"
            aria-label="Escribe cualquier emoji del teclado"
            value={custom}
            onChange={(e) => {
              setCustom(e.target.value);
              const em = singleEmoji(e.target.value);
              if (em) setAvatar(em);
            }}
            style={{ flex: 1, minWidth: 0, fontSize: 16 }}
          />
        </div>
        <div style={{ fontSize: 11.5, color: C.textMuted, margin: "4px 0 18px" }}>Toca el campo y abre el teclado de emojis de tu teléfono (🌐 o 😊).</div>

        <div style={{ display: "flex", gap: 8 }}>
          {onCancel && (
            <button onClick={onCancel} className="ala-btn-secondary" style={{ flex: 1 }}>
              Cancelar
            </button>
          )}
          <button
            className="ala-press ala-btn-primary"
            style={{ flex: 2 }}
            disabled={uploading}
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
  { id: "plata", label: "Plata", icon: "💰" },
  { id: "mas", label: "Más", icon: "☰" },
];

function TabBar({ tab, onGo, counts }: { tab: Tab; onGo: (t: Tab) => void; counts: { lista: number; ofertas: number } }) {
  return (
    <nav aria-label="Secciones" className="ala-tabbar">
      <div className="ala-tabbar-inner">
        {TABS.map((t) => {
          const active = tab === t.id;
          const badge = t.id === "lista" && counts.lista > 0 ? counts.lista : t.id === "precios" && counts.ofertas > 0 && tab !== "precios" ? counts.ofertas : null;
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


function MemoryList({ data, actions }: { data: ReturnType<typeof useAlacena>["data"]; actions: ReturnType<typeof useAlacena>["actions"] }) {
  const [text, setText] = useState("");
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          play("add");
          void actions.addMemory(text);
          setText("");
        }}
        style={{ display: "flex", gap: 8, marginBottom: 12 }}
      >
        <input
          className="ala-input"
          placeholder="Ej: somos vegetarianos, preferimos Líder…"
          aria-label="Algo para que Kasa recuerde"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          style={{ flex: 1, minWidth: 0 }}
        />
        <button type="submit" className="ala-press" style={{ border: "none", background: C.green, color: "#fff", borderRadius: 12, padding: "0 14px", fontWeight: 800, cursor: "pointer" }}>
          Guardar
        </button>
      </form>
      {data.memory.length === 0 ? (
        <div className="ala-menu-group" style={{ padding: 16, fontSize: 14, color: C.textMuted, lineHeight: 1.5 }}>
          Aún no recuerdo nada de tu hogar. Cuéntale al asistente cosas como “somos 4 en casa”, “mi hijo es alérgico al maní” o “compramos en Líder” y las usará
          para recomendarte mejor.
        </div>
      ) : (
        <div className="ala-menu-group">
          {[...data.memory].reverse().map((m) => (
            <div key={m.id} className="ala-menu-row" style={{ cursor: "default" }}>
              <span className="ala-menu-icon">🧠</span>
              <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <span style={{ display: "block", fontSize: 14.5, color: C.text }}>{m.text}</span>
                <span style={{ display: "block", fontSize: 12, color: C.textMuted }}>{m.addedBy ? `Lo contó ${m.addedBy}` : ""}</span>
              </span>
              <button
                onClick={() => {
                  play("tap");
                  void actions.removeMemory(m.id);
                }}
                aria-label={`Olvidar: ${m.text}`}
                style={{ border: "none", background: "none", color: C.red, fontSize: 18, cursor: "pointer" }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
