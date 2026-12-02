import { useEffect, useState } from "react";
import { C } from "../lib/alacena";
import { disablePush, enablePush, pushState, type PushState } from "../lib/push";
import { loadTheme, saveTheme, type Theme } from "../lib/theme";
import { play } from "../lib/sound";
import { authHeaders } from "../lib/api";

const PUSH_TEXT: Record<PushState, string> = {
  on: "Activadas en este teléfono",
  off: "Desactivadas · toca para activar",
  denied: "Bloqueadas en el navegador · actívalas en sus ajustes",
  unsupported: "Este navegador no permite notificaciones",
  "ios-install": "En iPhone: primero instala la app (Compartir → Agregar a inicio)",
};

export function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    pushState()
      .then(setState)
      .catch(() => setState("unsupported"));
  }, []);
  return [state, setState] as const;
}

/** Botón para activar las notificaciones (recordatorios y vencimientos) con la app cerrada. */
export function NotifyButton({ compact }: { compact?: boolean }) {
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (state === null || (compact && state !== "off")) return null;

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const next = state === "on" ? await disablePush() : await enablePush();
      setState(next);
      play(next === "on" ? "add" : "tap");
    } catch {
      setError("No se pudo activar. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  if (compact) {
    return (
      <button className="ala-link" style={{ color: C.green, textTransform: "none", letterSpacing: 0 }} disabled={busy} onClick={() => void toggle()}>
        🔔 Activar avisos
      </button>
    );
  }
  const actionable = state === "on" || state === "off";
  return (
    <>
    <button className="ala-menu-row" disabled={busy || !actionable} onClick={() => void toggle()}>
      <span className="ala-menu-icon">{state === "on" ? "🔔" : "🔕"}</span>
      <span style={{ flex: 1, textAlign: "left", minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 700, fontSize: 15 }}>Notificaciones</span>
        <span style={{ display: "block", fontSize: 12.5, color: error ? C.red : C.textMuted }}>{error ?? (busy ? "Un momento…" : PUSH_TEXT[state])}</span>
      </span>
      {actionable && <span className={`ala-switch${state === "on" ? " is-on" : ""}`} aria-hidden="true" />}
    </button>
    {state === "on" && <TestPushRow />}
    </>
  );
}

function TestPushRow() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/aviso-prueba", { method: "POST", headers: await authHeaders() });
      const j = (await res.json()) as { sent?: number; devices?: number; errors?: string[]; error?: string };
      if (!res.ok) setMsg(j.error === "limite" ? "Espera un minuto antes de probar de nuevo." : (j.error ?? "No se pudo enviar."));
      else if (j.sent) setMsg(`Enviado a ${j.sent} ${j.sent === 1 ? "dispositivo" : "dispositivos"}. Debería llegarte en unos segundos.`);
      else if (!j.devices) setMsg("Este teléfono no quedó registrado. Desactiva y vuelve a activar las notificaciones.");
      else setMsg(`No se pudo entregar (${(j.errors ?? []).join(", ")}). Desactiva y vuelve a activar las notificaciones.`);
    } catch {
      setMsg("Sin conexión. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <button className="ala-menu-row" disabled={busy} onClick={() => void send()}>
      <span className="ala-menu-icon">🧪</span>
      <span style={{ flex: 1, textAlign: "left", minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 700, fontSize: 15 }}>Enviar aviso de prueba</span>
        <span style={{ display: "block", fontSize: 12.5, color: C.textMuted }}>{busy ? "Enviando…" : (msg ?? "Comprueba que los avisos lleguen a este teléfono")}</span>
      </span>
    </button>
  );
}

const THEME_LABEL: Record<Theme, string> = { auto: "Automático (como el teléfono)", light: "Claro", dark: "Oscuro" };
const NEXT: Record<Theme, Theme> = { auto: "light", light: "dark", dark: "auto" };

export function ThemeRow() {
  const [theme, setTheme] = useState<Theme>(loadTheme());
  return (
    <button
      className="ala-menu-row"
      onClick={() => {
        const t = NEXT[theme];
        saveTheme(t);
        setTheme(t);
        play("tap");
      }}
    >
      <span className="ala-menu-icon">{theme === "dark" ? "🌙" : theme === "light" ? "☀️" : "🌓"}</span>
      <span style={{ flex: 1, textAlign: "left" }}>
        <span style={{ display: "block", fontWeight: 700, fontSize: 15 }}>Tema</span>
        <span style={{ display: "block", fontSize: 12.5, color: C.textMuted }}>{THEME_LABEL[theme]} · toca para cambiar</span>
      </span>
      <span style={{ color: C.textMuted, fontSize: 18 }}>›</span>
    </button>
  );
}
