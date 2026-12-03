// Constantes, tema y utilidades compartidas de Kasa.
import { formatActive } from "./country";

export const PANTRY_CATEGORIES = [
  "Carnes",
  "Frutas y verduras",
  "Granos y pastas",
  "Enlatados",
  "Lácteos",
  "Snacks",
  "Bebidas",
  "Limpieza",
  "Otros",
];
export const PANTRY_UNITS = ["unid", "kg", "g", "L", "ml", "paquete"];
export const SHOPPING_UNITS = ["unid", "kg", "gr", "lt", "ml", "paquete"];
export const SHOPPING_CATEGORIES = [
  "Carne",
  "Pollo",
  "Pescado",
  "Embutidos",
  "Arroz y granos",
  "Frutas y verduras",
  "Lácteos",
  "Enlatados",
  "Snacks",
  "Bebidas",
  "Limpieza",
  "Otros",
];
const SHOPPING_TO_PANTRY: Record<string, string> = {
  Carne: "Carnes",
  Pollo: "Carnes",
  Pescado: "Carnes",
  Embutidos: "Carnes",
  "Arroz y granos": "Granos y pastas",
};
/** Convierte una categoría de compras en una categoría de despensa. */
export function pantryCategoryFor(shoppingCat: string): string {
  const cat = SHOPPING_TO_PANTRY[shoppingCat] ?? shoppingCat;
  return PANTRY_CATEGORIES.includes(cat) ? cat : "Otros";
}
/** Convierte unidades de compras a las de la despensa (gr → g, lt → L). */
export function pantryUnitFor(shoppingUnit: string): string {
  return ({ gr: "g", lt: "L" } as Record<string, string>)[shoppingUnit] ?? shoppingUnit;
}

export const MEAT_CUTS = ["Vacuno", "Pollo", "Cerdo", "Pescado", "Cordero", "Otro"];
export const PET_KINDS = ["Perro", "Gato", "Conejo", "Ave", "Pez", "Otro"];
export const AVATARS = ["🙂", "👩", "👨", "👵", "👴", "🧑‍🍳", "👧", "🧑"];
export const PROFILE_KEY = "alacena-my-profile-v1";

export const C = {
  bg: "var(--c-bg)",
  card: "var(--c-card)",
  border: "var(--c-border)",
  text: "var(--c-text)",
  textMuted: "var(--c-textMuted)",
  header: "var(--c-header)",
  headerText: "var(--c-headerText)",
  headerSub: "var(--c-headerSub)",
  green: "var(--c-green)",
  greenSoft: "var(--c-greenSoft)",
  blue: "var(--c-blue)",
  blueSoft: "var(--c-blueSoft)",
  clay: "var(--c-clay)",
  claySoft: "var(--c-claySoft)",
  gold: "var(--c-gold)",
  goldSoft: "var(--c-goldSoft)",
  red: "var(--c-red)",
  redSoft: "var(--c-redSoft)",
  inputBg: "var(--c-inputBg)",
  segBg: "var(--c-segBg)",
};
export const SHADOW = "var(--shadow)";

export const CATEGORY_COLORS: Record<string, string> = {
  Carne: C.clay,
  Pollo: C.gold,
  Pescado: C.blue,
  Embutidos: C.red,
  "Arroz y granos": "#A16207",
  "Frutas y verduras": C.green,
  Carnes: C.clay,
  "Granos y pastas": C.gold,
  Enlatados: C.blue,
  Lácteos: "#6D28D9",
  Snacks: C.red,
  Bebidas: C.blue,
  Limpieza: "#0E7490",
  Otros: C.textMuted,
};

/** Fecha local de hoy en formato YYYY-MM-DD. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Días completos entre dos fechas YYYY-MM-DD (nunca negativo). */
export function daysBetween(from: string | null | undefined, to: string): number {
  if (!from) return 0;
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 864e5));
}

