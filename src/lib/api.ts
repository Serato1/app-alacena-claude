// Llamadas a las funciones del servidor (/api/*) y a Open Food Facts.
import { supabase } from "./supabase";
import { activeCountry } from "./country";

/** Cabeceras con la sesión del usuario: el servidor solo atiende a usuarios con sesión iniciada. */
export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** listPrice: precio normal si está en oferta. promo: texto de promoción. notedBy/notedAt: precio anotado a mano por el hogar. */
export type Quote = { store: string; productName: string; price: number; url?: string; listPrice?: number; promo?: string; notedBy?: string | null; notedAt?: number; noteId?: string };
export type FailedStore = { store: string; url: string; reason?: string };
export type PriceResult = { quotes: Quote[]; name?: string; updatedAt?: number; failedStores?: FailedStore[]; error?: string };

export type CompareStore = { store: string; found: number; cheapestCount: number; totalWithFallback: number };
export type CompareItem = {
  name: string;
  qty: number;
  bestPrice: number | null;
  bestStore: string | null;
  quotes: { store: string; price: number }[];
};
export type CompareResult = {
  stores: CompareStore[];
  items: CompareItem[];
  recommended: string | null;
  savings: number;
  updatedAt?: number;
  failedStores?: FailedStore[];
  error?: string;
};

export type RecognizeResult = { name?: string; barcode?: string; error?: string };

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(res.ok ? "Respuesta inválida del servidor" : `Error ${res.status}`);
  }
  if (!res.ok && !(json && typeof json === "object" && "error" in json)) throw new Error(`Error ${res.status}`);
  return json as T;
}

export const buscarPrecios = (query: string, force = false) => post<PriceResult>("/api/precios", { query, force, country: activeCountry().code });

export const compararSupermercados = (body: {
  items: { name: string; qty: number }[];
  comuna: string | null;
  store: string | null;
  sucursal: string | null;
  force: boolean;
}) => post<CompareResult>("/api/comparar", { ...body, country: activeCountry().code });

export const reconocerFoto = (imageDataUrl: string) => post<RecognizeResult>("/api/reconocer", { imageDataUrl });

/** Busca el nombre de un producto por su código de barras en Open Food Facts. */
export async function nombrePorCodigo(code: string): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_es,brands,quantity`,
      { signal: ctrl.signal },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const j = (await res.json()) as {
      status?: number;
      product?: { product_name?: string; product_name_es?: string; brands?: string; quantity?: string };
    };
    if (j.status !== 1 || !j.product) return null;
    const p = j.product;
    const base = (p.product_name_es || p.product_name || "").trim();
    if (!base) return null;
    const brand = (p.brands || "").split(",")[0]?.trim();
    const parts = [base];
    if (brand && !base.toLowerCase().includes(brand.toLowerCase())) parts.push(brand);
    if (p.quantity) parts.push(p.quantity.trim());
    return parts.join(" ");
  } catch {
    return null;
  }
}

/** Producto de otras tiendas (Falabella, Paris, Mercado Libre...) vía Knasta, con pistas de historial. */
export type StoreProduct = {
  kid: string;
  store: string;
  title: string;
  brand?: string;
  price: number;
  prevPrice?: number;
  prevDay?: string;
  bestPrice?: number;
  bestDay?: string;
  isBest?: boolean;
  image?: string;
  url: string;
};
/** Producto de tecnología/electro en SoloTodo (precio más bajo entre muchas tiendas). */
export type TechProduct = { id: number; name: string; brand?: string; image?: string; page: string; price: number; normal: number };
export type TechHistory = {
  productId: number;
  daily: Array<{ day: string; price: number }>;
  current: { price: number; normal: number; store: string; url: string } | null;
  min30: number | null;
  avg30: number | null;
  storesCount: number;
};
export const buscarProductos = (query: string) => post<{ products: StoreProduct[]; tech?: TechProduct[]; error?: string }>("/api/productos", { query });
export const historialSoloTodo = (solotodoId: number) => post<{ history?: TechHistory; error?: string }>("/api/productos", { solotodoId });
