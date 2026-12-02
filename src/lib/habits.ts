// Hábitos de compra del hogar: aprende de las compras (y de la despensa) cada cuánto se compra cada cosa,
// cuánto se compra, a qué precio y qué productos se compran juntos. Todo se calcula en el teléfono.
import type { AlacenaData } from "./alacena";
import { findByName } from "./assistant";
import { guessCategory } from "./alacena";

const DAY = 86_400_000;
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export type Habit = {
  key: string;
  name: string;
  /** Veces que se compró (en los últimos meses). */
  count: number;
  lastAt: number | null;
  /** Días promedio entre compras (si se compró 2 o más veces). */
  everyDays: number | null;
  /** Días que faltan para que "toque" comprarlo (negativo = ya toca). */
  dueInDays: number | null;
  qty: number;
  unit: string;
  price: number;
  cat: string;
  /** Está en la despensa ahora y cuánto queda. */
  inPantry: number | null;
  inList: boolean;
  /** Puntaje para ordenar recomendaciones (más alto = más recomendable ahora). */
  score: number;
  reason: string;
};

export type Habits = {
  items: Habit[];
  /** Lo que "ya toca" comprar y no está en la lista. */
  due: Habit[];
  /** Pares que se compran juntos: clave → nombres que suelen acompañarlo. */
  together: Map<string, string[]>;
};

const mode = <T,>(xs: T[]): T | undefined => {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};

export function computeHabits(d: AlacenaData, now = Date.now()): Habits {
  const byKey = new Map<string, { name: string; times: number[]; qtys: number[]; units: string[]; prices: number[]; cats: string[] }>();
  for (const p of d.purchases) {
    const k = norm(p.name);
    if (!k) continue;
    const e = byKey.get(k) ?? { name: p.name.trim(), times: [], qtys: [], units: [], prices: [], cats: [] };
    e.times.push(p.boughtAt);
    e.qtys.push(p.qty);
    e.units.push(p.unit);
    if (p.price > 0) e.prices.push(p.price);
    e.cats.push(p.cat);
    byKey.set(k, e);
  }
  // Lo que hay en la despensa también enseña: son cosas que la casa mantiene.
  for (const p of d.pantry) {
    const k = norm(p.name);
    if (!k || byKey.has(k)) continue;
    byKey.set(k, { name: p.name.trim(), times: [], qtys: [], units: [], prices: [], cats: [] });
  }

  const items: Habit[] = [];
  for (const [key, e] of byKey) {
    const times = [...e.times].sort((a, b) => a - b);
    // Compras del mismo día cuentan como una.
    const days = times.filter((t, i) => i === 0 || t - times[i - 1] > DAY * 0.6);
    const gaps = days.slice(1).map((t, i) => (t - days[i]) / DAY).filter((g) => g >= 1 && g <= 120);
    const everyDays = gaps.length ? Math.max(1, Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)) : null;
    const lastAt = days.length ? days[days.length - 1] : null;
    const since = lastAt ? (now - lastAt) / DAY : null;
    const dueInDays = everyDays && since != null ? Math.round(everyDays - since) : null;
    const pantryItem = findByName(d.pantry, e.name);
    const inPantry = pantryItem ? pantryItem.qty : null;
    const inList = !!findByName(d.shopping, e.name);
    const cat = mode(e.cats) ?? guessCategory(e.name).shopping;

    // Puntaje: frecuencia + cercanía a "toca comprar" + se acabó en la despensa.
    let score = Math.min(days.length, 10) * 2;
    let reason = days.length ? `Lo compraste ${days.length} ${days.length === 1 ? "vez" : "veces"}` : "Está en tu despensa";
    const abandoned = everyDays != null && since != null && since > everyDays * 2.5 + 7;
    if (dueInDays != null && !abandoned) {
      if (dueInDays <= 0) {
        score += 30 + Math.min(-dueInDays, 10);
        reason = `Lo compras cada ~${everyDays} días: ya toca`;
      } else if (dueInDays <= 2) {
        score += 18;
        reason = `Lo compras cada ~${everyDays} días: toca en ${dueInDays} ${dueInDays === 1 ? "día" : "días"}`;
      } else {
        reason = `Lo compras cada ~${everyDays} días`;
      }
    }
    if (inPantry !== null && inPantry <= 0) {
      score += 25;
      reason = "Se acabó en la despensa";
    } else if (inPantry !== null && inPantry > 1) {
      score -= 12; // hay suficiente
    }
    if (inList) score -= 100;

    items.push({
      key,
      name: e.name,
      count: days.length,
      lastAt,
      everyDays,
      dueInDays,
      qty: Number(mode(e.qtys)) || 1,
      unit: mode(e.units) ?? "unid",
      price: e.prices.length ? e.prices[e.prices.length - 1] : 0,
      cat,
      inPantry,
      inList,
      score,
      reason,
    });
  }
  items.sort((a, b) => b.score - a.score);

  const due = items.filter(
    (h) =>
      !h.inList &&
      ((h.dueInDays != null && h.dueInDays <= 1 && h.count >= 2 && h.everyDays != null && h.dueInDays >= -(h.everyDays * 1.5 + 7)) ||
        (h.inPantry !== null && h.inPantry <= 0 && h.count >= 1)),
  );

  // Productos que se compran juntos: compras del mismo día (aprox. una visita al súper).
  const visits = new Map<string, Set<string>>();
  for (const p of d.purchases) {
    const day = new Date(p.boughtAt).toDateString();
    const s = visits.get(day) ?? new Set<string>();
    s.add(norm(p.name));
    visits.set(day, s);
  }
  const pairCount = new Map<string, Map<string, number>>();
  const single = new Map<string, number>();
  for (const s of visits.values()) {
    const list = [...s];
    for (const a of list) {
      single.set(a, (single.get(a) ?? 0) + 1);
      for (const b of list) {
        if (a === b) continue;
        const m = pairCount.get(a) ?? new Map<string, number>();
        m.set(b, (m.get(b) ?? 0) + 1);
        pairCount.set(a, m);
      }
    }
  }
  const nameOf = new Map(items.map((h) => [h.key, h.name]));
  const together = new Map<string, string[]>();
  for (const [a, m] of pairCount) {
    const base = single.get(a) ?? 1;
    const best = [...m.entries()]
      .filter(([, n]) => n >= 2 && n / base >= 0.5) // en al menos la mitad de las veces
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3)
      .map(([b]) => nameOf.get(b) ?? b);
    if (best.length) together.set(a, best);
  }

  return { items, due, together };
}

/** Lo que suele comprarse junto con un producto (que aún no está en la lista). */
export function goesWith(h: Habits, d: AlacenaData, name: string): string[] {
  return (h.together.get(norm(name)) ?? []).filter((n) => !findByName(d.shopping, n) && norm(n) !== norm(name));
}

/** Resumen para el asistente con IA. */
export function habitsSummary(h: Habits): string {
  const top = h.items.filter((x) => x.count >= 2).slice(0, 15);
  if (!top.length) return "(aún sin historial suficiente)";
  return top
    .map((x) => {
      const last = x.lastAt ? Math.round((Date.now() - x.lastAt) / DAY) : null;
      return `${x.name}: ${x.count} compras${x.everyDays ? `, cada ~${x.everyDays} días` : ""}${last != null ? `, última hace ${last} días` : ""}${x.qty ? `, suele llevar ${x.qty} ${x.unit}` : ""}`;
    })
    .join("; ");
}
