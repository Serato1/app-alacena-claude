import { parseSize, sameSize, sortByValue } from "../shared/units.js";
export { sortByValue };
import { LIDER_BASE_VARS, LIDER_QUERY } from "./lider-query.js";
import { countryOf, vtexSearchUrl, type CountryStore } from "../shared/countries.js";

// Búsqueda de productos en las tiendas en línea de supermercados chilenos.
// Se ejecuta en el servidor (funciones de Vercel), nunca en el navegador.
// Cada tienda es "mejor esfuerzo": si una falla, las demás siguen funcionando.

export type StoreName = "Líder" | "Tottus" | "Jumbo" | "Santa Isabel" | "Unimarc" | "aCuenta";
export const STORES: StoreName[] = ["Líder", "Tottus", "Jumbo", "Santa Isabel", "Unimarc", "aCuenta"];

/** listPrice: precio normal cuando el producto está en oferta (mayor que price). promo: texto de la promoción ("2 x $2.000"). */
export type Product = { store: StoreName | string; productName: string; price: number; url?: string; listPrice?: number; promo?: string };

/** Deja listPrice solo si de verdad es una rebaja. */
function offer(price: number, list: unknown): number | undefined {
  const l = toPrice(list);
  return l > price ? l : undefined;
}
function cleanPromo(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/\s+/g, " ").trim();
  return t && t.length <= 80 ? t : undefined;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const TIMEOUT_MS = 8000;

/** Enlace de búsqueda en la web de cada tienda (siempre disponible como respaldo). */
export function storeSearchUrl(store: StoreName, query: string): string {
  const q = encodeURIComponent(query);
  switch (store) {
    case "Jumbo":
      return `https://www.jumbo.cl/busqueda?ft=${q}`;
    case "Santa Isabel":
      return `https://www.santaisabel.cl/busqueda?ft=${q}`;
    case "Unimarc":
      return `https://www.unimarc.cl/search?q=${q}`;
    case "Líder":
      return `https://www.lider.cl/supermercado/search?q=${q}`;
    case "Tottus":
      return `https://www.tottus.cl/tottus-cl/buscar?Ntt=${q}`;
    case "aCuenta":
      return `https://www.acuenta.cl/search?name=${q}`;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: { "user-agent": UA, accept: "application/json, text/html;q=0.9", "accept-language": "es-CL,es;q=0.9", ...(init.headers ?? {}) },
    });
  } finally {
    clearTimeout(timer);
  }
}

