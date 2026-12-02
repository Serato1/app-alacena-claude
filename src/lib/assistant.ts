// Asistente de Mi Alacena: entiende órdenes en español (escritas o dictadas) sin usar IA de pago.
// Convierte el texto en acciones sobre la lista de compras, la despensa y los deseos.

import { findInPantry, money, type AlacenaData } from "./alacena";

export type Target = "shopping" | "pantry" | "wishlist";
export type ParsedItem = { name: string; qty: number; unit: string };
export type Intent =
  | { kind: "add"; target: Target; items: ParsedItem[] }
  | { kind: "remove"; target: Target; names: string[] }
  | { kind: "bought"; names: string[] }
  | { kind: "have"; names: string[] }
  | { kind: "suggest" }
  | { kind: "total" }
  | { kind: "price"; name: string }
  | { kind: "update"; name: string | null; qty?: number; unit?: string; price?: number }
  | { kind: "help" }
  | { kind: "greet" }
  | { kind: "unknown" };

const NUMBERS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, quince: 15, veinte: 20, media: 0.5, medio: 0.5, "un par de": 2, "una docena de": 12,
};

const UNITS: Array<[RegExp, string]> = [
  [/^(kilos?|kg|kilogramos?)$/, "kg"],
  [/^(gramos?|gr|g)$/, "gr"],
  [/^(litros?|lt|l|lts)$/, "lt"],
  [/^(ml|mililitros?|cc)$/, "ml"],
  [/^(paquetes?|bolsas?|cajas?|packs?|bandejas?|mallas?)$/, "paquete"],
  [/^(unidades?|unid|u)$/, "unid"],
];

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[¿?¡!]|\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "2 litros de leche" → { name: "Leche", qty: 2, unit: "lt" } */
export function parseItem(raw: string): ParsedItem | null {
  let text = raw
    .trim()
    .replace(/(\d)([a-zA-Záéíóú])/g, "$1 $2")
    .replace(/^(de|del|la|las|el|los|unos|unas|algo de|mas|más)\s+/i, "")
    .trim();
  let qty = 1;
  let unit = "unid";

  const lower = text.toLowerCase();
  for (const phrase of ["un par de", "una docena de"]) {
    if (lower.startsWith(phrase + " ")) {
      qty = NUMBERS[phrase];
      text = text.slice(phrase.length).trim();
    }
  }
  const words = text.split(/\s+/);
  const first = words[0]?.toLowerCase() ?? "";
  const numeric = first.replace(",", ".");
  if (/^\d+([.]\d+)?$/.test(numeric)) {
    qty = parseFloat(numeric);
    words.shift();
  } else if (first in NUMBERS && words.length > 1) {
    qty = NUMBERS[first];
    words.shift();
  }
  const maybeUnit = (words[0] ?? "").toLowerCase();
  for (const [re, u] of UNITS) {
    if (re.test(maybeUnit) && words.length > 1) {
      unit = u;
      words.shift();
      break;
    }
  }
  if ((words[0] ?? "").toLowerCase() === "de") words.shift();
  const name = words.join(" ").replace(/\s+(por favor|porfa|pls)$/i, "").trim();
  if (name.length < 2) return null;
  return { name: cap(name), qty: qty > 0 && qty < 1000 ? qty : 1, unit };
}

