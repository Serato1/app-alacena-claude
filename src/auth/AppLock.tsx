// Pantalla de bloqueo de Kasa (Face ID / huella / clave del dispositivo, o PIN) y su configuración.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { C } from "../lib/alacena";
import { LOCK_EVENT, bioAvailable, bioName, checkPin, getLock, makePinLock, pinWait, registerBio, saveLock, unlockBio, type LockAfter, type LockConfig } from "../lib/applock";
import { Logo } from "../components/Logo";

const HIDDEN_AT = "kasa-bloqueo-oculto";

export function AppLock({ userId, onSignOut, children }: { userId: string; onSignOut: () => void; children: ReactNode }) {
  const [config, setConfig] = useState<LockConfig | null>(() => getLock(userId));
  // Al abrir la app en frío siempre se pide desbloqueo.
  const [locked, setLocked] = useState<boolean>(() => !!getLock(userId));

  useEffect(() => {
    const refresh = () => setConfig(getLock(userId));
    window.addEventListener(LOCK_EVENT, refresh);
    return () => window.removeEventListener(LOCK_EVENT, refresh);
  }, [userId]);

  useEffect(() => {
    if (!config) return;
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        try {
          sessionStorage.setItem(HIDDEN_AT, String(Date.now()));
        } catch {
          /* nada */
        }
        // "Apenas salgo": se bloquea al tiro (así tampoco se ve el contenido en el selector de apps).
        if (config.after === 0) setLocked(true);
      } else {
        let at = 0;
        try {
          at = Number(sessionStorage.getItem(HIDDEN_AT) || 0);
        } catch {
          /* nada */
        }
        if (at && Date.now() - at >= config.after * 60_000) setLocked(true);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [config]);

  return (
    <>
      <div aria-hidden={locked && !!config ? true : undefined} style={locked && config ? { visibility: "hidden" } : undefined}>
        {children}
      </div>
      {locked && config && <LockScreen userId={userId} config={config} onUnlock={() => setLocked(false)} onSignOut={onSignOut} />}
    </>
  );
}

function LockScreen({ userId, config, onUnlock, onSignOut }: { userId: string; config: LockConfig; onUnlock: () => void; onSignOut: () => void }) {
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [wait, setWait] = useState(() => pinWait(userId));
  const usePin = config.method === "pin" || !!config.pinHash;
  const [showPin, setShowPin] = useState(config.method === "pin");
  const tried = useRef(false);

  const bio = useCallback(async () => {
    setBioBusy(true);
    setMsg(null);
    try {
      if (await unlockBio(config)) onUnlock();
      else setMsg("No se pudo verificar. Intenta de nuevo.");
    } catch {
      setMsg(usePin ? "No se pudo verificar. Intenta de nuevo o usa tu PIN." : "No se pudo verificar. Toca para intentar de nuevo.");
    }
    setBioBusy(false);
  }, [config, onUnlock, usePin]);

  // Intenta abrir Face ID / huella apenas aparece (algunos navegadores exigen tocar un botón).
  useEffect(() => {
    if (config.method === "bio" && !tried.current && document.visibilityState === "visible") {
      tried.current = true;
      void bio();
    }
  }, [bio, config.method]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait(pinWait(userId)), 1000);
    return () => clearInterval(t);
  }, [wait, userId]);

  const submitPin = async (p: string) => {
    setBusy(true);
    const r = await checkPin(userId, config, p);
    setBusy(false);
    setPin("");
    if (r.ok) return onUnlock();
    if (r.wipe) {
      setMsg("Demasiados intentos. Por seguridad se cerró la sesión en este dispositivo.");
      setTimeout(onSignOut, 1500);
      return;
    }
    setWait(r.waitMs);
    setMsg(r.waitMs > 0 ? `PIN incorrecto. Espera ${Math.ceil(r.waitMs / 1000)} s. Te quedan ${r.left} intentos.` : `PIN incorrecto. Te quedan ${r.left} intentos.`);
  };

  const press = (d: string) => {
    if (busy || wait > 0) return;
    const next = (pin + d).slice(0, 8);
    setPin(next);
    if (next.length === pinLength(config)) void submitPin(next);
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Kasa está bloqueada" style={{ position: "fixed", inset: 0, zIndex: 2147483000, background: C.bg, color: C.text, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "24px 20px", gap: 14 }}>
      <Logo size={64} />
      <div style={{ fontWeight: 900, fontSize: 22 }}>Kasa está bloqueada</div>
      <div style={{ fontSize: 14, color: C.textMuted, textAlign: "center", maxWidth: 300 }}>{showPin ? "Ingresa tu PIN de Kasa" : `Desbloquea con ${bioName()}`}</div>

      {showPin ? (
        <>
          <div style={{ display: "flex", gap: 12, margin: "6px 0" }} aria-label={`${pin.length} dígitos ingresados`}>
            {Array.from({ length: pinLength(config) }).map((_, i) => (
              <span key={i} style={{ width: 14, height: 14, borderRadius: 99, border: `2px solid ${C.text}`, background: i < pin.length ? C.text : "transparent" }} />
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 72px)", gap: 12 }}>
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((d, i) =>
              d === "" ? (
                <span key={i} />
              ) : (
                <button
                  key={i}
                  aria-label={d === "⌫" ? "Borrar" : d}
                  disabled={busy || wait > 0}
                  onClick={() => (d === "⌫" ? setPin(pin.slice(0, -1)) : press(d))}
                  className="ala-press"
                  style={{ height: 72, borderRadius: 99, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 26, fontWeight: 700, cursor: "pointer" }}
                >
                  {d}
                </button>
              ),
            )}
          </div>
        </>
      ) : (
        <button className="ala-btn-primary ala-press" disabled={bioBusy} onClick={() => void bio()} style={{ padding: "14px 22px", fontSize: 16, marginTop: 6 }}>
          🔓 Desbloquear
        </button>
      )}
      {wait > 0 && <div style={{ fontSize: 13, color: C.red }}>Espera {Math.ceil(wait / 1000)} s para intentar de nuevo.</div>}
      {msg && wait <= 0 && <div style={{ fontSize: 13, color: C.red, textAlign: "center", maxWidth: 300 }}>{msg}</div>}
      {config.method === "bio" && usePin && (
        <button className="ala-link" onClick={() => setShowPin(!showPin)} style={{ fontSize: 14 }}>
          {showPin ? `Usar ${bioName()}` : "Usar mi PIN"}
        </button>
      )}
      <button
        className="ala-link"
        onClick={() => {
          if (window.confirm("¿Cerrar sesión en este dispositivo? Tendrás que volver a entrar con tu correo. Tus datos no se pierden.")) onSignOut();
        }}
        style={{ fontSize: 13, color: C.textMuted, marginTop: 10 }}
      >
        ¿No puedes entrar? Cerrar sesión
      </button>
    </div>,
    document.body,
  );
}