function toPrice(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[^\d,]/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

// --------------------------------------------------- Jumbo y Santa Isabel (Cencosud)
const CENCOSUD = {
  Jumbo: { host: "pwcdauseo-zone.cnstrc.com", key: "key_JopvNXKS61kwGkBe", site: "https://www.jumbo.cl" },
  "Santa Isabel": { host: "ac.cnstrc.com", key: "key_c73M3GMIWJ8AcNnd", site: "https://www.santaisabel.cl" },
} as const;

async function searchCencosud(store: "Jumbo" | "Santa Isabel", query: string, limit: number): Promise<Product[]> {
  const cfg = CENCOSUD[store];
  const params = new URLSearchParams({
    key: cfg.key,
    i: crypto.randomUUID(),
    s: "1",
    c: "ciojs-2.1436.4",
    page: "1",
    num_results_per_page: String(limit),
    _dt: String(Date.now()),
  });
  const res = await fetchWithTimeout(`https://${cfg.host}/search/${encodeURIComponent(query)}?${params}`);
  if (!res.ok) throw new Error(`${store} ${res.status}`);
  const json = (await res.json()) as { response?: { results?: Array<{ value?: string; data?: Record<string, unknown> }> } };
  const out: Product[] = [];
  for (const r of json.response?.results ?? []) {
    const d = r.data ?? {};
    const price = toPrice(d.sellingPrice ?? d.price);
    if (!price) continue;
    if (d.stockLevel && d.stockLevel !== "in-stock") continue;
    const name = String(r.value ?? d.ProductName ?? "").trim();
    if (!name) continue;
    const url = typeof d.url === "string" && d.url.startsWith("http") ? d.url : typeof d.DetailUrl === "string" ? cfg.site + d.DetailUrl : undefined;
    const brand = typeof d.BrandName === "string" && !name.toLowerCase().includes(d.BrandName.toLowerCase()) ? ` ${d.BrandName}` : "";
    out.push({ store, productName: name + brand, price, url, listPrice: offer(price, d.listPrice ?? d.originalPrice), promo: cencosudPromo(d.SkuData) });
  }
  return out;
}

/** SkuData llega como texto JSON; la promoción (si hay) está en promotionData. */
function cencosudPromo(skuData: unknown): string | undefined {
  try {
    const list = (Array.isArray(skuData) ? skuData : [skuData]) as unknown[];
    for (const raw of list) {
      const sku = (typeof raw === "string" ? JSON.parse(raw) : raw) as { promotionData?: Record<string, unknown> } | null;
      const pd = sku?.promotionData;
      const text = cleanPromo(pd?.promotionShortDescription) ?? cleanPromo(pd?.promotionName);
      if (text) return text;
    }
  } catch {
    /* sin promoción legible */
  }
  return undefined;
}

// --------------------------------------------------- Unimarc
// Respaldo: catálogo público VTEX de la web de Unimarc.
async function searchUnimarcVtex(query: string, limit: number): Promise<Product[]> {
  const res = await fetchWithTimeout(
    `https://www.unimarc.cl/api/catalog_system/pub/products/search?ft=${encodeURIComponent(query)}&_from=0&_to=${limit - 1}`,
  );
  if (!res.ok) throw new Error(`Unimarc VTEX ${res.status}`);
  const json = (await res.json()) as Array<{
    productName?: string;
    brand?: string;
    link?: string;
    items?: Array<{ sellers?: Array<{ commertialOffer?: { Price?: number; AvailableQuantity?: number } }> }>;
  }>;
  const out: Product[] = [];
  for (const p of json ?? []) {
    const offer = p.items?.[0]?.sellers?.[0]?.commertialOffer;
    const price = toPrice(offer?.Price);
    const name = (p.productName ?? "").trim();
    if (!price || !name || offer?.AvailableQuantity === 0) continue;
    const brand = p.brand && !name.toLowerCase().includes(p.brand.toLowerCase()) ? ` ${p.brand}` : "";
    out.push({ store: "Unimarc", productName: name + brand, price, url: p.link });
  }
  return out;
}

async function searchUnimarc(query: string, limit: number): Promise<Product[]> {
  try {
    return await searchUnimarcBff(query, limit);
  } catch (e) {
    try {
      return await searchUnimarcVtex(query, limit);
    } catch (e2) {
      throw new Error(`${e instanceof Error ? e.message : e}; ${e2 instanceof Error ? e2.message : e2}`);
    }
  }
}

async function searchUnimarcBff(query: string, limit: number): Promise<Product[]> {
  const res = await fetchWithTimeout("https://bff-unimarc-ecommerce.unimarc.cl/catalog/product/search", {
    method: "POST",
    headers: { "content-type": "application/json", channel: "UNIMARC", source: "web", version: "1.0.0" },
    body: JSON.stringify({ from: "0", to: String(limit - 1), searching: query, promotionsOnly: false, orderBy: "", userTriggered: true }),
  });
  if (!res.ok) throw new Error(`Unimarc ${res.status}`);
  const json = (await res.json()) as {
    availableProducts?: Array<{ price?: { price?: unknown }; item?: { name?: string; brand?: string; slug?: string } }>;
  };
  const out: Product[] = [];
  for (const p of json.availableProducts ?? []) {
    const price = toPrice(p.price?.price);
    const name = (p.item?.name ?? "").trim();
    if (!price || !name) continue;
    const brand = p.item?.brand && !name.toLowerCase().includes(p.item.brand.toLowerCase()) ? ` ${p.item.brand}` : "";
    out.push({ store: "Unimarc", productName: name + brand, price, url: p.item?.slug ? `https://www.unimarc.cl/product${p.item.slug}` : undefined });
  }
  return out;
}

// --------------------------------------------------- Líder (Walmart Chile)
// La web de Líder consulta su API GraphQL con una consulta fija (server/lider-query.ts).
// Su servidor solo acepta ese texto exacto; si un día la cambia (respuesta 400), se intenta
// una copia actualizada publicada por un proyecto de código abierto que sigue los cambios de Líder.
const LIDER_HOST = "https://www.lider.cl";
const LIDER_QUERY_FALLBACK_URL = "https://raw.githubusercontent.com/Epinogrus-dev/ofertas-chile/main/ofertas/stores/_lider_query.gql";
let liderQuery = LIDER_QUERY;
let liderFallbackTried = 0;

function liderVars(query: string, limit: number): Record<string, unknown> {
  // Reemplaza la palabra de ejemplo en todos los lugares donde aparece (query, searchArgs, searchParams...).
  const vars = JSON.parse(JSON.stringify(LIDER_BASE_VARS).replace(/"leche"/g, JSON.stringify(query))) as Record<string, unknown>;
  return { ...vars, page: 1, ps: limit, limit };
}

async function liderRequest(query: string, limit: number): Promise<Response> {
  const id = crypto.randomUUID();
  return fetchWithTimeout(`${LIDER_HOST}/orchestra/graphql`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "x-o-platform": "rweb",
      "x-o-bu": "LIDER-CL",
      "x-o-mart": "B2C",
      "x-o-segment": "oaoh",
      "x-o-vertical": "OD",
      "x-apollo-operation-name": "Search",
      "x-o-ccm": "server",
      wm_mp: "true",
      "wm_qos.correlation_id": id,
      "x-o-correlation-id": id,
      origin: LIDER_HOST,
      referer: `${LIDER_HOST}/`,
    },
    body: JSON.stringify({ query: liderQuery, variables: liderVars(query, limit) }),
  });
}

