// Acceso del servidor a la caché de precios en Supabase (tabla price_quotes).
// Lectura pública; escritura solo con PRICE_SWEEP_TOKEN (variable secreta en Netlify).
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";
import { sortByValue, type Product } from "./stores.js";

export const FRESH_MS = 10 * 60 * 1000;
export const queryKey = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();

const headers = () => ({
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
  "content-type": "application/json",
});
const token = () => process.env.PRICE_SWEEP_TOKEN || "";
export const canWrite = () => token().length > 0;

async function rpc<T>(fn: string, body: unknown): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${fn} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Precios guardados para una búsqueda, si están frescos. */
export async function readCached(query: string): Promise<{ quotes: Product[]; at: number } | null> {
  try {
    const url = `${SUPABASE_URL}/rest/v1/price_quotes?select=store,product_name,price,url,list_price,promo,scraped_at&query=eq.${encodeURIComponent(queryKey(query))}`;
    const res = await fetch(url, { headers: headers() });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ store: string; product_name: string; price: number; url: string | null; list_price: number | null; promo: string | null; scraped_at: string }>;
    if (!rows.length) return null;
    const at = Math.max(...rows.map((r) => new Date(r.scraped_at).getTime()));
    if (Date.now() - at > FRESH_MS) return null;
    const quotes: Product[] = rows
      .filter((r) => r.store !== "_none")
      .map((r) => ({
        store: r.store as Product["store"],
        productName: r.product_name,
        price: Number(r.price),
        url: r.url ?? undefined,
        listPrice: r.list_price != null ? Number(r.list_price) : undefined,
        promo: r.promo ?? undefined,
      }));
    return { quotes: sortByValue(quotes), at };
  } catch {
    return null;
  }
}

export async function saveQuotes(query: string, quotes: Product[]): Promise<void> {
  if (!canWrite()) return;
  await rpc("save_price_quotes", {
    p_token: token(),
    p_query: queryKey(query),
    p_quotes: quotes.map((q) => ({ store: q.store, product_name: q.productName, price: q.price, url: q.url ?? null, list_price: q.listPrice ?? null, promo: q.promo ?? null })),
  });
}

export async function watchedQueries(limit: number): Promise<string[]> {
  const rows = await rpc<Array<{ query: string }>>("get_watched_queries", { p_token: token(), p_limit: limit });
  return (rows ?? []).map((r) => r.query);
}