const pinLength = (c: LockConfig) => {
  try {
    return Number(localStorage.getItem(`kasa-bloqueo-largo:${c.pinSalt}`)) || 4;
  } catch {
    return 4;
  }
};
const setPinLength = (salt: string | undefined, n: number) => {
  try {
    if (salt) localStorage.setItem(`kasa-bloqueo-largo:${salt}`, String(n));
  } catch {
    /* nada */
  }
};

// ---------------------------------------------------------------- Configuración (Más → Bloqueo de la app)
const AFTER: Array<{ v: LockAfter; t: string }> = [
  { v: 0, t: "Apenas salgo" },
  { v: 1, t: "1 minuto" },
  { v: 5, t: "5 minutos" },
  { v: 15, t: "15 minutos" },
];

export function SecuritySettings({ userId }: { userId: string }) {
  const [config, setConfig] = useState<LockConfig | null>(() => getLock(userId));
  const [hasBio, setHasBio] = useState<boolean | null>(null);
  const [step, setStep] = useState<null | "pin" | "pin2">(null);
  const [pinA, setPinA] = useState("");
  const [pinB, setPinB] = useState("");
  const [forBackup, setForBackup] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [after, setAfter] = useState<LockAfter>(config?.after ?? 0);

  useEffect(() => {
    void bioAvailable().then(setHasBio);
  }, []);
  const save = (c: LockConfig | null) => {
    saveLock(userId, c);
    setConfig(c);
  };

  const enableBio = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const c = await registerBio(userId, after);
      // Prueba de que funciona antes de activarlo, para no dejarte afuera.
      if (!(await unlockBio(c))) throw new Error("verificación");
      save(config?.pinHash ? { ...c, pinHash: config.pinHash, pinSalt: config.pinSalt } : c);
      setMsg(`✓ Listo: Kasa pedirá ${bioName()} para abrirse en este dispositivo.`);
    } catch {
      setMsg("No se activó. Si apareció el aviso del dispositivo, inténtalo de nuevo y confirma con tu rostro, huella o clave.");
    }
    setBusy(false);
  };

  const finishPin = async () => {
    if (pinA !== pinB) {
      setMsg("Los PIN no coinciden. Inténtalo de nuevo.");
      setStep("pin");
      setPinA("");
      setPinB("");
      return;
    }
    setBusy(true);
    const c = await makePinLock(pinA, after, forBackup ? config : null);
    setPinLength(c.pinSalt, pinA.length);
    save(c);
    setBusy(false);
    setStep(null);
    setPinA("");
    setPinB("");
    setMsg(forBackup ? "✓ PIN de respaldo guardado." : "✓ Listo: Kasa pedirá tu PIN para abrirse en este dispositivo.");
  };

  const card = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, marginBottom: 12 } as const;
  const muted = { fontSize: 13, color: C.textMuted, lineHeight: 1.5 } as const;

  if (step) {
    const val = step === "pin" ? pinA : pinB;
    const set = step === "pin" ? setPinA : setPinB;
    return (
      <div className="ala-card" style={card}>
        <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{step === "pin" ? "Elige un PIN de 4 a 8 números" : "Repite el PIN"}</div>
        <div style={{ ...muted, marginBottom: 10 }}>No uses tu fecha de nacimiento ni 1234. Este PIN es solo para abrir Kasa en este dispositivo.</div>
        <input
          className="ala-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          key={step}
          value={val}
          onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 8))}
          style={{ width: "100%", boxSizing: "border-box", fontSize: 24, letterSpacing: 8, textAlign: "center" }}
        />
        {msg && <div style={{ fontSize: 13, color: C.red, marginTop: 8 }}>{msg}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button className="ala-btn-secondary" onClick={() => { setStep(null); setPinA(""); setPinB(""); setMsg(null); }} style={{ padding: "11px 14px" }}>
            Cancelar
          </button>
          <button
            className="ala-btn-primary ala-press"
            disabled={busy || val.length < 4 || (step === "pin" && /^(\d)\1+$|^(0123|1234|2345|3456|4567|5678|6789|9876|4321)/.test(val))}
            onClick={() => {
              setMsg(null);
              if (step === "pin") setStep("pin2");
              else void finishPin();
            }}
            style={{ flex: 1, padding: 11 }}
          >
            {step === "pin" ? "Siguiente" : "Guardar PIN"}
          </button>
        </div>
        {step === "pin" && /^(\d)\1+$|^(0123|1234|2345|3456|4567|5678|6789|9876|4321)/.test(val) && val.length >= 4 && <div style={{ fontSize: 12.5, color: C.red, marginTop: 6 }}>Ese PIN es muy fácil de adivinar.</div>}
      </div>
    );
  }

  return (
    <div>
      <div className="ala-card" style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 30 }}>{config ? "🔒" : "🔓"}</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{config ? "Bloqueo activado" : "Bloqueo desactivado"}</div>
            <div style={muted}>
              {config
                ? config.method === "bio"
                  ? `Se abre con ${bioName()}${config.pinHash ? " o tu PIN" : ""}.`
                  : "Se abre con tu PIN de Kasa."
                : "Cualquiera que tome este dispositivo desbloqueado puede abrir Kasa."}
            </div>
          </div>
        </div>
        {msg && <div style={{ fontSize: 13, marginTop: 10, padding: "8px 10px", borderRadius: 10, background: msg.startsWith("✓") ? C.greenSoft : C.redSoft }}>{msg}</div>}
      </div>

      {!config ? (
        <div className="ala-card" style={card}>
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>Activar en este dispositivo</div>
          <div style={{ ...muted, marginBottom: 12 }}>Cada dispositivo se configura por separado. Tu rostro, huella o clave nunca salen del dispositivo: Kasa solo recibe la confirmación.</div>
          {hasBio !== false && (
            <button className="ala-btn-primary ala-press" disabled={busy || hasBio === null} onClick={() => void enableBio()} style={{ width: "100%", padding: 13, marginBottom: 8 }}>
              Usar {bioName()}
            </button>
          )}
          {hasBio === false && <div style={{ ...muted, marginBottom: 8 }}>Este dispositivo o navegador no tiene Face ID, huella ni Windows Hello disponible para apps web. Usa un PIN.</div>}
          <button className={hasBio === false ? "ala-btn-primary ala-press" : "ala-btn-secondary"} onClick={() => { setForBackup(false); setStep("pin"); setMsg(null); }} style={{ width: "100%", padding: 12 }}>
            Usar un PIN de Kasa
          </button>
        </div>
      ) : (
        <>
          <div className="ala-card" style={card}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>Pedir desbloqueo cuando vuelvo después de…</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {AFTER.map((a) => (
                <button
                  key={a.v}
                  className="ala-chip"
                  aria-pressed={config.after === a.v}
                  onClick={() => {
                    setAfter(a.v);
                    save({ ...config, after: a.v });
                  }}
                  style={{ padding: "7px 12px", background: config.after === a.v ? C.green : undefined, color: config.after === a.v ? "#fff" : undefined, borderColor: config.after === a.v ? C.green : undefined }}
                >
                  {a.t}
                </button>
              ))}
            </div>
            <div style={{ ...muted, marginTop: 8 }}>Al abrir Kasa desde cero siempre se pide.</div>
          </div>
          <div className="ala-card" style={card}>
            {config.method === "bio" && (
              <button className="ala-btn-secondary" onClick={() => { setForBackup(true); setStep("pin"); setMsg(null); }} style={{ width: "100%", padding: 11, marginBottom: 8 }}>
                {config.pinHash ? "Cambiar PIN de respaldo" : "Agregar PIN de respaldo (por si falla Face ID / huella)"}
              </button>
            )}
            {config.method === "pin" && hasBio && (
              <button className="ala-btn-secondary" onClick={() => void enableBio()} disabled={busy} style={{ width: "100%", padding: 11, marginBottom: 8 }}>
                Cambiar a {bioName()} (el PIN queda de respaldo)
              </button>
            )}
            {config.method === "pin" && (
              <button className="ala-btn-secondary" onClick={() => { setForBackup(false); setStep("pin"); setMsg(null); }} style={{ width: "100%", padding: 11, marginBottom: 8 }}>
                Cambiar PIN
              </button>
            )}
            <button
              className="ala-btn-secondary"
              disabled={busy}
              onClick={async () => {
                // Para desactivarlo hay que comprobar que eres tú.
                setBusy(true);
                let ok = false;
                try {
                  if (config.method === "bio") ok = await unlockBio(config);
                  else {
                    const p = window.prompt("Para desactivar el bloqueo, escribe tu PIN de Kasa:") ?? "";
                    ok = !!p && (await checkPin(userId, config, p)).ok;
                  }
                } catch {
                  ok = false;
                }
                setBusy(false);
                if (!ok) return setMsg("No se pudo verificar. El bloqueo sigue activado.");
                save(null);
                setMsg("Bloqueo desactivado en este dispositivo.");
              }}
              style={{ width: "100%", padding: 11, color: C.red }}
            >
              Desactivar bloqueo
            </button>
          </div>
        </>
      )}
      <div style={{ ...muted, textAlign: "center", padding: "0 10px 14px" }}>
        🔐 Además, tus datos están protegidos en el servidor: nadie fuera de tu hogar puede verlos, y “Mía” solo la ves tú.
      </div>
    </div>
  );
}
