// Puente entre el asistente con IA y los datos del hogar.
import { guessCategory, money, type AlacenaData } from "./alacena";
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
};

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
    `Despensa: ${fmt(d.pantry.slice(0, 150).map((i) => `${i.name} ${i.qty} ${i.unit} [${i.cat}]`))}`,
    `Carnes en porciones: ${fmt(d.butcher.slice(0, 30).map((b) => `${b.name} quedan ${Math.round(b.remainingGrams)} g`))}`,
    `Mascotas: ${fmt(d.pets.slice(0, 10).map((p) => `${p.name} (${p.kind}) quedan ${Math.round(p.remainingGrams)} g, ${p.dailyGrams} g/día`))}`,
    `Deseos: ${fmt(d.wishlist.slice(0, 50).map((w) => `${w.name}${w.price ? ` ${money(w.price)}` : ""}${w.done ? " (comprado)" : ""}`))}`,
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

/** Ejecuta las acciones devueltas por la IA. Devuelve frases cortas de lo que no se pudo hacer. */
export async function runActions(list: AIAction[], data: AlacenaData, actions: Actions): Promise<string[]> {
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
          else await actions.addShopping(name, qty, shopUnit(a.unit) ?? "unid", validPrice(a.price) ?? 0, a.category || guessCategory(name).shopping);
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
          if (item) await actions.markBought(item);
          else if (name) await actions.addPantry(name, validQty(a.qty) ?? 1, pantryUnit(a.unit) ?? "unid", guessCategory(name).pantry);
          break;
        }
        case "add_pantry": {
          if (!name) break;
          const existing = findByName(data.pantry, name);
          const qty = validQty(a.qty) ?? 1;
          if (existing) await actions.changePantryQty(existing, qty);
          else await actions.addPantry(name, qty, pantryUnit(a.unit) ?? "unid", a.category || guessCategory(name).pantry);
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
          if (name) await actions.addWish(name, "", validPrice(a.price) ?? 0, "");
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
          const due = a.due_at ? Date.parse(a.due_at) : NaN;
          await actions.addReminder(text.slice(0, 300), Number.isFinite(due) ? due : null);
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
