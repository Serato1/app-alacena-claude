// Análisis de gastos del hogar: cuánto se gasta y en qué, qué es necesario y qué es prescindible,
// gastos hormiga, cuánto se ahorró y cuánto más se podría ahorrar. Todo se calcula en el teléfono.
import { money, type Purchase } from "./alacena";

const DAY = 86_400_000;
export const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export type Need = "necesario" | "prescindible" | "otros";

// Gustos y antojos: se pueden recortar sin afectar lo esencial de la casa.
const TREATS =
  /\b(papas fritas|papitas|ramitas|doritos|cheetos|lays|pringles|snack|galleta|galletas|oreo|chocolate|chocolates|bombon|dulce|dulces|golosina|caramelo|gomita|gomitas|chicle|alfajor|super ?8|helado|helados|torta|pastel|queque|donut|dona|bebida|gaseosa|coca|cola|sprite|fanta|pepsi|kem|bilz|pap|jugo en polvo|energetica|red ?bull|monster|cerveza|cervezas|vino|pisco|ron|whisky|vodka|tequila|gin|espumante|cigarro|cigarros|tabaco|vape|pizza|completo|hamburguesa|sushi|delivery|comida rapida|kfc|mcdonald|burger|empanada de cocktail|cafe de grano|capuccino|latte|starbucks|juguete|revista)\b/;
// Lo básico del hogar aunque esté en una categoría "de gusto".
const ESSENTIALS =
  /\b(agua|leche|pan|huevo|huevos|arroz|fideo|fideos|tallarin|harina|aceite|sal|azucar|cafe|te|yogur|yogurt|queso|mantequilla|papa|papas|tomate|cebolla|pollo|carne|pescado|legumbre|lenteja|poroto|garbanzo|avena|cereal|fruta|verdura|papel higienico|confort|toalla|panal|panales|shampoo|jabon|pasta dental|cepillo|detergente|lavaloza|cloro|desodorante|toalla higienica|remedio|medicamento|paracetamol|alimento perro|alimento gato|arena gato)\b/;
const NEEDED_CATS = new Set(["Carne", "Carnes", "Pollo", "Pescado", "Arroz y granos", "Granos y pastas", "Frutas y verduras", "Lácteos", "Enlatados", "Limpieza", "Embutidos"]);
const TREAT_CATS = new Set(["Snacks"]);

/** Clasifica una compra: necesario, prescindible (gustos, antojos) u otros. */
export function classify(name: string, cat: string): Need {
  const n = normName(name);
  if (TREATS.test(n) && !/\b(agua|leche)\b/.test(n)) return "prescindible";
  if (ESSENTIALS.test(n)) return "necesario";
  if (TREAT_CATS.has(cat)) return "prescindible";
  if (NEEDED_CATS.has(cat)) return "necesario";
  return "otros";
}

const amount = (p: Purchase) => p.total || Math.round((p.price || 0) * (p.qty || 0)) || 0;
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type HormigaItem = { key: string; name: string; times: number; total: number; avgTicket: number; perYear: number; need: Need };
export type SavingTip = { kind: "precio" | "hormiga" | "gustos" | "marca"; text: string; amount: number };
export type ProductRow = { key: string; name: string; total: number; times: number; need: Need };
export type SavedRow = { name: string; saved: number; paid: number; usual: number };

export type SpendingReport = {
  start: number;
  end: number;
  isCurrent: boolean;
  total: number;
  count: number;
  noPrice: Purchase[];
  /** Comparación justa: mismos días del mes anterior si es el mes en curso. */
  prevTotal: number;
  diffPct: number | null;
  daysElapsed: number;
  daysInMonth: number;
  perDay: number;
  /** Proyección al cierre del mes (solo mes en curso). */
  projected: number | null;
  byNeed: Record<Need, number>;
  byCat: Array<{ cat: string; total: number }>;
  byPerson: Array<{ who: string; total: number }>;
  topProducts: ProductRow[];
  hormiga: HormigaItem[];
  hormigaTotal: number;
  /** Pagado bajo el precio habitual del hogar. */
  saved: number;
  savedRows: SavedRow[];
  /** Pagado sobre el precio habitual del hogar. */
  overpaid: number;
  couldSave: number;
  tips: SavingTip[];
  /** Totales de los últimos 6 meses (el último es este mes). */
  trend: Array<{ start: number; total: number }>;
  avg3: number;
};

export type BestPriceLookup = (name: string) => { price: number; store: string } | undefined;