type LiderPrice = { price?: unknown; priceString?: string } | null | undefined;
type LiderItem = {
  __typename?: string;
  name?: string;
  brand?: string;
  canonicalUrl?: string;
  availabilityStatusV2?: { value?: string } | null;
  priceInfo?: { currentPrice?: LiderPrice; listPrice?: LiderPrice; wasPrice?: LiderPrice } | null;
  badges?: { flags?: Array<{ text?: string; key?: string } | null> | null } | null;
};

async function searchLider(query: string, limit: number): Promise<Product[]> {
  const size = Math.max(limit * 2, 12);
  let res = await liderRequest(query, size);
  if (res.status === 400 && Date.now() - liderFallbackTried > 60 * 60 * 1000) {
    liderFallbackTried = Date.now();
    try {
      const r = await fetchWithTimeout(LIDER_QUERY_FALLBACK_URL);
      const text = r.ok ? (await r.text()).trim() : "";
      if (text.startsWith("query Search") && text !== liderQuery) {
        liderQuery = text;
        res = await liderRequest(query, size);
      }
    } catch {
      /* se informa el error original */
    }
  }
  if (!res.ok) throw new Error(`Líder ${res.status}`);
  const json = (await res.json()) as { data?: { search?: { searchResult?: { itemStacks?: Array<{ itemsV2?: LiderItem[] }> } } } };
  const items = (json.data?.search?.searchResult?.itemStacks ?? []).flatMap((s) => s.itemsV2 ?? []);
  const out: Product[] = [];
  for (const p of items) {
    if (p.__typename && p.__typename !== "Product") continue;
    const price = toPrice(p.priceInfo?.currentPrice?.price);
    const name = (p.name ?? "").trim();
    if (!price || !name) continue;
    if (p.availabilityStatusV2?.value === "OUT_OF_STOCK") continue;
    const brand = p.brand && !name.toLowerCase().includes(p.brand.toLowerCase()) ? ` ${p.brand}` : "";
    const flag = (p.badges?.flags ?? []).map((f) => f?.text).find((t) => t && /x|\$|%|lleva|pack/i.test(t));
    out.push({
      store: "Líder",
      productName: name + brand,
      price,
      url: p.canonicalUrl ? `${LIDER_HOST}${p.canonicalUrl.split("?")[0]}` : undefined,
      listPrice: offer(price, p.priceInfo?.listPrice?.price ?? p.priceInfo?.wasPrice?.price),
      promo: cleanPromo(flag),
    });
    if (out.length >= limit) break;
  }
  return out;
}