export function timeAgo(ms: number): string {
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return "recién";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

/** Dinero en la moneda del país del hogar (Chile: "$1.990", Perú: "S/ 11,99"...). */
export function money(n: number): string {
  return formatActive(n);
}

export function grams(g: number): string {
  return g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${Math.round(g)} g`;
}

export type Hint = { level: "buy" | "ok" | "maybe"; text: string } | null;

const STOP = new Set(["de", "la", "el", "los", "las", "en", "con", "sin", "y", "para", "x"]);
function words(s: string): string[] {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith("es") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}
const sameName = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

/** Busca en la despensa productos iguales o parecidos al nombre dado. */
export function findInPantry(name: string, pantry: PantryItem[]): { exact: PantryItem | null; similar: PantryItem[] } {
  const exact = pantry.find((p) => sameName(p.name, name)) ?? null;
  if (exact) return { exact, similar: [] };
  const q = words(name);
  if (!q.length) return { exact: null, similar: [] };
  const main = q[0];
  const similar = pantry.filter((p) => {
    const w = words(p.name);
    return w.some((x) => x === main || (main.length >= 4 && (x.startsWith(main) || main.startsWith(x)) && x.length >= 4));
  });
  return { exact: null, similar: similar.slice(0, 2) };
}

/** Indica si conviene comprar algo según lo que hay en la despensa. */
export function pantryHint(name: string, pantry: PantryItem[]): Hint {
  if (!name.trim()) return null;
  const { exact, similar } = findInPantry(name, pantry);
  if (exact) {
    if (exact.qty <= 0) return { level: "buy", text: `${exact.name} está sin stock en la alacena · conviene comprarlo` };
    return exact.qty <= 1
      ? { level: "buy", text: `Queda solo ${exact.qty} ${exact.unit} de ${exact.name} en la alacena · conviene comprarlo` }
      : { level: "ok", text: `Ya tienes ${exact.qty} ${exact.unit} en la alacena · revisa si lo necesitas` };
  }
  const inStock = similar.filter((p) => p.qty > 0);
  if (inStock.length) {
    return {
      level: "maybe",
      text: `No está tal cual, pero tienes ${inStock.map((p) => `${p.name} (${p.qty} ${p.unit})`).join(" y ")}`,
    };
  }
  return { level: "buy", text: "No hay en la despensa · conviene comprarlo" };
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return "No pudimos completar la acción. Inténtalo de nuevo.";
}

// ---------- Tipos de datos ----------
export type Profile = { name: string; avatar: string };

export type PantryItem = { id: string; name: string; qty: number; unit: string; cat: string; addedBy: string | null; expiresOn: string | null };
export type ShoppingItem = {
  id: string;
  name: string;
  qty: number;
  unit: string;
  price: number;
  cat: string;
  addedBy: string | null;
};
export type ButcherItem = {
  id: string;
  name: string;
  corte: string;
  totalGrams: number;
  gramsPerPortion: number;
  remainingGrams: number;
  date: string;
  addedBy: string | null;
};
export type WishItem = {
  id: string;
  name: string;
  store: string;
  price: number;
  link: string;
  done: boolean;
  addedBy: string | null;
};
export type PetItem = {
  id: string;
  name: string;
  kind: string;
  foodName: string;
  totalGrams: number;
  dailyGrams: number;
  remainingGrams: number;
  date: string;
  autoDaily: boolean;
  lastAutoDate: string;
  addedBy: string | null;
};
export type ActivityItem = {
  id: string;
  who: string;
  avatar: string | null;
  action: string;
  text: string;
  time: number;
};
export type Purchase = { id: string; name: string; qty: number; unit: string; price: number; total: number; cat: string; boughtBy: string | null; boughtAt: number };
export type Reminder = { id: string; text: string; dueAt: number | null; done: boolean; addedBy: string | null; createdAt: number };
export type AlacenaData = {
  pantry: PantryItem[];
  shopping: ShoppingItem[];
  butcher: ButcherItem[];
  wishlist: WishItem[];
  pets: PetItem[];
  activity: ActivityItem[];
  reminders: Reminder[];
  purchases: Purchase[];
  storePrices: StorePrice[];
  tracked: TrackedProduct[];
  pricePoints: PricePoint[];
  /** Intereses del hogar para las ofertas (null = aún no los elige). */
  interests: { interests: string[]; keywords: string[]; country?: string | null; budget?: number | null } | null;
  /** Lo que el asistente recuerda del hogar. */
  memory: MemoryNote[];
};
export type MemoryNote = { id: string; text: string; addedBy: string | null; createdAt: number };
/** Producto al que el hogar le sigue el precio. hints: datos previos de Knasta (precio anterior y más bajo reciente). */
export type TrackedProduct = {
  id: string;
  name: string;
  store: string;
  source: "super" | "knasta" | "solotodo";
  knastaKid: string | null;
  solotodoId: number | null;
  query: string;
  url: string | null;
  image: string | null;
  targetPrice: number | null;
  lastPrice: number | null;
  hints: { prevPrice: number | null; prevDay: string | null; bestPrice: number | null; bestDay: string | null };
  lastCheckedAt: number | null;
  missingSince: number | null;
  addedBy: string | null;
  createdAt: number;
};
export type PricePoint = { id: string; trackedId: string; price: number; listPrice: number | null; seenAt: number };
/** Precio anotado a mano por alguien del hogar (tiendas sin web: 58 Market, Mass, feria...). */
export type StorePrice = { id: string; store: string; product: string; price: number; notedBy: string | null; notedAt: number };
export const EMPTY_DATA: AlacenaData = { pantry: [], shopping: [], butcher: [], wishlist: [], pets: [], activity: [], reminders: [], purchases: [], storePrices: [], tracked: [], pricePoints: [], interests: null, memory: [] };

/** Días que faltan para una fecha YYYY-MM-DD (negativo si ya pasó). */
export function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const t = new Date(`${date}T00:00:00`).getTime();
  if (Number.isNaN(t)) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((t - today) / 864e5);
}
export function expiryText(date: string | null): { text: string; level: "ok" | "soon" | "today" | "expired" } | null {
  const d = daysUntil(date);
  if (d === null) return null;
  if (d < 0) return { text: d === -1 ? "venció ayer" : `venció hace ${-d} días`, level: "expired" };
  if (d === 0) return { text: "vence hoy", level: "today" };
  if (d === 1) return { text: "vence mañana", level: "soon" };
  if (d <= 3) return { text: `vence en ${d} días`, level: "soon" };
  return { text: `vence el ${new Date(`${date}T00:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}`, level: "ok" };
}

// ---------- Categoría automática según el nombre ----------
const CATEGORY_WORDS: Array<[RegExp, string, string]> = [
  // [patrón, categoría de compras, categoría de despensa]
  [/\b(pollo|pechuga|trutro|alita)/, "Pollo", "Carnes"],
  [/\b(pescado|salmon|merluza|reineta|atun fresco|camaron|marisco)/, "Pescado", "Carnes"],
  [/\b(jamon|salame|vienesa|longaniza|chorizo|mortadela|embutido|salchicha)/, "Embutidos", "Carnes"],
  [/\b(carne|posta|lomo|asado|filete|molida|cerdo|chuleta|costilla|vacuno|cordero|hamburguesa)/, "Carne", "Carnes"],
  [/\b(arroz|fideo|pasta|spaghetti|tallarin|lenteja|poroto|garbanzo|quinoa|avena|harina|pan|cereal|tortilla|azucar)/, "Arroz y granos", "Granos y pastas"],
  [/\b(leche|yogur|queso|mantequilla|crema|quesillo|manjar|huevo)/, "Lácteos", "Lácteos"],
  [/\b(tomate|lechuga|palta|papa|cebolla|zanahoria|manzana|platano|naranja|limon|fruta|verdura|ajo|pimenton|zapallo|pepino|uva|frutilla|brocoli)/, "Frutas y verduras", "Frutas y verduras"],
  [/\b(atun|lata|conserva|choclo en|arveja|durazno en|salsa de tomate|jurel)/, "Enlatados", "Enlatados"],
  [/\b(galleta|papas fritas|snack|chocolate|dulce|mani|chips|cabritas)/, "Snacks", "Snacks"],
  [/\b(bebida|jugo|agua|cafe|te\b|cerveza|vino|gaseosa|coca|nectar)/, "Bebidas", "Bebidas"],
  [/\b(detergente|cloro|lavaloza|jabon|confort|papel higienico|toalla|limpia|esponja|suavizante|shampoo|pasta de dientes|desodorante)/, "Limpieza", "Limpieza"],
];
export function guessCategory(name: string): { shopping: string; pantry: string } {
  const n = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  for (const [re, shopping, pantryCat] of CATEGORY_WORDS) if (re.test(n)) return { shopping, pantry: pantryCat };
  return { shopping: "Otros", pantry: "Otros" };
}
