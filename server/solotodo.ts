// SoloTodo (publicapi.solotodo.com): precios de tecnología y electro en muchas tiendas chilenas,
// con historial de 30 días. Se usa para ofertas de tecnología y para seguir precios.

const API = "https://publicapi.solotodo.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const DAY = 86_400_000;

async function getJson<T>(path: string, timeoutMs = 9000): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`SoloTodo ${res.status}`);
  return (await res.json()) as T;
}

// --------------------------------------------------- Tiendas (id → nombre), caché de 1 día
let storeNames: { at: number; map: Map<number, string>; chile: Set<number> } | null = null;
async function storeInfo(): Promise<{ map: Map<number, string>; chile: Set<number> }> {
  if (storeNames && Date.now() - storeNames.at < DAY) return storeNames;
  const list = await getJson<Array<{ id: number; name: string; country?: string | number }>>("/stores/");
  const isChile = (c: unknown) => c === 1 || (typeof c === "string" && /\/countries\/1\/?$/.test(c));
  storeNames = { at: Date.now(), map: new Map(list.map((s) => [s.id, s.name])), chile: new Set(list.filter((s) => isChile(s.country)).map((s) => s.id)) };
  return storeNames;
}

// --------------------------------------------------- Historial de un producto
type Registry = { timestamp: string; is_available: boolean; offer_price: string; normal_price: string };
type HistoryEntry = {
  entity: { store: number; external_url: string; is_visible?: boolean; condition?: string; currency?: number; currency_id?: number };
  pricing_history: Registry[];
};
/** Peso chileno en SoloTodo (currency 1). Hay tiendas de otros países (Perú, Panamá...) con otra moneda. */
const CLP = 1;

export type SoloTodoHistory = {
  productId: number;
  /** Precio más bajo de cada día (todas las tiendas). */
  daily: Array<{ day: string; price: number }>;
  current: { price: number; normal: number; store: string; url: string } | null;
  min30: number | null;
  avg30: number | null;
  storesCount: number;
};

const historyCache = new Map<string, { at: number; h: SoloTodoHistory }>();

export async function productHistory(productId: number, days = 30): Promise<SoloTodoHistory> {
  const key = `${productId}:${days}`;
  const hit = historyCache.get(key);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.h;
  const after = new Date(Date.now() - days * DAY).toISOString();
  const [entries, info] = await Promise.all([
    getJson<HistoryEntry[]>(`/products/${productId}/pricing_history/?timestamp_after=${encodeURIComponent(after)}&exclude_unavailable=1`, 12_000),
    storeInfo().catch(() => ({ map: new Map<number, string>(), chile: new Set<number>() })),
  ]);
  const names = info.map;
  const chile = info.chile;
  const byDay = new Map<string, number>();
  let current: SoloTodoHistory["current"] = null;
  let storesCount = 0;
  for (const e of entries) {
    if (e.entity.condition && !e.entity.condition.includes("NewCondition")) continue; // solo productos nuevos
    if ((e.entity.currency ?? e.entity.currency_id) !== CLP) continue; // solo tiendas chilenas, en pesos
    if (chile.size && !chile.has(e.entity.store)) continue;
    const regs = e.pricing_history.filter((r) => r.is_available && Number(r.offer_price) > 0);
    if (!regs.length) continue;
    for (const r of regs) {
      const day = r.timestamp.slice(0, 10);
      const p = Number(r.offer_price);
      if (!byDay.has(day) || p < byDay.get(day)!) byDay.set(day, p);
    }
    const last = regs[regs.length - 1];
    // Precio vigente: el último registro de la tienda, si es de los últimos 2 días.
    if (Date.now() - new Date(last.timestamp).getTime() < 2 * DAY) {
      storesCount++;
      const p = Number(last.offer_price);
      if (!current || p < current.price) {
        current = { price: p, normal: Number(last.normal_price) || p, store: names.get(e.entity.store) ?? "Tienda", url: e.entity.external_url };
      }
    }
  }
  const daily = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, price]) => ({ day, price }));
  const prices = daily.map((d) => d.price);
  const h: SoloTodoHistory = {
    productId,
    daily,
    current,
    min30: prices.length ? Math.min(...prices) : null,
    avg30: prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null,
    storesCount,
  };
  historyCache.set(key, { at: Date.now(), h });
  if (historyCache.size > 400) historyCache.delete(historyCache.keys().next().value as string);
  return h;
}

