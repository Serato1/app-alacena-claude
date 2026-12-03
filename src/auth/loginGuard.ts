// Protección del inicio de sesión en el dispositivo: límite de intentos y detección de bots.
// (El servidor de autenticación de Supabase tiene además sus propios límites.)

const KEY = "kasa-login-intentos";
export const MAX_ATTEMPTS = 3; // correos por ventana
export const WINDOW_MS = 15 * 60 * 1000; // 15 minutos
export const COOLDOWN_MS = 60 * 1000; // espera entre envíos
const MIN_HUMAN_MS = 1500; // un humano tarda al menos esto en escribir su correo

function read(): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as number[];
    return Array.isArray(list) ? list.filter((t) => typeof t === "number" && Date.now() - t < WINDOW_MS) : [];
  } catch {
    return [];
  }
}

/** Milisegundos que faltan para poder volver a intentar (0 = se puede). */
export function waitMs(): number {
  const list = read();
  const now = Date.now();
  const last = list[list.length - 1];
  const cooldown = last ? Math.max(0, last + COOLDOWN_MS - now) : 0;
  const windowWait = list.length >= MAX_ATTEMPTS ? Math.max(0, list[0] + WINDOW_MS - now) : 0;
  return Math.max(cooldown, windowWait);
}

export function recordAttempt() {
  try {
    localStorage.setItem(KEY, JSON.stringify([...read(), Date.now()].slice(-MAX_ATTEMPTS)));
  } catch {
    /* sin almacenamiento */
  }
}

/** ¿Parece un bot? (llenó el campo trampa o envió el formulario de inmediato) */
export function looksLikeBot(honeypot: string, shownAt: number): boolean {
  return honeypot.trim().length > 0 || Date.now() - shownAt < MIN_HUMAN_MS;
}

export function formatWait(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`;
}

// --------------------------------------------------------------- Cloudflare Turnstile (opcional, gratis)
// Se activa poniendo VITE_TURNSTILE_SITE_KEY en Netlify y la clave secreta en Supabase
// (Authentication → Attack Protection → Enable CAPTCHA protection → Turnstile).
export const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? "";

type TurnstileApi = { render: (el: HTMLElement, opts: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id?: string) => void };
let loading: Promise<TurnstileApi | null> | null = null;
export function loadTurnstile(): Promise<TurnstileApi | null> {
  if (!TURNSTILE_SITE_KEY) return Promise.resolve(null);
  const w = window as unknown as { turnstile?: TurnstileApi };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  if (!loading) {
    loading = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = () => resolve((window as unknown as { turnstile?: TurnstileApi }).turnstile ?? null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
  }
  return loading;
}
