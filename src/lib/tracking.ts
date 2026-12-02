// Análisis del historial de precios de un producto seguido: ¿conviene comprar? ¿podría bajar?
import type { PricePoint, TrackedProduct } from "./alacena";

export type Verdict = "comprar" | "esperar" | "normal" | "nuevo";
export type Point = { t: number; price: number; fromHint?: boolean };

export type Analysis = {
  current: number | null;
  series: Point[];
  min: Point | null;
  max: Point | null;
  avg: number | null;
  first: Point | null;
  /** Último cambio de precio: cuánto y cuándo. */
  lastChange: { from: number; to: number; at: number } | null;
  drops: number;
  rises: number;
  onSale: { list: number; pct: number } | null;
  verdict: Verdict;
  title: string;
  detail: string;
  couldDrop: string | null;
};

const money = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const dayMs = 86_400_000;
const dateLabel = (t: number) => new Date(t).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
const parseDay = (d: string | null) => (d ? new Date(`${d}T12:00:00`).getTime() : null);

export function analyze(t: TrackedProduct, points: PricePoint[]): Analysis {
  const own: Point[] = points
    .filter((p) => p.trackedId === t.id)
    .sort((a, b) => a.seenAt - b.seenAt)
    .map((p) => ({ t: p.seenAt, price: p.price }));
  // Datos previos de Knasta (antes de empezar a seguirlo): precio anterior y el más bajo reciente.
  const hints: Point[] = [];
  const firstT = own[0]?.t ?? Date.now();
  const prevT = parseDay(t.hints.prevDay);
  const bestT = parseDay(t.hints.bestDay);
  if (t.hints.prevPrice && prevT && prevT < firstT - dayMs / 2) hints.push({ t: prevT, price: t.hints.prevPrice, fromHint: true });
  if (t.hints.bestPrice && bestT && bestT < firstT - dayMs / 2 && bestT !== prevT) hints.push({ t: bestT, price: t.hints.bestPrice, fromHint: true });
  const series = [...hints, ...own].sort((a, b) => a.t - b.t);

  const current = t.lastPrice ?? own[own.length - 1]?.price ?? null;
  const min = series.reduce<Point | null>((m, p) => (!m || p.price < m.price || (p.price === m.price && p.t > m.t) ? p : m), null);
  const max = series.reduce<Point | null>((m, p) => (!m || p.price > m.price ? p : m), null);
  const distinct = series.length ? series.map((p) => p.price) : [];
  const avg = distinct.length ? distinct.reduce((a, b) => a + b, 0) / distinct.length : null;

  let lastChange: Analysis["lastChange"] = null;
  let drops = 0;
  let rises = 0;
  for (let i = 1; i < series.length; i++) {
    const a = series[i - 1].price;
    const b = series[i].price;
    if (b < a) drops++;
    if (b > a) rises++;
    if (a !== b) lastChange = { from: a, to: b, at: series[i].t };
  }
  const lastPoint = points.filter((p) => p.trackedId === t.id).sort((a, b) => b.seenAt - a.seenAt)[0];
  const onSale = lastPoint?.listPrice && current && lastPoint.listPrice > current ? { list: lastPoint.listPrice, pct: Math.round((1 - current / lastPoint.listPrice) * 100) } : null;

  let verdict: Verdict = "normal";
  let title = "Precio normal";
  let detail = "";
  let couldDrop: string | null = null;
  const enough = series.length >= 2;

  if (current == null) {
    verdict = "nuevo";
    title = "Sin precio por ahora";
    detail = "No encontramos el producto en la tienda en la última revisión. Puede estar agotado.";
  } else if (t.targetPrice && current <= t.targetPrice) {
    verdict = "comprar";
    title = "¡Llegó a tu precio!";
    detail = `Está a ${money(current)}, igual o bajo tu objetivo de ${money(t.targetPrice)}.`;
  } else if (!enough) {
    verdict = "nuevo";
    title = "Recién empezamos a seguirlo";
    detail = "Revisamos el precio cada hora. En unos días podremos decirte si conviene comprar o esperar.";
  } else if (min && current <= min.price * 1.01) {
    verdict = "comprar";
    title = "Buen momento para comprar";
    detail = `Es el precio más bajo que hemos visto${hints.length ? " (incluye el historial de Knasta)" : ""}.`;
  } else if ((avg && current >= avg * 1.07) || (min && current >= min.price * 1.15)) {
    verdict = "esperar";
    title = "Conviene esperar";
    detail = `Está más caro de lo normal${avg ? ` (promedio ${money(avg)})` : ""}.`;
  } else {
    verdict = "normal";
    title = "Precio normal";
    detail = avg ? `Cerca de su precio habitual (promedio ${money(avg)}).` : "";
  }

  if (current != null && min && current > min.price * 1.03) {
    const ago = Math.round((Date.now() - min.t) / dayMs);
    const when = ago <= 0 ? "hoy" : ago === 1 ? "ayer" : ago < 60 ? `hace ${ago} días` : `el ${dateLabel(min.t)}`;
    couldDrop =
      `Podría bajar: estuvo a ${money(min.price)} ${when} (${Math.round((1 - min.price / current) * 100)}% menos que ahora).` +
      (drops >= 2 ? ` Ha bajado ${drops} veces desde que lo seguimos.` : "") +
      " Los precios suelen bajar en eventos como CyberDay o Black Friday.";
  } else if (current != null && enough && verdict === "comprar") {
    couldDrop = "Difícil que baje mucho más: ya está en su mínimo conocido.";
  }

  return { current, series, min, max, avg, first: series[0] ?? null, lastChange, drops, rises, onSale, verdict, title, detail, couldDrop };
}

export const VERDICT_STYLE: Record<Verdict, { icon: string; color: string; bg: string }> = {
  comprar: { icon: "✅", color: "var(--c-green)", bg: "var(--c-greenSoft)" },
  esperar: { icon: "⏳", color: "var(--c-red)", bg: "var(--c-redSoft)" },
  normal: { icon: "➖", color: "var(--c-blue)", bg: "var(--c-blueSoft)" },
  nuevo: { icon: "🆕", color: "var(--c-textMuted)", bg: "var(--c-segBg)" },
};