/** Separa "leche, pan y 2 kilos de arroz" en partes. */
export function splitList(text: string): string[] {
  return text
    .split(/\s*(?:(?<!\d),|,(?!\d)|;|\s+y\s+|\s+e\s+|\s+ademas\s+|\s+también\s+|\s+tambien\s+)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function targetFrom(t: string): Target | null {
  if (/(deseo|deseos|wishlist)/.test(t)) return "wishlist";
  if (/(despensa|alacena|inventario|casa)\b/.test(t)) return "pantry";
  if (/(lista|compras?|super|supermercado|carro)/.test(t)) return "shopping";
  return null;
}

const stripTarget = (t: string) =>
  t
    .replace(
      /\s*(a|en|de|del|desde|para)\s+(la|el|mi|mis|los|las)?\s*(lista de (las )?compras|lista de deseos|deseos|lista|compras|despensa|alacena|inventario|carro)\s*$/i,
      "",
    )
    .trim();

export function parseIntent(input: string): Intent {
  // "soft" conserva mayúsculas y acentos; "t" es la misma frase sin acentos (mismo largo) para comparar.
  const original = input.replace(/[¿?¡!]|\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();
  const t = norm(original);
  if (!t) return { kind: "unknown" };

  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|ola)\b/.test(t) && t.split(" ").length <= 3) return { kind: "greet" };
  if (/(ayuda|que puedes hacer|como funciona|que sabes hacer|comandos)/.test(t)) return { kind: "help" };
  if (/(cuanto (llevo|gasto|cuesta la lista|sale la lista|es el total)|total de la (lista|compra)|presupuesto)/.test(t)) return { kind: "total" };
  if (/(que (me )?falta|que (debo|tengo que|hay que|necesito) comprar|que compro|sugier|recomiend|que se (esta|estan) (acabando|terminando)|que se acaba)/.test(t))
    return { kind: "suggest" };

  // Cambiar precio: "ponle precio 1990 a la leche", "cambia el precio de la leche a 1990"
  let m = t.match(/^(?:ponle|pon|cambia(?:le)?|cambiame|actualiza)\s+(?:el\s+)?precio\s+(?:de\s+(?:la\s+|el\s+|los\s+|las\s+)?)?(.+?)\s+(?:a|en)\s+\$?\s*([\d.]+)$/);
  if (m) return { kind: "update", name: cap(m[1]), price: parseFloat(m[2].replace(/\./g, "")) };
  m = t.match(/^(?:ponle|pon)\s+(?:precio\s+)?\$?\s*([\d.]+)\s+(?:de precio\s+)?(?:a|al)\s+(?:la\s+|el\s+|los\s+|las\s+)?(.+)$/);
  if (m) return { kind: "update", name: cap(m[2]), price: parseFloat(m[1].replace(/\./g, "")) };
  // Cambiar cantidad: "cambiame la carne de 1kg a 600gr", "cambia el arroz a 2 kilos", "cambiame de 1kg a 600gr"
  m = t
    .replace(/(\d)([a-z])/g, "$1 $2")
    .match(/^(?:cambia(?:me|le|lo|la)?|modifica|actualiza|corrige|deja(?:lo|la|me)?)\s+(.*?)\s*a\s+(\d+(?:[.,]\d+)?)\s*([a-z]+)?$/);
  if (m) {
    const unitWord = (m[3] ?? "").toLowerCase();
    const unit = UNITS.find(([re]) => re.test(unitWord))?.[1];
    const namePart = m[1]
      .replace(/\s*de\s+\d+(?:[.,]\d+)?\s*[a-z]*\s*$/, "")
      .replace(/^(la|el|los|las|lo)\s+/, "")
      .replace(/^(cantidad\s+de(l)?\s+)/, "")
      .trim();
    return { kind: "update", name: namePart ? cap(namePart) : null, qty: parseFloat(m[2].replace(",", ".")), unit };
  }

  m = t.match(/^(?:cual es el |cuanto (?:cuesta|vale|sale) (?:el |la |los |las )?|precio (?:de |del |de la |de los )?|precios (?:de |del )?)(.+)$/);
  if (m && !/lista/.test(m[1])) return { kind: "price", name: cap(m[1].replace(/^(el|la|los|las)\s+/, "").trim()) };

  m = t.match(/^(?:tengo|hay(?! que)|queda|quedan|me queda|me quedan|tenemos)\s+(.+)$/);
  if (m) return { kind: "have", names: splitList(stripTarget(m[1])).map((s) => cap(s.replace(/^(de |del |la |el |los |las )/, ""))) };

  m = t.match(/^(?:ya )?(?:compre|compramos|ya tengo|traje|trajimos)\s+(.+)$/);
  if (m) return { kind: "bought", names: splitList(stripTarget(m[1])).map((s) => cap(s.replace(/^(la |el |los |las |de )/, ""))) };

  m = t.match(/^(?:quita|quitar|saca|sacar|elimina|eliminar|borra|borrar|remueve)\s+(.+)$/);
  if (m) {
    const target = targetFrom(m[1]) ?? "shopping";
    return { kind: "remove", target, names: splitList(stripTarget(m[1])).map((s) => cap(s.replace(/^(la |el |los |las |de )/, ""))) };
  }

  m = t.match(/^(?:agrega|agregar|agregame|añade|anade|añadir|anadir|anota|anotar|apunta|pon|poner|suma|sumar|incluye|necesito|necesitamos|hay que comprar|compra|comprar|falta|faltan|me falta|me faltan|quiero)\s+(.+)$/);
  if (m) {
    let target: Target = targetFrom(m[1]) ?? "shopping";
    if (/^(quiero|me gustaria)/.test(t) && targetFrom(m[1]) === null) target = "wishlist";
    // Conserva mayúsculas/acentos del texto original para los nombres.
    const rest = original.slice(m[0].length - m[1].length);
    const items = splitList(stripTarget(rest)).map(parseItem).filter((x): x is ParsedItem => !!x);
    return items.length ? { kind: "add", target, items } : { kind: "unknown" };
  }

  // Una lista suelta ("leche, pan y huevos") se entiende como agregar a compras.
  if (/,|\sy\s/.test(t) || /^\d/.test(t)) {
    const items = splitList(original).map(parseItem).filter((x): x is ParsedItem => !!x);
    if (items.length) return { kind: "add", target: "shopping", items };
  }
  return { kind: "unknown" };
}

const sameItem = (a: string, b: string) => norm(a) === norm(b) || norm(a).replace(/s$/, "") === norm(b).replace(/s$/, "");
export const findByName = <T extends { name: string }>(list: T[], name: string) =>
  list.find((x) => sameItem(x.name, name)) ?? list.find((x) => norm(x.name).includes(norm(name)) || norm(name).includes(norm(x.name)));

/** Sugerencias según lo que se está acabando en la casa. */
export function suggestions(data: AlacenaData): string[] {
  const out: string[] = [];
  const inList = (n: string) => data.shopping.some((s) => sameItem(s.name, n));
  for (const p of [...data.pantry].sort((a, b) => a.qty - b.qty)) {
    if (p.qty <= 1 && !inList(p.name)) out.push(`${p.name} (${p.qty <= 0 ? "sin stock" : `queda ${p.qty} ${p.unit}`})`);
  }
  for (const pet of data.pets) {
    const days = pet.dailyGrams > 0 ? Math.floor(pet.remainingGrams / pet.dailyGrams) : 99;
    if (days <= 5 && !inList(pet.foodName || `Comida de ${pet.name}`)) out.push(`${pet.foodName || `Comida de ${pet.name}`} (a ${pet.name} le quedan ~${days} días)`);
  }
  for (const b of data.butcher) {
    if (b.remainingGrams < b.gramsPerPortion && !inList(b.name)) out.push(`${b.name} (se acabaron las porciones)`);
  }
  return out.slice(0, 8);
}

export function haveAnswer(name: string, data: AlacenaData): string {
  const { exact, similar } = findInPantry(name, data.pantry);
  if (exact) return exact.qty > 0 ? `Sí, tienes ${exact.qty} ${exact.unit} de ${exact.name}.` : `${exact.name} está en la despensa pero sin stock.`;
  const s = similar.filter((p) => p.qty > 0);
  const starts = s.filter((p) => norm(p.name).startsWith(norm(name)));
  if (starts.length) return `Sí, tienes ${starts.map((p) => `${p.name} (${p.qty} ${p.unit})`).join(" y ")}.`;
  if (s.length) return `${name} tal cual no, pero tienes ${s.map((p) => `${p.name} (${p.qty} ${p.unit})`).join(" y ")}.`;
  const listed = findByName(data.shopping, name);
  return listed ? `No tienes ${name}, pero ya está en la lista de compras.` : `No tienes ${name}. ¿Lo agrego a la lista? Di "agrega ${name.toLowerCase()}".`;
}

export function totalAnswer(data: AlacenaData): string {
  if (!data.shopping.length) return "Tu lista de compras está vacía.";
  const total = data.shopping.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
  const missing = data.shopping.filter((i) => !i.price).length;
  return `Llevas ${data.shopping.length} productos por ${money(total)}${missing ? ` (${missing} sin precio, no están sumados)` : ""}.`;
}

export const HELP = [
  "Puedo ayudarte con cosas como:",
  "• “agrega 2 litros de leche y pan” → a la lista de compras",
  "• “agrega arroz a la despensa” · “quiero una freidora” → a deseos",
  "• “compré la leche” → la paso a la despensa",
  "• “quita el pan de la lista”",
  "• “¿tengo huevos?” · “¿qué me falta?”",
  "• “¿cuánto llevo?” · “precio del aceite”",
  "• “cámbiame la carne de 1 kg a 600 gr” · “ponle precio 1990 a la leche”",
  "Toca 🎤 para dictar en vez de escribir.",
].join("\n");
