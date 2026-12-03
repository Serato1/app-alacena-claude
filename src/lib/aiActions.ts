// Puente entre el asistente con IA y los datos del hogar.
import { analyzeSpending } from "./spending";
import { guessCategory, money, type AlacenaData } from "./alacena";
import { analyze } from "./tracking";
import { computeHabits, habitsSummary } from "./habits";
import { activeCountry } from "./country";
import { buscarPrecios, buscarProductos } from "./api";
import { relevance } from "../../shared/text";
import { INTERESTS } from "../../shared/interests";
import { findByName } from "./assistant";
import type { Actions } from "./useAlacena";

export type AIAction = {
  type: string;
  name?: string;
  new_name?: string;
  qty?: number;
  unit?: string;
  price?: number;
  category?: string;
  text?: string;
  due_at?: string;
  expires_on?: string;
};
const validDate = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : undefined);

const SHOP_UNITS = ["unid", "kg", "gr", "lt", "ml", "paquete"];
const PANTRY_UNITS = ["unid", "kg", "g", "L", "ml", "paquete"];
const unitAlias: Record<string, string> = {
  g: "gr", gramo: "gr", gramos: "gr", gr: "gr", kg: "kg", kilo: "kg", kilos: "kg", l: "lt", lt: "lt", litro: "lt", litros: "lt",
  ml: "ml", unidad: "unid", unidades: "unid", unid: "unid", paquete: "paquete", paquetes: "paquete",
};
const shopUnit = (u?: string) => {
  const x = unitAlias[(u ?? "").toLowerCase()] ?? (u ?? "");
  return SHOP_UNITS.includes(x) ? x : undefined;
};
const pantryUnit = (u?: string) => {
  const x = shopUnit(u);
  if (!x) return undefined;
  const p = ({ gr: "g", lt: "L" } as Record<string, string>)[x] ?? x;
  return PANTRY_UNITS.includes(p) ? p : undefined;
};
const validQty = (q?: number) => (typeof q === "number" && Number.isFinite(q) && q > 0 && q < 100000 ? +q.toFixed(2) : undefined);
const validPrice = (p?: number) => (typeof p === "number" && Number.isFinite(p) && p >= 0 && p < 100000000 ? Math.round(p) : undefined);

/** Resumen compacto del hogar para la IA (sin datos personales: solo productos y recordatorios). */
export function buildContext(d: AlacenaData): string {
  const fmt = (xs: string[]) => (xs.length ? xs.join("; ") : "(vacío)");
  const now = Date.now();
  return [
    `Lista de compras: ${fmt(d.shopping.slice(0, 120).map((i) => `${i.name} ${i.qty} ${i.unit}${i.price ? ` a ${money(i.price)} c/u` : ""} [${i.cat}]`))}`,
    `Despensa: ${fmt(d.pantry.slice(0, 150).map((i) => `${i.name} ${i.qty} ${i.unit} [${i.cat}]${i.expiresOn ? ` (vence ${i.expiresOn})` : ""}`))}`,
    `Carnes en porciones: ${fmt(d.butcher.slice(0, 30).map((b) => `${b.name} quedan ${Math.round(b.remainingGrams)} g`))}`,
    `Mascotas: ${fmt(d.pets.slice(0, 10).map((p) => `${p.name} (${p.kind}) quedan ${Math.round(p.remainingGrams)} g, ${p.dailyGrams} g/día`))}`,
    `Deseos: ${fmt(d.wishlist.slice(0, 50).map((w) => `${w.name}${w.price ? ` ${money(w.price)}` : ""}${w.done ? " (comprado)" : ""}`))}`,
    `Precios que siguen: ${fmt(
      d.tracked.slice(0, 30).map((t) => {
        const a = analyze(t, d.pricePoints);
        return `${t.name} en ${t.store}: ahora ${a.current != null ? money(a.current) : "sin precio"}; veredicto "${a.title}"${a.min ? `; mínimo ${money(a.min.price)}` : ""}${a.avg ? `; promedio ${money(a.avg)}` : ""}${t.targetPrice ? `; objetivo ${money(t.targetPrice)}` : ""}`;
      }),
    )}`,
    `Hábitos de compra (aprendidos de su historial; úsalos para recomendar y para "¿qué me falta?"): ${habitsSummary(computeHabits(d))}`,
    `Memoria del hogar (lo que les pidieron recordar; respétalo siempre): ${fmt(d.memory.slice(-60).map((m) => m.text))}`,
    `Gastos: ${spendingSummary(d)}`,
    `Intereses para ofertas: ${fmt([...(d.interests?.interests ?? []).map((k) => INTERESTS.find((i) => i.key === k)?.label ?? k), ...(d.interests?.keywords ?? [])])}`,
    `Recordatorios pendientes: ${fmt(
      d.reminders
        .filter((r) => !r.done)
        .slice(0, 30)
        .map((r) => `${r.text}${r.dueAt ? ` (${r.dueAt < now ? "vencido" : "para"} ${new Date(r.dueAt).toLocaleString("es-CL")})` : ""}`),
    )}`,
  ].join("\n");
}