export function analyzeSpending(all: Purchase[], monthOffset = 0, bestPrice?: BestPriceLookup, nowMs = Date.now()): SpendingReport {
  const now = new Date(nowMs);
  const monthStart = new Date(now.getFullYear(), now.getMonth() - monthOffset, 1);
  const start = monthStart.getTime();
  const end = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1).getTime();
  const isCurrent = monthOffset === 0;
  const daysInMonth = Math.round((end - start) / DAY);
  const daysElapsed = isCurrent ? Math.max(1, now.getDate()) : daysInMonth;

  const inMonth = all.filter((p) => p.boughtAt >= start && p.boughtAt < end).sort((a, b) => b.boughtAt - a.boughtAt);
  const total = inMonth.reduce((s, p) => s + amount(p), 0);
  const noPrice = inMonth.filter((p) => !amount(p));

  const prevStart = new Date(monthStart.getFullYear(), monthStart.getMonth() - 1, 1).getTime();
  const prevLimit = isCurrent ? Math.min(start, prevStart + (nowMs - start)) : start;
  const prevTotal = all.filter((p) => p.boughtAt >= prevStart && p.boughtAt < prevLimit).reduce((s, p) => s + amount(p), 0);
  const diffPct = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;

  // Tendencia: 6 meses hasta el mes elegido.
  const trend: SpendingReport["trend"] = [];
  for (let i = 5; i >= 0; i--) {
    const s = new Date(monthStart.getFullYear(), monthStart.getMonth() - i, 1).getTime();
    const e = new Date(monthStart.getFullYear(), monthStart.getMonth() - i + 1, 1).getTime();
    trend.push({ start: s, total: all.filter((p) => p.boughtAt >= s && p.boughtAt < e).reduce((a, p) => a + amount(p), 0) });
  }
  const prevMonths = trend.slice(0, 5).filter((t) => t.total > 0).slice(-3);
  const avg3 = prevMonths.length ? prevMonths.reduce((a, t) => a + t.total, 0) / prevMonths.length : 0;

  const perDay = total / daysElapsed;
  let projected: number | null = null;
  if (isCurrent && total > 0) {
    // Al comienzo del mes el ritmo diario engaña (la compra grande suele ir al principio): lo que queda del mes
    // se estima mezclando el ritmo actual con el promedio diario de meses anteriores, según cuánto mes ha pasado.
    const w = daysElapsed / daysInMonth;
    const histPerDay = avg3 > 0 ? avg3 / 30.4 : perDay;
    const restPerDay = perDay * w + histPerDay * (1 - w);
    projected = Math.round(total + restPerDay * (daysInMonth - daysElapsed));
  }

  const byNeed: Record<Need, number> = { necesario: 0, prescindible: 0, otros: 0 };
  const cats = new Map<string, number>();
  const people = new Map<string, number>();
  const products = new Map<string, ProductRow & { days: Set<string>; tickets: number[] }>();
  for (const p of inMonth) {
    const a = amount(p);
    const need = classify(p.name, p.cat);
    byNeed[need] += a;
    if (a > 0) cats.set(p.cat || "Otros", (cats.get(p.cat || "Otros") ?? 0) + a);
    if (a > 0) people.set(p.boughtBy || "Sin nombre", (people.get(p.boughtBy || "Sin nombre") ?? 0) + a);
    const key = normName(p.name);
    const row = products.get(key) ?? { key, name: p.name.trim(), total: 0, times: 0, need, days: new Set<string>(), tickets: [] };
    row.total += a;
    row.days.add(new Date(p.boughtAt).toDateString());
    row.times = row.days.size;
    if (a > 0) row.tickets.push(a);
    products.set(key, row);
  }
  const byCat = [...cats.entries()].map(([cat, t]) => ({ cat, total: t })).sort((a, b) => b.total - a.total);
  const byPerson = [...people.entries()].map(([who, t]) => ({ who, total: t })).sort((a, b) => b.total - a.total);
  const topProducts = [...products.values()]
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 6)
    .map(({ key, name, total: t, times, need }) => ({ key, name, total: t, times, need }));

  // Gastos hormiga: compras chicas y repetidas que, sumadas, pesan. "Chica" = bajo la mediana de las
  // compras del hogar en los últimos 3 meses (se adapta a cualquier país y moneda).
  const recent = all.filter((p) => p.boughtAt >= nowMs - 92 * DAY && amount(p) > 0).map(amount);
  const smallLimit = Math.max(median(recent), 1);
  const minTimes = isCurrent ? (daysElapsed < 10 ? 2 : 3) : 3;
  const hormiga: HormigaItem[] = [...products.values()]
    .filter((r) => r.times >= minTimes && r.tickets.length && median(r.tickets) <= smallLimit && r.total > 0)
    .map((r) => {
      const perMonth = isCurrent ? Math.max(r.total, (r.total / Math.max(daysElapsed, 7)) * daysInMonth) : r.total;
      return { key: r.key, name: r.name, times: r.times, total: r.total, avgTicket: Math.round(r.total / r.tickets.length), perYear: Math.round(perMonth * 12), need: r.need };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);
  const hormigaTotal = hormiga.reduce((a, h) => a + h.total, 0);

  // Ahorro logrado / pagado de más: precio de esta compra vs el precio habitual del hogar para ese producto
  // (mediana de las otras compras con la misma unidad en los últimos 6 meses).
  const history = new Map<string, Purchase[]>();
  for (const p of all) {
    if (!(p.price > 0)) continue;
    const k = `${normName(p.name)}|${p.unit}`;
    const arr = history.get(k) ?? [];
    arr.push(p);
    history.set(k, arr);
  }
  let saved = 0;
  let overpaid = 0;
  const savedMap = new Map<string, SavedRow>();
  for (const p of inMonth) {
    if (!(p.price > 0)) continue;
    const others = (history.get(`${normName(p.name)}|${p.unit}`) ?? []).filter((x) => x.id !== p.id).map((x) => x.price);
    if (!others.length) continue;
    const usual = median(others);
    if (!usual || p.price > usual * 3 || p.price < usual / 3) continue; // otro formato o tamaño
    const delta = (usual - p.price) * (p.qty || 1);
    if (Math.abs(p.price - usual) / usual < 0.02) continue;
    if (delta > 0) {
      saved += delta;
      const k = normName(p.name);
      const row = savedMap.get(k) ?? { name: p.name.trim(), saved: 0, paid: p.price, usual };
      row.saved += delta;
      savedMap.set(k, row);
    } else overpaid += -delta;
  }

  // Cuánto más se podría ahorrar.
  const tips: SavingTip[] = [];
  // Con pocos días del mes, se extrapola como si hubiera pasado al menos una semana (evita exagerar).
  const monthFactor = isCurrent ? Math.max(1, daysInMonth / Math.max(daysElapsed, 7)) : 1;
  // 1) Productos que hoy están más baratos en otro súper (precios del barrido automático).
  if (bestPrice) {
    const priceTips: SavingTip[] = [];
    const seen = new Set<string>();
    for (const p of inMonth) {
      const k = normName(p.name);
      if (!(p.price > 0) || seen.has(k)) continue;
      seen.add(k);
      const best = bestPrice(p.name);
      if (!best || best.price <= 0) continue;
      if (best.price < p.price * 0.45) continue; // probablemente otro tamaño o formato
      const unitDiff = p.price - best.price;
      if (unitDiff / p.price < 0.06) continue;
      const qtyMonth = inMonth.filter((x) => normName(x.name) === k).reduce((a, x) => a + (x.qty || 1), 0);
      const amt = Math.round(unitDiff * qtyMonth * monthFactor);
      priceTips.push({ kind: "precio", amount: amt, text: `${p.name.trim()}: hoy está a ${money(best.price)} en ${best.store} (pagaste ${money(p.price)})` });
    }
    tips.push(...priceTips.sort((a, b) => b.amount - a.amount).slice(0, 4));
  }
  // 2) Gastos hormiga prescindibles: recortarlos a la mitad.
  const hormigaTreats = hormiga.filter((h) => h.need === "prescindible");
  for (const h of hormigaTreats.slice(0, 3)) {
    tips.push({ kind: "hormiga", amount: Math.round((h.total * monthFactor) / 2), text: `${h.name}: ${h.times} veces este mes. Comprándolo la mitad de veces` });
  }
  // 3) Hormiga necesaria: comprar en formato grande o por mayor (~15 % menos).
  for (const h of hormiga.filter((x) => x.need !== "prescindible").slice(0, 2)) {
    tips.push({ kind: "marca", amount: Math.round(h.total * monthFactor * 0.15), text: `${h.name}: ${h.times} compras sueltas. Llevando más por vez o en formato grande` });
  }
  // 4) Resto de los gustos: un 25 % menos.
  const treatsRest = byNeed.prescindible - hormigaTreats.reduce((a, h) => a + h.total, 0);
  if (treatsRest > 0) tips.push({ kind: "gustos", amount: Math.round(treatsRest * monthFactor * 0.25), text: "Gustos y antojos: bajándolos un 25 %" });
  const couldSave = tips.reduce((a, t) => a + Math.max(0, t.amount), 0);

  return {
    start,
    end,
    isCurrent,
    total,
    count: inMonth.length,
    noPrice,
    prevTotal,
    diffPct,
    daysElapsed,
    daysInMonth,
    perDay,
    projected,
    byNeed,
    byCat,
    byPerson,
    topProducts,
    hormiga,
    hormigaTotal,
    saved: Math.round(saved),
    savedRows: [...savedMap.values()].sort((a, b) => b.saved - a.saved).slice(0, 4),
    overpaid: Math.round(overpaid),
    couldSave,
    tips: tips.filter((t) => t.amount > 0).sort((a, b) => b.amount - a.amount),
    trend,
    avg3,
  };
}

/** Compras del mes del informe, de la más nueva a la más antigua. */
export function purchasesInMonth(all: Purchase[], r: SpendingReport): Purchase[] {
  return all.filter((p) => p.boughtAt >= r.start && p.boughtAt < r.end).sort((a, b) => b.boughtAt - a.boughtAt);
}