// --------------------------------------------------- Tottus (Falabella)
// La página de búsqueda trae los productos dentro de __NEXT_DATA__.
type TottusPrice = { type?: string; crossed?: boolean; price?: string[] };
async function searchTottus(query: string, limit: number): Promise<Product[]> {
  const res = await fetchWithTimeout(`https://www.tottus.cl/tottus-cl/buscar?Ntt=${encodeURIComponent(query)}`, {
    headers: { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
  });
  if (!res.ok) throw new Error(`Tottus ${res.status}`);
  const html = await res.text();
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("Tottus sin datos");
  const data = JSON.parse(m[1]) as {
    props?: { pageProps?: { results?: Array<{ displayName?: string; brand?: string; url?: string; prices?: TottusPrice[]; multipurposeBadges?: Array<{ label?: string }> }> } };
  };
  const out: Product[] = [];
  for (const p of data.props?.pageProps?.results ?? []) {
    const prices = p.prices ?? [];
    const current = prices.find((x) => x.type === "internetPrice") ?? prices.find((x) => x.type === "cmrPrice" || x.type === "eventPrice") ?? prices.find((x) => !x.crossed);
    const normal = prices.find((x) => x.type === "normalPrice" || x.crossed);
    const price = toPrice(current?.price?.[0]);
    const name = (p.displayName ?? "").trim();
    if (!price || !name) continue;
    const brand = p.brand && !name.toLowerCase().includes(p.brand.toLowerCase()) ? ` ${p.brand}` : "";
    const badge = (p.multipurposeBadges ?? []).map((b) => b.label).find((t) => t && /\d\s*x\s*\$|%|lleva/i.test(t));
    out.push({
      store: "Tottus",
      productName: name + brand,
      price,
      url: p.url,
      listPrice: normal && normal !== current ? offer(price, normal.price?.[0]) : undefined,
      promo: cleanPromo(badge),
    });
    if (out.length >= limit) break;
  }
  return out;
}

type VtexProduct = {
  productName?: string;
  brand?: string;
  link?: string;
  items?: Array<{ images?: Array<{ imageUrl?: string }>; sellers?: Array<{ commertialOffer?: { Price?: number; ListPrice?: number; PriceWithoutDiscount?: number; AvailableQuantity?: number } }> }>;
};

/** Búsqueda en una tienda con catálogo público VTEX (supermercados de Latinoamérica). */
export async function searchVtexStore(store: CountryStore, query: string, limit: number, order?: "OrderByBestDiscountDESC"): Promise<Array<Product & { image?: string }>> {
  // VTEX necesita los espacios como %20 (no "+"), por eso no se usa URLSearchParams.
  const params = [query ? `ft=${encodeURIComponent(query)}` : "", `_from=0`, `_to=${Math.max(1, limit) - 1}`, order ? `O=${order}` : ""].filter(Boolean).join("&");
  const res = await fetchWithTimeout(`https://${store.host}/api/catalog_system/pub/products/search?${params}`, { redirect: "follow" });
  if (!res.ok && res.status !== 206) throw new Error(`${store.name} ${res.status}`);
  const json = (await res.json()) as VtexProduct[];
  if (!Array.isArray(json)) throw new Error(`${store.name} sin datos`);
  const out: Array<Product & { image?: string }> = [];
  for (const p of json) {
    const item = p.items?.[0];
    const offer = item?.sellers?.[0]?.commertialOffer;
    const price = toPrice(offer?.Price);
    const name = (p.productName ?? "").trim();
    if (!price || !name || offer?.AvailableQuantity === 0) continue;
    const brand = p.brand && !name.toLowerCase().includes(p.brand.toLowerCase()) ? ` ${p.brand}` : "";
    const url = p.link ? p.link.replace(/^http:\/\//, "https://").replace(/\/\/[^/]*vtexcommercestable[^/]*\//, `//${store.host}/`) : undefined;
    out.push({ store: store.name, productName: name + brand, price, url, listPrice: offer && toPrice(offer.ListPrice) > price && toPrice(offer.ListPrice) < price * 4 ? toPrice(offer.ListPrice) : undefined, image: item?.images?.[0]?.imageUrl });
  }
  return out;
}

/** Igual que searchAll, pero con los supermercados de otro país. */
export async function searchCountry(code: string, query: string, force: boolean, limit = 5) {
  const c = countryOf(code);
  return Promise.all(
    c.stores.map(async (s) => {
      try {
        const items = await cached(`${c.code}:${s.host}:${normalize(query)}:${limit}`, force, () => searchVtexStore(s, query, limit));
        return { store: s.name, items: items as Product[], ok: true, reason: undefined as string | undefined };
      } catch (e) {
        return { store: s.name, items: [] as Product[], ok: false, reason: e instanceof Error ? e.message.slice(0, 120) : "error" };
      }
    }),
  );
}

/** Enlace para buscar en la web de una tienda de otro país. */
export function foreignSearchUrl(code: string, store: string, query: string): string {
  const s = countryOf(code).stores.find((x) => x.name === store);
  return s ? vtexSearchUrl(s.host, query) : "";
}

// --------------------------------------------------- aCuenta (SuperBodega, plataforma Instaleap)
async function searchInstaleap(store: StoreName, clientId: string, storeReference: string, siteSearchUrl: string, query: string, limit: number): Promise<Product[]> {
  const res = await fetchWithTimeout("https://nextgentheadless.instaleap.io/api/v3", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operationName: "SearchProducts",
      variables: { searchProductsInput: { clientId, storeReference, currentPage: 1, pageSize: Math.max(limit, 6), search: [{ query }] } },
      query: "query SearchProducts($searchProductsInput: SearchProductsInput!) { searchProducts(searchProductsInput: $searchProductsInput) { products { name price previousPrice promotion { description } } } }",
    }),
  });
  if (!res.ok) throw new Error(`${store} ${res.status}`);
  const json = (await res.json()) as {
    data?: { searchProducts?: { products?: Array<{ name?: string; price?: number; previousPrice?: number | null; promotion?: { description?: string } | null }> } };
    errors?: unknown[];
  };
  if (json.errors?.length) throw new Error(`${store} consulta rechazada`);
  const out: Product[] = [];
  for (const p of json.data?.searchProducts?.products ?? []) {
    const price = toPrice(p.price);
    const name = (p.name ?? "").trim();
    if (!price || !name) continue;
    out.push({ store, productName: name, price, url: siteSearchUrl + encodeURIComponent(name), listPrice: offer(price, p.previousPrice), promo: cleanPromo(p.promotion?.description) });
    if (out.length >= limit) break;
  }
  return out;
}

