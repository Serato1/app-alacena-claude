// Verificación de sesión para las funciones del servidor: solo usuarios con sesión iniciada
// en Kasa pueden usar el asistente, los precios y el reconocimiento de fotos.
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";
import { json } from "./stores.js";

// Caché corta de sesiones verificadas. Se guarda la huella (SHA-256) del token, nunca el token.
const cache = new Map<string, { userId: string; until: number }>();
const CACHE_MS = 60 * 1000; // una sesión cerrada o bloqueada deja de servir en 1 minuto

async function fingerprint(token: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Orígenes desde los que se aceptan llamadas (la propia app). */
function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // misma página (GET) o apps instaladas sin cabecera Origin
  try {
    const o = new URL(origin);
    const self = new URL(req.url);
    if (o.host === self.host) return true;
    if (o.hostname === "localhost" || o.hostname === "127.0.0.1") return true;
    const extra = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    return extra.includes(o.origin);
  } catch {
    return false;
  }
}

// Programas automáticos conocidos (scrapers, scripts). La app siempre llama desde un navegador.
const BOT_UA = /(curl|wget|python-requests|python-urllib|aiohttp|httpx|go-http-client|java\/|okhttp|libwww|scrapy|httpclient|node-fetch|axios|postman|insomnia|headlesschrome|phantomjs|selenium|puppeteer|playwright|bot\b|crawler|spider)/i;

/** ¿La llamada viene de un navegador, desde la propia app? */
function looksAutomated(req: Request): boolean {
  const ua = req.headers.get("user-agent") ?? "";
  if (!ua || ua.length < 20 || BOT_UA.test(ua)) return true;
  // Los navegadores modernos indican desde dónde viene la llamada; otro sitio = rechazo.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  return false;
}

/** Devuelve el id del usuario si el token de sesión es válido; si no, null. */
export async function getUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  // Debe ser un JWT de sesión (tres partes), nunca la clave pública de la app.
  if (token.length < 20 || token.length > 4096 || token === SUPABASE_PUBLISHABLE_KEY || token.split(".").length !== 3) return null;
  const key = await fingerprint(token);
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.userId;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string; aud?: string; role?: string; email_confirmed_at?: string | null; confirmed_at?: string | null; banned_until?: string | null; is_anonymous?: boolean };
    // Solo cuentas reales: autenticadas, con correo confirmado, no anónimas ni bloqueadas.
    if (!user.id || user.aud !== "authenticated" || user.is_anonymous) return null;
    if (!(user.email_confirmed_at || user.confirmed_at)) return null;
    if (user.banned_until && Date.parse(user.banned_until) > Date.now()) return null;
    cache.set(key, { userId: user.id, until: Date.now() + CACHE_MS });
    if (cache.size > 1000) cache.delete(cache.keys().next().value as string);
    return user.id;
  } catch {
    return null;
  }
}

// Límite de uso por persona (por instancia del servidor; protección básica contra abuso).
const hits = new Map<string, number[]>();
export function rateLimited(key: string, perMinute: number, perDay: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < 864e5);
  const lastMinute = list.filter((t) => now - t < 6e4).length;
  if (lastMinute >= perMinute || list.length >= perDay) {
    hits.set(key, list);
    return true;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.delete(hits.keys().next().value as string);
  return false;
}

/** Exige sesión válida y respeta el límite de uso. Devuelve una respuesta de error o el id del usuario. */
export async function guard(req: Request, name: string, perMinute: number, perDay: number): Promise<Response | string> {
  if (!originAllowed(req)) return json({ error: "Origen no permitido." }, 403);
  if (looksAutomated(req)) return json({ error: "Acceso no permitido." }, 403);
  const userId = await getUserId(req);
  if (!userId) return json({ error: "Inicia sesión para usar esta función." }, 401);
  if (rateLimited(`${name}:${userId}`, perMinute, perDay)) return json({ error: "limite" }, 429);
  return userId;
}
