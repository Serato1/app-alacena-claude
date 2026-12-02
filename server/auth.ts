// Verificación de sesión para las funciones del servidor: solo usuarios con sesión iniciada
// en Mi Alacena pueden usar el asistente, los precios y el reconocimiento de fotos.
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";
import { json } from "./stores.js";

const cache = new Map<string, { userId: string; until: number }>();

/** Devuelve el id del usuario si el token de sesión es válido; si no, null. */
export async function getUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (token.length < 20 || token === SUPABASE_PUBLISHABLE_KEY) return null;
  const hit = cache.get(token);
  if (hit && hit.until > Date.now()) return hit.userId;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string };
    if (!user.id) return null;
    cache.set(token, { userId: user.id, until: Date.now() + 5 * 60 * 1000 });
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
  const userId = await getUserId(req);
  if (!userId) return json({ error: "Inicia sesión para usar esta función." }, 401);
  if (rateLimited(`${name}:${userId}`, perMinute, perDay)) return json({ error: "limite" }, 429);
  return userId;
}
