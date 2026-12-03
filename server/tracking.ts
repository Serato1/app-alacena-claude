// Revisión periódica de los productos que cada hogar sigue (tabla tracked_products).
// Busca el mismo producto en su tienda, guarda el precio y avisa al celular si bajó.
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";
import { searchStore, STORES, type StoreName } from "./stores.js";
import { searchKnasta } from "./knasta.js";
import { productHistory } from "./solotodo.js";
import { searchVtexStore } from "./stores.js";
import { foreignStore } from "../shared/countries.js";
import { normalize, relevance } from "../shared/text.js";
import { sendRows, type PushRow } from "./push.js";

type Tracked = { id: string; name: string; store: string; source: "super" | "knasta" | "solotodo"; knasta_kid: string | null; query: string; url: string | null; last_price: number | null; solotodo_id?: number | null };

const headers = () => ({ apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, "content-type": "application/json" });
async function rpc<T>(fn: string, body: unknown): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${fn} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

const sameProduct = (a: string, b: string) => normalize(a) === normalize(b) || (relevance(a, b) >= 0.9 && relevance(b, a) >= 0.9);

/** Precio actual del producto seguido, o null si ya no aparece. */
export async function currentPrice(t: Pick<Tracked, "name" | "store" | "source" | "knasta_kid" | "query" | "url" | "solotodo_id">): Promise<{ price: number; listPrice?: number } | null> {
  if (t.source === "solotodo") {
    if (!t.solotodo_id) return null;
    const h = await productHistory(t.solotodo_id, 3);
    return h.current ? { price: h.current.price, listPrice: h.current.normal > h.current.price ? h.current.normal : undefined } : null;
  }
  if (t.source === "knasta") {
    for (const q of [t.name, t.query]) {
      const items = await searchKnasta(q);
      const hit = items.find((x) => x.kid === t.knasta_kid) ?? items.find((x) => x.store === t.store && sameProduct(x.title, t.name));
      if (hit) return { price: hit.price, listPrice: hit.prevPrice && hit.prevPrice > hit.price ? hit.prevPrice : undefined };
    }
    return null;
  }
  if (!STORES.includes(t.store as StoreName)) {
    // Supermercado de otro país (VTEX).
    const f = foreignStore(t.store);
    if (!f) return null;
    for (const q of [t.name, t.query]) {
      const items = await searchVtexStore(f.store, q, 24);
      const hit = items.find((x) => t.url && x.url && x.url.split("?")[0] === t.url.split("?")[0]) ?? items.find((x) => sameProduct(x.productName, t.name));
      if (hit) return { price: hit.price, listPrice: hit.listPrice };
    }
    return null;
  }
  for (const q of [t.name, t.query]) {
    const items = await searchStore(t.store as StoreName, q, 24);
    const hit = items.find((x) => t.url && x.url && x.url.split("?")[0] === t.url.split("?")[0]) ?? items.find((x) => sameProduct(x.productName, t.name));
    if (hit) return { price: hit.price, listPrice: hit.listPrice };
  }
  return null;
}

export async function sweepTracked(budgetMs: number) {
  const token = process.env.PRICE_SWEEP_TOKEN;
  if (!token) return { checked: 0, missing: 0, errors: 0, pushes: 0 };
  const start = Date.now();
  const queue = (await rpc<Tracked[]>("get_tracked_for_sweep_v2", { p_token: token, p_limit: 60 })) ?? [];
  let checked = 0;
  let missing = 0;
  let errors = 0;
  const pushes: PushRow[] = [];
  const worker = async () => {
    while (queue.length && Date.now() - start < budgetMs) {
      const t = queue.shift()!;
      try {
        const found = await currentPrice(t);
        if (!found) missing++;
        const rows = await rpc<PushRow[]>("save_tracked_price", { p_token: token, p_id: t.id, p_price: found?.price ?? null, p_list_price: found?.listPrice ?? null });
        pushes.push(...(rows ?? []));
        checked++;
      } catch (e) {
        errors++;
        console.log("seguimiento", t.store, String(e).slice(0, 160));
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const sent = await sendRows(pushes);
  return { checked, missing, errors, pushes: sent.sent, pending: queue.length };
}
