// Búsqueda en Knasta: compara precios de muchas tiendas (Falabella, Paris, Ripley, Líder, Mercado Libre...)
// y entrega pistas de historial: precio anterior y el más bajo reciente.
import { normalize } from "../shared/text.js";

export type KnastaProduct = {
  kid: string;
  store: string;
  title: string;
  brand?: string;
  price: number;
  prevPrice?: number;
  prevDay?: string; // YYYY-MM-DD
  bestPrice?: number;
  bestDay?: string;
  isBest?: boolean;
  image?: string;
  url: string;
};

type Raw = {
  kid?: string;
  retail_label?: string;
  title?: string;
  brand?: string;
  url?: string;
  image?: string;
  current_price?: number;
  last_variation_price?: number;
  last_variation_day?: string;
  best_variation_price?: number;
  best_variation_day?: string;
  is_best_price?: boolean;
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** "29-11-2026" → "2026-11-29" */
export function knastaDay(s: string | undefined): string | undefined {
  const m = s?.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
}

export function toKnastaProduct(x: Raw): KnastaProduct | null {
  if (!x.kid || !x.url || !x.title || !(Number(x.current_price) > 0)) return null;
  const price = Number(x.current_price);
  const brand = x.brand && !x.title.toLowerCase().includes(x.brand.toLowerCase()) ? x.brand : undefined;
  return {
    kid: x.kid,
    store: x.retail_label || x.kid.split("#")[0],
    title: (brand ? `${x.title} ${brand}` : x.title).slice(0, 200),
    brand: x.brand,
    price,
    prevPrice: Number(x.last_variation_price) > 0 ? Number(x.last_variation_price) : undefined,
    prevDay: knastaDay(x.last_variation_day),
    bestPrice: Number(x.best_variation_price) > 0 ? Number(x.best_variation_price) : undefined,
    bestDay: knastaDay(x.best_variation_day),
    isBest: x.is_best_price === true,
    image: x.image,
    url: x.url,
  };
}

const cache = new Map<string, { at: number; items: KnastaProduct[] }>();

export async function searchKnasta(query: string): Promise<KnastaProduct[]> {
  const key = normalize(query);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.items;
  const res = await fetch(`https://knasta.cl/results?q=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", "accept-language": "es-CL,es;q=0.9" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Knasta ${res.status}`);
  const html = await res.text();
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("Knasta sin datos");
  const data = JSON.parse(m[1]) as { props?: { pageProps?: { initialData?: { products?: Raw[] } } } };
  const items = (data.props?.pageProps?.initialData?.products ?? []).map(toKnastaProduct).filter((x): x is KnastaProduct => !!x);
  cache.set(key, { at: Date.now(), items });
  if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  return items;
}
