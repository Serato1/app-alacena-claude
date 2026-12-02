import { parseSize, sameSize, unitPrice } from "../shared/units.js";

// Búsqueda de productos en las tiendas en línea de supermercados chilenos.
// Se ejecuta en el servidor (funciones de Vercel), nunca en el navegador.
// Cada tienda es "mejor esfuerzo": si una falla, las demás siguen funcionando.

export type StoreName = "Jumbo" | "Santa Isabel" | "Unimarc" | "Líder" | "aCuenta";
export const STORES: StoreName[] = ["Jumbo", "Santa Isabel", "Unimarc", "Líder", "aCuenta"];

export type Product = { store: StoreName; productName: string; price: number; url?: string };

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
      return `https://super.lider.cl/search?query=${q}`;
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
    out.push({ store, productName: name + brand, price, url });
  }
  return out;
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

// --------------------------------------------------- Walmart Chile: Líder y aCuenta
// Ambas webs entregan los productos dentro de la página (__NEXT_DATA__). Suelen bloquear servidores; se intenta igual.
function parseNextDataProducts(html: string, store: StoreName, base: string, limit: number): Product[] {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`${store} sin datos`);
  const data = JSON.parse(m[1]) as unknown;
  const found: Array<Record<string, unknown>> = [];
  const walk = (node: unknown) => {
    if (found.length || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      const first = node[0] as Record<string, unknown> | undefined;
      if (first && typeof first === "object" && first.__typename === "Product") {
        found.push(...(node as Array<Record<string, unknown>>));
        return;
      }
      node.forEach(walk);
      return;
    }
    Object.values(node).forEach(walk);
  };
  walk(data);
  const out: Product[] = [];
  for (const p of found.slice(0, limit * 2)) {
    const info = (p.priceInfo ?? {}) as Record<string, unknown>;
    const current = info.currentPrice as Record<string, unknown> | undefined;
    const price = toPrice(info.linePrice ?? info.itemPrice ?? current?.price);
    const name = String(p.name ?? "").trim();
    if (!price || !name) continue;
    out.push({ store, productName: name, price, url: typeof p.canonicalUrl === "string" ? `${base}${p.canonicalUrl}` : undefined });
    if (out.length >= limit) break;
  }
  return out;
}

async function searchLider(query: string, limit: number): Promise<Product[]> {
  const res = await fetchWithTimeout(`https://super.lider.cl/search?query=${encodeURIComponent(query)}`, { redirect: "manual" });
  if (!res.ok) throw new Error(`Líder ${res.status}`);
  return parseNextDataProducts(await res.text(), "Líder", "https://super.lider.cl", limit);
}

async function searchVtex(store: StoreName, base: string, query: string, limit: number): Promise<Product[]> {
  const res = await fetchWithTimeout(`${base}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(query)}&_from=0&_to=${limit - 1}`, { redirect: "manual" });
  if (!res.ok) throw new Error(`${store} VTEX ${res.status}`);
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
    out.push({ store, productName: name + brand, price, url: p.link });
  }
  return out;
}

// --------------------------------------------------- aCuenta (SuperBodega, plataforma Instaleap)
async function searchInstaleap(store: StoreName, clientId: string, storeReference: string, siteSearchUrl: string, query: string, limit: number): Promise<Product[]> {
  const res = await fetchWithTimeout("https://nextgentheadless.instaleap.io/api/v3", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operationName: "SearchProducts",
      variables: { searchProductsInput: { clientId, storeReference, currentPage: 1, pageSize: Math.max(limit, 6), search: [{ query }] } },
      query: "query SearchProducts($searchProductsInput: SearchProductsInput!) { searchProducts(searchProductsInput: $searchProductsInput) { products { name price sku slug } } }",
    }),
  });
  if (!res.ok) throw new Error(`${store} ${res.status}`);
  const json = (await res.json()) as { data?: { searchProducts?: { products?: Array<{ name?: string; price?: number }> } }; errors?: unknown[] };
  if (json.errors?.length) throw new Error(`${store} consulta rechazada`);
  const out: Product[] = [];
  for (const p of json.data?.searchProducts?.products ?? []) {
    const price = toPrice(p.price);
    const name = (p.name ?? "").trim();
    if (!price || !name) continue;
    out.push({ store, productName: name, price, url: siteSearchUrl + encodeURIComponent(name) });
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
    case "aCuenta":
      return searchAcuenta(query, limit);
  }
}

// --------------------------------------------------- Relevancia
const STOP = new Set(["de", "la", "el", "los", "las", "en", "con", "sin", "y", "para", "x"]);
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function tokens(s: string): string[] {
  return normalize(s)
    .split(" ")
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));
}
/** Qué fracción de las palabras buscadas aparece en el nombre del producto (0 a 1). */
export function relevance(query: string, productName: string): number {
  const q = tokens(query);
  if (!q.length) return 0;
  const p = tokens(productName);
  // Coincidencia exacta, o por prefijo solo entre palabras de 4+ letras ("co" no debe calzar con "colun").
  const same = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
  const hits = q.filter((t) => p.some((w) => same(w, t))).length;
  return hits / q.length;
}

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
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extraHeaders },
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
 * Elige los productos que mejor coinciden con la búsqueda (hasta 2 por tienda).
 * Si la búsqueda indica tamaño ("1 kg"), solo compara ese formato. Ordena por precio por kilo/litro
 * cuando todos los productos lo tienen; si no, por precio.
 */
export function bestQuotes(query: string, results: Array<{ store: StoreName; items: Product[] }>): Product[] {
  const scored = results.flatMap((r) => r.items.map((p) => ({ p, score: relevance(query, p.productName) })));
  const top = Math.max(0, ...scored.map((x) => x.score));
  if (top < 0.5) return [];
  let pool = scored.filter((x) => x.score >= top - 1e-9);
  const wanted = parseSize(query);
  if (wanted) {
    const same = pool.filter((x) => sameSize(parseSize(x.p.productName), wanted));
    if (same.length) pool = same;
  }
  const out: Product[] = [];
  for (const r of results) out.push(...pool.filter((x) => x.p.store === r.store).map((x) => x.p).slice(0, 2));
  const per = out.map((p) => unitPrice(p.price, p.productName));
  const comparable = per.every((u) => u && u.base === per[0]?.base);
  return out
    .map((p, i) => ({ p, key: comparable ? per[i]!.value : p.price }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.p)
    .slice(0, 8);
}
