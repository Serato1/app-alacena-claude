// Detecta el tamaño de un producto en su nombre y calcula el precio por kilo, litro o unidad.
export type Size = { amount: number; base: "kg" | "L" | "unid" };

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
  const units = t.match(/(\d+)\s*(?:un|unid|unidades|uds?)\b/);
  if (units) return { amount: parseInt(units[1], 10), base: "unid" };
  return null;
}

/** Precio por kilo/litro/unidad, ej. { value: 1190, label: "$1.190/L" } */
export function unitPrice(price: number, name: string): { value: number; base: Size["base"]; label: string } | null {
  const s = parseSize(name);
  if (!s || !(price > 0)) return null;
  const value = Math.round(price / s.amount);
  return { value, base: s.base, label: `$${value.toLocaleString("es-CL")}/${s.base === "unid" ? "unid" : s.base}` };
}

/** ¿Dos tamaños son "el mismo formato"? (diferencia de hasta 15 %) */
export function sameSize(a: Size | null, b: Size | null): boolean {
  if (!a || !b || a.base !== b.base) return false;
  return Math.abs(a.amount - b.amount) / Math.max(a.amount, b.amount) <= 0.15;
}