// --------------------------------------------------- Buscar / productos populares
type BrowseProduct = { id: number; name: string; slug?: string; picture_url?: string; brand?: { name?: string }; category?: number | string };
type Browse = {
  results: Array<{ product_entries: Array<{ product: BrowseProduct; metadata: { prices_per_currency: Array<{ currency: number; offer_price: string; normal_price: string }> } }> }>;
};

export type SoloTodoProduct = { id: number; name: string; brand?: string; image?: string; page: string; price: number; normal: number; category?: number };

function fromBrowse(b: Browse): SoloTodoProduct[] {
  const out: SoloTodoProduct[] = [];
  for (const r of b.results ?? []) {
    const e = r.product_entries?.[0];
    if (!e) continue;
    const clp = e.metadata.prices_per_currency.find((p) => p.currency === 1) ?? e.metadata.prices_per_currency[0];
    const price = Number(clp?.offer_price);
    if (!(price > 0)) continue;
    out.push({
      id: e.product.id,
      name: e.product.name,
      brand: e.product.brand?.name,
      image: e.product.picture_url,
      page: `https://www.solotodo.cl/products/${e.product.id}${e.product.slug ? `-${e.product.slug}` : ""}`,
      price,
      normal: Number(clp?.normal_price) || price,
      category: typeof e.product.category === "number" ? e.product.category : Number(e.product.category) || undefined,
    });
  }
  return out;
}

export async function searchSoloTodo(query: string, limit = 12): Promise<SoloTodoProduct[]> {
  const b = await getJson<Browse>(`/products/browse/?search=${encodeURIComponent(query)}&countries=1&page_size=${limit}&ordering=relevance`);
  return fromBrowse(b);
}

export async function popularInCategory(categoryId: number, limit = 8): Promise<SoloTodoProduct[]> {
  const b = await getJson<Browse>(`/products/browse/?categories=${categoryId}&countries=1&page_size=${limit}&ordering=leads`);
  return fromBrowse(b);
}

// --------------------------------------------------- Ofertas de tecnología por categoría
export type SoloTodoDeal = SoloTodoProduct & {
  categoryId: number;
  store: string;
  url: string;
  avg30: number;
  min30: number;
  pct: number;
  atMin: boolean;
};

const dealCache = new Map<number, { at: number; deals: SoloTodoDeal[] }>();

/** Productos populares de una categoría cuyo precio hoy está bajo su promedio de 30 días. */
export async function categoryDeals(categoryId: number): Promise<SoloTodoDeal[]> {
  const hit = dealCache.get(categoryId);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.deals;
  const popular = await popularInCategory(categoryId, 10);
  const results = await Promise.allSettled(popular.map((p) => productHistory(p.id)));
  const deals: SoloTodoDeal[] = [];
  results.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const h = r.value;
    const p = popular[i];
    if (!h.current || !h.avg30 || !h.min30 || h.daily.length < 5) return;
    const pct = Math.round((1 - h.current.price / h.avg30) * 100);
    const atMin = h.current.price <= h.min30 * 1.005;
    if (pct < 4 && !atMin) return; // sin rebaja real
    if (pct > 70) return; // descuento imposible: casi siempre un error de la tienda o de los datos
    deals.push({ ...p, categoryId, price: h.current.price, normal: h.current.normal, store: h.current.store, url: h.current.url, avg30: Math.round(h.avg30), min30: h.min30, pct: Math.max(pct, 0), atMin });
  });
  dealCache.set(categoryId, { at: Date.now(), deals });
  return deals;
}