const searchAcuenta = (query: string, limit: number) =>
  searchInstaleap("aCuenta", "SUPER_BODEGA", "580", "https://www.acuenta.cl/search?name=", query, limit);

export async function searchStore(store: StoreName, query: string, limit = 5): Promise<Product[]> {
  switch (store) {
    case "Jumbo":
    case "Santa Isabel":
      return searchCencosud(store, query, limit);
    case "Unimarc":
      return searchUnimarc(query, limit);
    case "Líder":
      return searchLider(query, limit);
    case "Tottus":
      return searchTottus(query, limit);
    case "aCuenta":
      return searchAcuenta(query, limit);
  }
}

export { normalize, relevance } from "../shared/text.js";
import { normalize, relevance } from "../shared/text.js";

// --------------------------------------------------- Caché en memoria (2 horas)
const TTL = 5 * 60 * 1000; // 5 minutos: precios casi en tiempo real sin saturar a las tiendas
const cache = new Map<string, { at: number; value: unknown }>();
export async function cached<T>(key: string, force: boolean, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < TTL) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return value;
}

/** Busca en todas las tiendas en paralelo; devuelve resultados y qué tiendas fallaron. */
export async function searchAll(query: string, force: boolean, stores: StoreName[] = STORES, limit = 5) {
  const results = await Promise.all(
    stores.map(async (store) => {
      try {
        const items = await cached(`${store}:${normalize(query)}:${limit}`, force, () => searchStore(store, query, limit));
        return { store, items, ok: true, reason: undefined as string | undefined };
      } catch (e) {
        return { store, items: [] as Product[], ok: false, reason: e instanceof Error ? e.message.slice(0, 120) : "error" };
      }
    }),
  );
  return results;
}