/** Fecha y hora local con zona horaria, ej. 2026-12-02T10:15:00-03:00 */
export function localNowISO(): string {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)} (${Intl.DateTimeFormat().resolvedOptions().timeZone}, ${d.toLocaleDateString("es-CL", { weekday: "long" })})`;
}

/** Deduce fecha/hora de frases simples: "mañana a las 10", "hoy 18:30", "el viernes", "en 2 horas". */
export function guessDue(text: string, now = new Date()): number | null {
  const t = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const d = new Date(now);
  let dayFound = false;
  const inMatch = t.match(/en (\d+) (minutos?|horas?|dias?)/);
  if (inMatch) {
    const n = parseInt(inMatch[1], 10);
    const ms = inMatch[2].startsWith("min") ? 6e4 : inMatch[2].startsWith("hora") ? 36e5 : 864e5;
    return now.getTime() + n * ms;
  }
  if (/pasado manana/.test(t)) {
    d.setDate(d.getDate() + 2);
    dayFound = true;
  } else if (/manana/.test(t)) {
    d.setDate(d.getDate() + 1);
    dayFound = true;
  } else if (/\bhoy\b/.test(t)) dayFound = true;
  const days = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  const wd = days.findIndex((x) => new RegExp(`\\b${x}\\b`).test(t));
  if (!dayFound && wd >= 0) {
    const diff = (wd - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
    dayFound = true;
  }
  const hm = t.match(/(?:a las|a la|las|tipo|como a las)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|de la tarde|de la noche|de la manana)?/);
  if (!dayFound && !hm) return null;
  let hour = 9;
  let min = 0;
  if (hm) {
    hour = parseInt(hm[1], 10);
    min = hm[2] ? parseInt(hm[2], 10) : 0;
    const suf = hm[3] ?? "";
    if ((suf === "pm" || suf.includes("tarde") || suf.includes("noche")) && hour < 12) hour += 12;
  }
  d.setHours(hour, min, 0, 0);
  if (d.getTime() < now.getTime() && !dayFound) d.setDate(d.getDate() + 1);
  return d.getTime();
}

const UNIT_LABEL = (u?: string) => (u ? ` ${u}` : "");
/** Frase corta de lo que hizo cada acción, para mostrar al usuario. */
export function describeAction(a: AIAction): string {
  const n = a.name ?? "";
  switch (a.type) {
    case "add_shopping": return `🛒 Agregado a la lista: ${n}${a.qty ? ` (${a.qty}${UNIT_LABEL(shopUnit(a.unit))})` : ""}`;
    case "update_shopping": return `✏️ Lista: ${n}${a.new_name ? ` → ${a.new_name}` : ""}${a.qty ? ` → ${a.qty}${UNIT_LABEL(shopUnit(a.unit))}` : ""}${a.price !== undefined ? ` → ${money(a.price)}` : ""}`;
    case "remove_shopping": return `🗑️ Quitado de la lista: ${n}`;
    case "mark_bought": return `✅ Comprado y pasado a la despensa: ${n}`;
    case "add_pantry": return `🥫 Agregado a la despensa: ${n}${a.qty ? ` (${a.qty}${UNIT_LABEL(pantryUnit(a.unit))})` : ""}`;
    case "update_pantry": return `✏️ Despensa: ${n}${a.new_name ? ` → ${a.new_name}` : ""}${a.qty !== undefined ? ` → ${a.qty}${UNIT_LABEL(pantryUnit(a.unit))}` : ""}${a.expires_on ? ` · vence ${a.expires_on}` : ""}`;
    case "remove_pantry": return `🗑️ Quitado de la despensa: ${n}`;
    case "add_wish": return `⭐ Agregado a deseos: ${n}`;
    case "update_wish": return `✏️ Deseos: ${n}${a.new_name ? ` → ${a.new_name}` : ""}${a.price !== undefined ? ` → ${money(a.price)}` : ""}`;
    case "remove_wish": return `🗑️ Quitado de deseos: ${n}`;
    case "add_reminder": return `⏰ Recordatorio: ${a.text || n}`;
    case "complete_reminder": return `✅ Recordatorio hecho: ${a.text || n}`;
    case "remove_reminder": return `🗑️ Recordatorio borrado: ${a.text || n}`;
    case "track_price": return `📈 Siguiendo el precio: ${n}`;
    case "remember": return `🧠 Lo recordaré: ${a.text || n}`;
    case "forget": return `🧹 Olvidado: ${a.text || n}`;
    case "use_portion": return `🥩 Porción usada: ${n}${a.qty ? ` (${a.qty})` : ""}`;
    case "feed_pet": return `🐾 Comida dada a ${n}`;
    case "refill_pet": return `🐾 Comida agregada para ${n}${a.qty ? ` (${a.qty >= 1000 ? `${a.qty / 1000} kg` : `${a.qty} g`})` : ""}`;
    default: return "";
  }
}

/** Resumen de gastos del mes (y comparación con el mismo período del mes anterior). */
function spendingSummary(d: AlacenaData): string {
  if (!d.purchases.length) return "(aún sin compras registradas)";
  const r = analyzeSpending(d.purchases, 0);
  const m = (n: number) => money(Math.round(n));
  const parts = [
    `este mes ${m(r.total)} en ${r.count} compras (a esta altura del mes pasado: ${m(r.prevTotal)})`,
    r.projected ? `proyección al cierre ${m(r.projected)}` : "",
    d.interests?.budget ? `presupuesto mensual ${m(d.interests.budget)}` : "sin presupuesto definido",
    r.byCat.length ? `por categoría: ${r.byCat.slice(0, 5).map((c) => `${c.cat} ${m(c.total)}`).join(", ")}` : "",
    `necesario ${m(r.byNeed.necesario)}, gustos/antojos ${m(r.byNeed.prescindible)}, otros ${m(r.byNeed.otros)}`,
    r.hormiga.length ? `gastos hormiga: ${r.hormiga.slice(0, 5).map((h) => `${h.name} ${h.times} veces = ${m(h.total)} (≈ ${m(h.perYear)}/año)`).join(", ")}` : "sin gastos hormiga",
    r.saved ? `ahorraron ${m(r.saved)} comprando bajo su precio habitual` : "",
    r.overpaid ? `pagaron ${m(r.overpaid)} sobre su precio habitual` : "",
    r.tips.length ? `podrían ahorrar ≈ ${m(r.couldSave)}/mes: ${r.tips.slice(0, 4).map((t) => `${t.text} (+${m(t.amount)})`).join("; ")}` : "",
    r.noPrice.length ? `${r.noPrice.length} compras sin precio (no suman)` : "",
    r.avg3 ? `promedio de los últimos meses ${m(r.avg3)}` : "",
  ];
  return parts.filter(Boolean).join("; ");
}

/** Operación para deshacer un cambio hecho por el asistente. */
export type UndoOp = { kind: "shopping" | "pantry" | "wish" | "reminder" | "tracked" | "memory"; name: string };

/** País y moneda para el asistente, ej. "Perú (PEN)". */
export const countryLabel = () => `${activeCountry().name} (${activeCountry().currency})`;

/** Ejecuta las acciones devueltas por la IA. Devuelve frases cortas de lo que no se pudo hacer. */
export async function runActions(list: AIAction[], data: AlacenaData, actions: Actions, userText = "", undo: UndoOp[] = []): Promise<string[]> {
  const problems: string[] = [];
  for (const a of list) {
    const name = (a.name ?? "").trim();
    try {
      switch (a.type) {
        case "add_shopping": {
          if (!name) break;
          const existing = findByName(data.shopping, name);
          const qty = validQty(a.qty) ?? 1;
          if (existing) await actions.updateShopping(existing.id, { qty: +(existing.qty + qty).toFixed(2), ...(validPrice(a.price) ? { price: validPrice(a.price) } : {}) });
          else {
            await actions.addShopping(name, qty, shopUnit(a.unit) ?? "unid", validPrice(a.price) ?? 0, a.category || guessCategory(name).shopping);
            undo.push({ kind: "shopping", name });
          }
          break;
        }
        case "update_shopping": {
          const item = findByName(data.shopping, name);
          if (!item) {
            problems.push(`no encontré “${name}” en la lista`);
            break;
          }
          await actions.updateShopping(item.id, {
            ...(a.new_name ? { name: a.new_name.trim() } : {}),
            ...(validQty(a.qty) ? { qty: validQty(a.qty) } : {}),
            ...(shopUnit(a.unit) ? { unit: shopUnit(a.unit) } : {}),
            ...(validPrice(a.price) !== undefined ? { price: validPrice(a.price) } : {}),
            ...(a.category ? { cat: a.category } : {}),
          });
          break;
        }
        case "remove_shopping": {
          const item = findByName(data.shopping, name);
          if (item) await actions.removeShopping(item);
          else problems.push(`no encontré “${name}” en la lista`);
          break;
        }
        case "mark_bought": {
          const item = findByName(data.shopping, name);
          const price = validPrice(a.price);
          if (item) {
            // Con el precio real (por ejemplo, de una boleta) los gastos quedan exactos.
            const changes = { ...(price ? { price } : {}), ...(validQty(a.qty) ? { qty: validQty(a.qty)! } : {}) };
            const bought = Object.keys(changes).length ? { ...item, ...changes } : item;
            if (Object.keys(changes).length) await actions.updateShopping(item.id, changes);
            await actions.markBought(bought);
          } else if (name) {
            // No estaba en la lista: se registra como compra (despensa + gastos).
            await actions.buyDirect(name, validQty(a.qty) ?? 1, shopUnit(a.unit) ?? "unid", price ?? 0, a.category || guessCategory(name).shopping);
          }
          break;
        }
        case "add_pantry": {
          if (!name) break;
          const existing = findByName(data.pantry, name);
          const qty = validQty(a.qty) ?? 1;
          if (existing) await actions.changePantryQty(existing, qty);
          else {
            await actions.addPantry(name, qty, pantryUnit(a.unit) ?? "unid", a.category || guessCategory(name).pantry, validDate(a.expires_on) ?? null);
            undo.push({ kind: "pantry", name });
          }
          if (existing && validDate(a.expires_on)) await actions.updatePantry(existing.id, { expiresOn: validDate(a.expires_on)! });
          break;
        }
        case "update_pantry": {
          const item = findByName(data.pantry, name);
          if (!item) {
            problems.push(`no encontré “${name}” en la despensa`);
            break;
          }
          await actions.updatePantry(item.id, {
            ...(a.new_name ? { name: a.new_name.trim() } : {}),
            ...(typeof a.qty === "number" && a.qty >= 0 ? { qty: +a.qty.toFixed(2) } : {}),
            ...(pantryUnit(a.unit) ? { unit: pantryUnit(a.unit) } : {}),
            ...(a.category ? { cat: a.category } : {}),
            ...(validDate(a.expires_on) ? { expiresOn: validDate(a.expires_on)! } : {}),
          });
          break;
        }
        case "remove_pantry": {
          const item = findByName(data.pantry, name);
          if (item) await actions.removePantry(item);
          else problems.push(`no encontré “${name}” en la despensa`);
          break;
        }
        case "add_wish":
          if (name) {
            await actions.addWish(name, "", validPrice(a.price) ?? 0, "");
            undo.push({ kind: "wish", name });
          }
          break;
        case "update_wish": {
          const item = findByName(data.wishlist, name);
          if (!item) {
            problems.push(`no encontré “${name}” en deseos`);
            break;
          }
          await actions.updateWish(item.id, {
            ...(a.new_name ? { name: a.new_name.trim() } : {}),
            ...(validPrice(a.price) !== undefined ? { price: validPrice(a.price) } : {}),
          });
          break;
        }
        case "remove_wish": {
          const item = findByName(data.wishlist, name);
          if (item) await actions.removeWish(item);
          else problems.push(`no encontré “${name}” en deseos`);
          break;
        }
        case "add_reminder": {
          const text = (a.text || name).trim();
          if (!text) break;
          const parsed = a.due_at ? Date.parse(a.due_at) : NaN;
          const due = Number.isFinite(parsed) ? parsed : guessDue(userText);
          a.due_at = due ? new Date(due).toISOString() : undefined;
          await actions.addReminder(text.slice(0, 300), due);
          undo.push({ kind: "reminder", name: text.slice(0, 300) });
          break;
        }
        case "track_price": {
          if (!name) break;
          // Busca el producto en los supermercados del país; en Chile también en tiendas (Knasta).
          const r = await buscarPrecios(name).catch(() => null);
          const q = (r?.quotes ?? []).map((x) => ({ x, s: relevance(name, x.productName) })).sort((p1, p2) => p2.s - p1.s)[0];
          if (q && q.s >= 0.5) {
            await actions.trackProduct({ name: q.x.productName, store: q.x.store, source: "super", query: name, url: q.x.url, price: q.x.price, listPrice: q.x.listPrice });
            undo.push({ kind: "tracked", name: q.x.productName });
            a.name = `${q.x.productName} (${q.x.store}, ${money(q.x.price)})`;
            break;
          }
          if (activeCountry().code === "CL") {
            const k = await buscarProductos(name).catch(() => null);
            const p = (k?.products ?? []).map((x) => ({ x, s: relevance(name, x.title) })).sort((p1, p2) => p2.s - p1.s)[0];
            if (p && p.s >= 0.5) {
              await actions.trackProduct({
                name: p.x.title,
                store: p.x.store,
                source: "knasta",
                knastaKid: p.x.kid,
                query: name,
                url: p.x.url,
                image: p.x.image,
                price: p.x.price,
                hints: { prevPrice: p.x.prevPrice, prevDay: p.x.prevDay, bestPrice: p.x.bestPrice, bestDay: p.x.bestDay },
              });
              undo.push({ kind: "tracked", name: p.x.title });
              a.name = `${p.x.title} (${p.x.store}, ${money(p.x.price)})`;
              break;
            }
          }
          problems.push(`no encontré “${name}” en las tiendas para seguir su precio`);
          break;
        }
        case "remember": {
          const text = (a.text || name).trim();
          if (!text) break;
          await actions.addMemory(text);
          undo.push({ kind: "memory", name: text.slice(0, 300) });
          break;
        }
        case "forget": {
          const text = (a.text || name).trim();
          const hit = findByName(data.memory.map((m) => ({ ...m, name: m.text })), text) ?? data.memory.find((m) => relevance(text, m.text) >= 0.6);
          if (hit) await actions.removeMemory(hit.id);
          else problems.push(`no encontré “${text}” en la memoria`);
          break;
        }
        case "use_portion": {
          const item = findByName(data.butcher, name);
          if (!item) {
            problems.push(`no encontré “${name}” en la carnicería`);
            break;
          }
          await actions.usePortion(item, Math.max(1, Math.round(validQty(a.qty) ?? 1)));
          break;
        }
        case "feed_pet":
        case "refill_pet": {
          const pet = findByName(data.pets, name);
          if (!pet) {
            problems.push(`no encontré a “${name}” en mascotas`);
            break;
          }
          if (a.type === "feed_pet") await actions.feedPet(pet, Math.max(1, Math.round(validQty(a.qty) ?? 1)));
          else await actions.refillPet(pet, Math.round(validQty(a.qty) ?? 0));
          break;
        }
        case "complete_reminder":
        case "remove_reminder": {
          const r = findByName(
            data.reminders.map((x) => ({ ...x, name: x.text })),
            a.text || name,
          );
          if (!r) {
            problems.push(`no encontré el recordatorio “${a.text || name}”`);
            break;
          }
          if (a.type === "remove_reminder") await actions.removeReminder(r);
          else if (!r.done) await actions.toggleReminder(r);
          break;
        }
      }
    } catch {
      problems.push(`no pude completar “${a.type}”`);
    }
  }
  return problems;
}

/** Deshace lo que agregó el asistente (busca por nombre en los datos actuales). */
export async function runUndo(ops: UndoOp[], data: AlacenaData, actions: Actions): Promise<number> {
  let n = 0;
  for (const op of ops) {
    try {
      if (op.kind === "shopping") {
        const it = findByName(data.shopping, op.name);
        if (it) (await actions.removeShopping(it), n++);
      } else if (op.kind === "pantry") {
        const it = findByName(data.pantry, op.name);
        if (it) (await actions.removePantry(it), n++);
      } else if (op.kind === "wish") {
        const it = findByName(data.wishlist, op.name);
        if (it) (await actions.removeWish(it), n++);
      } else if (op.kind === "reminder") {
        const it = [...data.reminders].reverse().find((r) => r.text === op.name);
        if (it) (await actions.removeReminder(it), n++);
      } else if (op.kind === "memory") {
        const it = data.memory.find((m) => m.text === op.name);
        if (it) (await actions.removeMemory(it.id), n++);
      } else if (op.kind === "tracked") {
        const it = [...data.tracked].reverse().find((t) => t.name === op.name);
        if (it) (await actions.untrackProduct(it.id), n++);
      }
    } catch {
      /* se ignora: quizás ya no existe */
    }
  }
  return n;
}
