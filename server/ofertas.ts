// Ofertas de internet para la sección "Ofertas" de la app.
// Fuentes públicas, siempre con su enlace original y su nombre visible:
//  - Descuentos Rata: su canal público de Telegram (t.me/s/descuentosrata). Se mantienen sus enlaces rata.link.
//  - Knasta: ofertas destacadas de su portada (Falabella, Paris, Ripley, Líder, Mercado Libre y otras tiendas).
import { toKnastaProduct, type KnastaProduct } from "./knasta.js";
// Mercado Libre directo bloquea a los servidores; sus ofertas llegan a través de estas fuentes.

export type Offer = {
  id: string;
  source: "Descuentos Rata" | "Knasta" | "SoloTodo" | "Supermercado";
  title: string;
  /** Texto completo de la publicación (Descuentos Rata). */
  text?: string;
  store?: string;
  price?: number;
  oldPrice?: number;
  pct?: number;
  image?: string;
  url: string;
  /** Enlace a la publicación original (Telegram). */
  sourceUrl?: string;
  postedAt: number;
  /** Solo Knasta: datos para seguir el precio del producto. */
  knasta?: KnastaProduct;
  /** Solo SoloTodo: producto y su promedio de 30 días. */
  solotodo?: { id: number; avg30: number; min30: number; atMin: boolean; page: string };
  /** Intereses fijos de la fuente (SoloTodo ya viene por categoría). */
  interests?: string[];
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function get(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", "accept-language": "es-CL,es;q=0.9" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.text();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** HTML de un mensaje de Telegram → texto plano (emojis incluidos, saltos de línea conservados). */
function telegramText(html: string): string {
  return decode(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<i class="emoji"[^>]*><b>([^<]*)<\/b><\/i>/g, "$1")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const money = (s: string) => Number(s.replace(/[^\d]/g, "")) || undefined;

// --------------------------------------------------- Descuentos Rata (Telegram)
async function rataPage(before?: string): Promise<{ offers: Offer[]; oldest?: string }> {
  const html = await get(`https://t.me/s/descuentosrata${before ? `?before=${before}` : ""}`);
  const offers: Offer[] = [];
  let oldest: string | undefined;
  const parts = html.split('<div class="tgme_widget_message_wrap').slice(1);
  for (const part of parts) {
    const post = part.match(/data-post="([^"]+)"/)?.[1];
    if (!post) continue;
    const num = post.split("/")[1];
    if (!oldest || Number(num) < Number(oldest)) oldest = num;
    const textHtml = part.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<div class="tgme_widget_message_footer/)?.[1];
    if (!textHtml) continue;
    const text = telegramText(textHtml);
    const link = [...textHtml.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => decode(m[1])).find((h) => !h.includes("t.me/"));
    if (!link) continue; // sin enlace no es una oferta (avisos, cupones sin link)
    const image = part.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/)?.[1];
    const time = part.match(/<time datetime="([^"]+)"/)?.[1];
    const first = text.split("\n")[0].replace(/^\p{Extended_Pictographic}️?\s*/u, "");
    const price = money(first.match(/a \$\s?([\d.]+)/)?.[1] ?? "");
    const store = first.match(/ en ([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.' -]{1,30}?)\.?$/)?.[1]?.trim();
    offers.push({
      id: `rata:${num}`,
      source: "Descuentos Rata",
      title: first.slice(0, 200),
      text: text.slice(0, 1200),
      store,
      price,
      image,
      url: link,
      sourceUrl: `https://t.me/${post}`,
      postedAt: time ? new Date(time).getTime() : Date.now(),
    });
  }
  return { offers, oldest };
}

// Las ofertas de Descuentos Rata suelen durar horas: solo se muestran las de las últimas 24 h
// (si hay muy pocas, hasta 36 h) para no mostrar precios que ya no existen.
const RATA_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RATA_FALLBACK_AGE_MS = 36 * 60 * 60 * 1000;

async function fetchRata(pages = 4): Promise<Offer[]> {
  const all: Offer[] = [];
  let before: string | undefined;
  for (let i = 0; i < pages; i++) {
    const { offers, oldest } = await rataPage(before);
    all.push(...offers);
    // Si la publicación más antigua de esta página ya es vieja, no hace falta seguir.
    if (offers.length && Math.min(...offers.map((o) => o.postedAt)) < Date.now() - RATA_FALLBACK_AGE_MS) break;
    if (!oldest || oldest === before) break;
    before = oldest;
  }
  const fresh = all.filter((o) => Date.now() - o.postedAt <= RATA_MAX_AGE_MS);
  return fresh.length >= 10 ? fresh : all.filter((o) => Date.now() - o.postedAt <= RATA_FALLBACK_AGE_MS);
}

// --------------------------------------------------- Knasta
type KnastaItem = Parameters<typeof toKnastaProduct>[0] & {
  kid?: string;
  retail_label?: string;
  title?: string;
  url?: string;
  image?: string;
  current_price?: number;
  last_variation_price?: number;
  percent?: number;
  current_day?: string;
};

async function fetchKnasta(): Promise<Offer[]> {
  const html = await get("https://knasta.cl/");
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("Knasta sin datos");
  const data = JSON.parse(m[1]) as { props?: { pageProps?: { initialData?: Record<string, unknown> } } };
  const init = data.props?.pageProps?.initialData ?? {};
  const items: KnastaItem[] = [];
  for (const v of Object.values(init)) {
    if (Array.isArray(v)) {
      for (const x of v) {
        if (x && typeof x === "object" && "kid" in x) items.push(x as KnastaItem);
        else if (x && typeof x === "object" && Array.isArray((x as { items?: unknown }).items)) items.push(...((x as { items: KnastaItem[] }).items));
      }
    }
  }
  const seen = new Set<string>();
  const out: Offer[] = [];
  for (const it of items) {
    if (!it.kid || !it.url || !it.title || !it.current_price || seen.has(it.kid)) continue;
    seen.add(it.kid);
    const pct = typeof it.percent === "number" && it.percent < 0 ? -it.percent : undefined;
    if (!pct || pct < 5) continue; // solo bajas de precio reales
    const [d, mo, y] = (it.current_day ?? "").split("-").map(Number);
    out.push({
      id: `knasta:${it.kid}`,
      source: "Knasta",
      title: it.title.slice(0, 200),
      store: it.retail_label,
      price: it.current_price,
      oldPrice: it.last_variation_price && it.last_variation_price > it.current_price ? it.last_variation_price : undefined,
      pct,
      image: it.image,
      url: it.url,
      knasta: toKnastaProduct(it) ?? undefined,
      // Knasta solo informa el día: se ubica al comienzo de ese día para no tapar las publicaciones recientes.
      postedAt: y ? Date.UTC(y, mo - 1, d, 3) : Date.now() - 86_400_000,
    });
  }
  return out;
}

// --------------------------------------------------- Todo junto (caché de 10 minutos)
const TTL = 10 * 60 * 1000;
type OffersResult = { at: number; offers: Offer[]; failed: string[] };
let cache: OffersResult | null = null;
let pending: Promise<OffersResult> | null = null;

export async function getOffers(): Promise<OffersResult> {
  if (cache && Date.now() - cache.at < TTL) return cache;
  if (pending) return pending;
  pending = (async () => {
    const [rata, knasta] = await Promise.allSettled([fetchRata(), fetchKnasta()]);
    const failed: string[] = [];
    const offers: Offer[] = [];
    if (rata.status === "fulfilled") offers.push(...rata.value);
    else failed.push("Descuentos Rata");
    if (knasta.status === "fulfilled") offers.push(...knasta.value);
    else failed.push("Knasta");
    offers.sort((a, b) => b.postedAt - a.postedAt);
    // Si todo falla, se mantiene lo último que se obtuvo.
    const next: OffersResult = offers.length || !cache ? { at: Date.now(), offers, failed } : { ...cache, failed };
    cache = next;
    return next;
  })().finally(() => {
    pending = null;
  });
  return pending;
}