/** Si la búsqueda es un código de barras, intenta obtener el nombre del producto. */
export async function resolveBarcode(query: string): Promise<string> {
  const code = query.replace(/\s/g, "");
  if (!/^\d{8,14}$/.test(code)) return query;
  try {
    const res = await fetchWithTimeout(
      `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_es,brands,quantity`,
    );
    if (!res.ok) return query;
    const j = (await res.json()) as { status?: number; product?: { product_name?: string; product_name_es?: string; brands?: string } };
    const name = (j.product?.product_name_es || j.product?.product_name || "").trim();
    if (j.status !== 1 || !name) return query;
    const brand = (j.product?.brands ?? "").split(",")[0]?.trim();
    return brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} ${brand}` : name;
  } catch {
    return query;
  }
}

export function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extraHeaders },
  });
}

export async function readJson<T>(req: Request, maxBytes: number): Promise<T | null> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return null;
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * Opciones para lo que buscó la persona: varias marcas y tamaños, de la más conveniente a la menos.
 * Si la búsqueda indica tamaño ("1 kg"), solo compara ese formato. Ordena por precio por kilo/litro/metro/unidad
 * cuando la mayoría de los productos lo tienen (los demás van al final, por precio); si no, por precio.
 */
export function bestQuotes(query: string, results: Array<{ store: StoreName | string; items: Product[] }>, perStore = 4, max = 18): Product[] {
  const scored = results.flatMap((r) => r.items.map((p) => ({ p, score: relevance(query, p.productName) })));
  const top = Math.max(0, ...scored.map((x) => x.score));
  if (top < 0.5) return [];
  let pool = scored.filter((x) => x.score >= top - 1e-9);
  const wanted = parseSize(query);
  if (wanted) {
    const same = pool.filter((x) => sameSize(parseSize(x.p.productName), wanted));
    if (same.length) pool = same;
  }
  const seen = new Set<string>();
  const out: Product[] = [];
  for (const r of results) {
    const mine = pool
      .filter((x) => x.p.store === r.store)
      .map((x) => x.p)
      .filter((p) => {
        const k = `${p.store}|${normalize(p.productName)}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => a.price - b.price);
    out.push(...mine.slice(0, perStore));
  }
  return sortByValue(out).slice(0, max);
}
