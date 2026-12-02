// Detecta el tamaño de un producto en su nombre y calcula el precio por kilo, litro o unidad.
export type Size = { amount: number; base: "kg" | "L" | "m" | "unid" };

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;

/** "Leche Entera 1 L" → {1, L}; "Arroz 5 kg" → {5, kg}; "Bebida 6 x 350 ml" → {2.1, L}; "Huevos 12 un" → {12, unid} */
export function parseSize(name: string): Size | null {
  const t = name.toLowerCase().replace(/,/g, ".");
  let mult = 1;
  const pack = t.match(new RegExp(String.raw`(\d+)\s*(?:x|un\.? de|unidades de)\s*` + NUM + String.raw`\s*(kg|kilos?|g|gr|grs|gramos|l|lt|lts|litros?|ml|cc)\b`));
  if (pack) mult = parseInt(pack[1], 10);
  const m = pack
    ? [pack[0], pack[2], pack[3]]
    : t.match(new RegExp(NUM + String.raw`\s*(kg|kilos?|g|gr|grs|gramos|l|lt|lts|litros?|ml|cc)\b`));
  if (m) {
    const n = parseFloat(m[1]) * mult;
    const u = m[2];
    if (!(n > 0)) return null;
    if (/^(kg|kilo)/.test(u)) return { amount: n, base: "kg" };
    if (/^(g|gr|grs|gramos)$/.test(u)) return { amount: n / 1000, base: "kg" };
    if (/^(ml|cc)$/.test(u)) return { amount: n / 1000, base: "L" };
    return { amount: n, base: "L" };
  }
  const units = t.match(/(\d+)\s*(?:un|und|unid|unidades|uds?|rollos?)\b/);
  // Papel y toallas: "22 m 40 un" → 880 metros en total (para comparar el precio por metro).
  const meters = t.match(new RegExp(NUM + String.raw`\s*(?:m|mt|mts|metros?)\b(?!\s*(?:l|g)\b)`));
  if (meters) {
    const per = parseFloat(meters[1]);
    const packM = t.match(/(\d+)\s*x\s*\d+(?:[.,]\d+)?\s*(?:m|mt|mts|metros?)\b/);
    const count = packM ? parseInt(packM[1], 10) : units ? parseInt(units[1], 10) : 1;
    if (per > 0 && count > 0) return { amount: per * count, base: "m" };
  }
  if (units) return { amount: parseInt(units[1], 10), base: "unid" };
  return null;
}

/** Formato de dinero para las etiquetas de precio por unidad (la app lo ajusta según el país). */
let unitMoney: ((n: number) => string) | null = null;
export function setUnitMoney(fn: ((n: number) => string) | null) {
  unitMoney = fn;
}

/** Precio por kilo/litro/unidad, ej. { value: 1190, label: "$1.190/L" } */
export function unitPrice(price: number, name: string): { value: number; base: Size["base"]; label: string } | null {
  const s = parseSize(name);
  if (!s || !(price > 0)) return null;
  const exact = price / s.amount;
  const value = Math.round(exact);
  // Precios por metro son pequeños (papel: ~$10/m): se muestran con un decimal.
  const shown = exact < 100 ? exact.toLocaleString("es-CL", { maximumFractionDigits: 1 }) : value.toLocaleString("es-CL");
  return { value, base: s.base, label: `${unitMoney ? unitMoney(exact) : `$${shown}`}/${s.base}` };
}

/** ¿Dos tamaños son "el mismo formato"? (diferencia de hasta 15 %) */
export function sameSize(a: Size | null, b: Size | null): boolean {
  if (!a || !b || a.base !== b.base) return false;
  return Math.abs(a.amount - b.amount) / Math.max(a.amount, b.amount) <= 0.15;
}

/** Ordena por precio unitario (base más común); los que no se pueden comparar van después, por precio. */
export function sortByValue<T extends { price: number; productName: string }>(list: T[]): T[] {
  const per = list.map((p) => {
    const z = parseSize(p.productName);
    return z && p.price > 0 ? { base: z.base, value: p.price / z.amount } : null;
  });
  const counts = new Map<string, number>();
  for (const u of per) if (u) counts.set(u.base, (counts.get(u.base) ?? 0) + 1);
  const [base, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const useUnit = n >= Math.max(2, list.length * 0.5);
  return list
    .map((p, i) => ({ p, group: useUnit && per[i]?.base === base ? 0 : 1, key: useUnit && per[i]?.base === base ? per[i]!.value : p.price }))
    .sort((a, b) => a.group - b.group || a.key - b.key)
    .map((x) => x.p);
}
