import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import {
  EMPTY_DATA,
  daysBetween,
  money,
  grams,
  pantryCategoryFor,
  pantryUnitFor,
  today,
  type AlacenaData,
  type ButcherItem,
  type PantryItem,
  type PetItem,
  type Profile,
  type Reminder,
  type ShoppingItem,
  type WishItem,
} from "./alacena";

const num = (v: unknown) => (typeof v === "number" ? v : parseFloat(String(v ?? 0)) || 0);
const TABLES = ["pantry", "shopping", "butcher", "wishlist", "pets", "activity", "reminders", "purchases", "store_prices", "tracked_products", "price_points", "household_interests", "household_memory"] as const;

/** Datos para empezar a seguir el precio de un producto. */
export type TrackInput = {
  name: string;
  store: string;
  source: "super" | "knasta" | "solotodo";
  knastaKid?: string;
  solotodoId?: number;
  /** Historial previo (SoloTodo): precio más bajo de cada día. */
  seed?: Array<{ t: number; price: number }>;
  query: string;
  url?: string;
  image?: string;
  price: number;
  listPrice?: number;
  hints?: { prevPrice?: number; prevDay?: string; bestPrice?: number; bestDay?: string };
};

type Row = Record<string, unknown> & { id: string };

/** Carga y sincroniza en tiempo real todos los datos de un hogar. */
// Copia local de los datos del hogar: la app abre al instante y funciona sin señal (ej. dentro del súper).
const SNAP_KEY = (h: string) => `kasa-datos:${h}`;
function readSnapshot(h: string): AlacenaData | null {
  try {
    const raw = localStorage.getItem(SNAP_KEY(h));
    if (!raw) return null;
    const snap = JSON.parse(raw) as { v: number; data: AlacenaData };
    return snap.v === 1 ? { ...EMPTY_DATA, ...snap.data } : null;
  } catch {
    return null;
  }
}
function writeSnapshot(h: string, d: AlacenaData) {
  try {
    // Se recorta lo más pesado (historiales) para no llenar el teléfono.
    const slim = { ...d, purchases: d.purchases.slice(0, 400), pricePoints: d.pricePoints.slice(-1500), activity: d.activity.slice(0, 40) };
    localStorage.setItem(SNAP_KEY(h), JSON.stringify({ v: 1, at: Date.now(), data: slim }));
  } catch {
    /* sin espacio: no pasa nada */
  }
}

export function useAlacena(profile: Profile | null, householdId: string) {
  const [error, setError] = useState("");
  const [data, setData] = useState<AlacenaData>(() => readSnapshot(householdId) ?? EMPTY_DATA);
  const [loaded, setLoaded] = useState(() => readSnapshot(householdId) !== null);
  const [offline, setOffline] = useState(false);
  const loadSeq = useRef(0);
  const dataRef = useRef(data);
  dataRef.current = data;

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const q = (t: string) =>
        supabase.from(t).select("*").eq("household_id", householdId).order("created_at", { ascending: true });
      const since = new Date();
      since.setMonth(since.getMonth() - 6, 1);
      const [pantry, shopping, butcher, wishlist, pets, activity, reminders, purchases, storePrices, tracked, points, interests, memory] = await Promise.all([
        q("pantry"),
        q("shopping"),
        q("butcher"),
        q("wishlist"),
        q("pets"),
        supabase
          .from("activity")
          .select("*")
          .eq("household_id", householdId)
          .order("created_at", { ascending: false })
          .limit(60),
        q("reminders"),
        supabase
          .from("purchases")
          .select("*")
          .eq("household_id", householdId)
          .gte("bought_at", since.toISOString())
          .order("bought_at", { ascending: false })
          .limit(2000),
        supabase
          .from("store_prices")
          .select("*")
          .eq("household_id", householdId)
          .order("noted_at", { ascending: false })
          .limit(500),
        q("tracked_products"),
        supabase
          .from("price_points")
          .select("*")
          .eq("household_id", householdId)
          .gte("seen_at", since.toISOString())
          .order("seen_at", { ascending: true })
          .limit(5000),
        supabase.from("household_interests").select("*").eq("household_id", householdId).maybeSingle(),
        q("household_memory"),
      ]);
      // Si la tabla de recordatorios aún no existe, la app sigue funcionando sin ellos.
      for (const r of [pantry, shopping, butcher, wishlist, pets, activity]) if (r.error) throw r.error;

      // Descuento automático diario de comida de mascotas (idempotente: fija last_auto_date en hoy).
      const day = today();
      const petRows = ((pets.data ?? []) as Row[]).map((p) => ({ ...p }));
      for (const p of petRows) {
        if (!p.auto_daily) continue;
        const days = daysBetween(p.last_auto_date as string, day);
        if (days <= 0) continue;
        const remaining = Math.max(0, +(num(p.remaining_grams) - days * num(p.daily_grams)).toFixed(0));
        p.remaining_grams = remaining;
        p.last_auto_date = day;
        await supabase
          .from("pets")
          .update({ remaining_grams: remaining, last_auto_date: day })
          .eq("id", p.id)
          .eq("household_id", householdId)
          .throwOnError();
      }
      if (seq !== loadSeq.current) return;

      const rows = (r: { data: unknown }) => (r.data ?? []) as Row[];
      setData({
        pantry: rows(pantry).map((e) => ({
          id: e.id,
          name: String(e.name),
          qty: num(e.qty),
          unit: String(e.unit ?? "unid"),
          cat: String(e.cat ?? "Otros"),
          addedBy: (e.added_by as string) ?? null,
          expiresOn: (e.expires_on as string) ?? null,
        })),
        shopping: rows(shopping).map((e) => ({
          id: e.id,
          name: String(e.name),
          qty: num(e.qty),
          unit: String(e.unit ?? "unid"),
          price: num(e.price),
          cat: String(e.cat ?? "Otros"),
          addedBy: (e.added_by as string) ?? null,
        })),
        butcher: rows(butcher).map((e) => ({
          id: e.id,
          name: String(e.name),
          corte: String(e.corte ?? ""),
          totalGrams: num(e.total_grams),
          gramsPerPortion: num(e.grams_per_portion) || 1,
          remainingGrams: num(e.remaining_grams),
          date: String(e.date ?? ""),
          addedBy: (e.added_by as string) ?? null,
        })),
        wishlist: rows(wishlist).map((e) => ({
          id: e.id,
          name: String(e.name),
          store: String(e.store ?? ""),
          price: num(e.price),
          link: String(e.link ?? ""),
          done: Boolean(e.done),
          addedBy: (e.added_by as string) ?? null,
        })),
        pets: petRows.map((e) => ({
          id: e.id,
          name: String(e.name),
          kind: String(e.kind ?? ""),
          foodName: String(e.food_name ?? ""),
          totalGrams: num(e.total_grams),
          dailyGrams: num(e.daily_grams),
          remainingGrams: num(e.remaining_grams),
          date: String(e.date ?? ""),
          autoDaily: Boolean(e.auto_daily),
          lastAutoDate: String(e.last_auto_date ?? ""),
          addedBy: (e.added_by as string) ?? null,
        })),
        activity: rows(activity).map((e) => ({
          id: e.id,
          who: String(e.who ?? ""),
          avatar: (e.avatar as string) ?? null,
          action: String(e.action ?? ""),
          text: String(e.text ?? ""),
          time: new Date(String(e.created_at)).getTime(),
        })),
        reminders: (reminders.error ? [] : rows(reminders)).map((e) => ({
          id: e.id,
          text: String(e.text),
          dueAt: e.due_at ? new Date(String(e.due_at)).getTime() : null,
          done: Boolean(e.done),
          addedBy: (e.added_by as string) ?? null,
          createdAt: new Date(String(e.created_at)).getTime(),
        })),
        purchases: (purchases.error ? [] : rows(purchases)).map((e) => ({
          id: e.id,
          name: String(e.name),
          qty: num(e.qty),
          unit: String(e.unit ?? "unid"),
          price: num(e.price),
          total: num(e.total),
          cat: String(e.cat ?? "Otros"),
          boughtBy: (e.bought_by as string) ?? null,
          boughtAt: new Date(String(e.bought_at)).getTime(),
        })),
        storePrices: (storePrices.error ? [] : rows(storePrices)).map((e) => ({
          id: e.id,
          store: String(e.store ?? ""),
          product: String(e.product ?? ""),
          price: num(e.price),
          notedBy: (e.noted_by as string) ?? null,
          notedAt: new Date(String(e.noted_at)).getTime(),
        })),
        tracked: (tracked.error ? [] : rows(tracked)).map((e) => ({
          id: e.id,
          name: String(e.name),
          store: String(e.store),
          source: e.source === "knasta" ? "knasta" : e.source === "solotodo" ? "solotodo" : "super",
          knastaKid: (e.knasta_kid as string) ?? null,
          solotodoId: e.solotodo_id != null ? Number(e.solotodo_id) : null,
          query: String(e.query ?? e.name),
          url: (e.url as string) ?? null,
          image: (e.image as string) ?? null,
          targetPrice: e.target_price != null ? num(e.target_price) : null,
          lastPrice: e.last_price != null ? num(e.last_price) : null,
          hints: {
            prevPrice: e.hint_prev_price != null ? num(e.hint_prev_price) : null,
            prevDay: (e.hint_prev_day as string) ?? null,
            bestPrice: e.hint_best_price != null ? num(e.hint_best_price) : null,
            bestDay: (e.hint_best_day as string) ?? null,
          },
          lastCheckedAt: e.last_checked_at ? new Date(String(e.last_checked_at)).getTime() : null,
          missingSince: e.missing_since ? new Date(String(e.missing_since)).getTime() : null,
          addedBy: (e.added_by as string) ?? null,
          createdAt: new Date(String(e.created_at)).getTime(),
        })),
        pricePoints: (points.error ? [] : rows(points)).map((e) => ({
          id: e.id,
          trackedId: String(e.tracked_id),
          price: num(e.price),
          listPrice: e.list_price != null ? num(e.list_price) : null,
          seenAt: new Date(String(e.seen_at)).getTime(),
        })),
        interests:
          !interests.error && interests.data
            ? {
                interests: ((interests.data as { interests?: string[] }).interests ?? []).map(String),
                keywords: ((interests.data as { keywords?: string[] }).keywords ?? []).map(String),
                country: ((interests.data as { country?: string | null }).country ?? null) || null,
                budget: Number((interests.data as { monthly_budget?: number | string | null }).monthly_budget) || null,
              }
            : null,
        memory: (memory.error ? [] : rows(memory)).map((e) => ({
          id: e.id,
          text: String(e.text),
          addedBy: (e.added_by as string) ?? null,
          createdAt: new Date(String(e.created_at)).getTime(),
        })),
      });
      setLoaded(true);
      setError("");
      setOffline(false);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      // Sin conexión pero con copia local: se sigue mostrando lo último guardado.
      if (!navigator.onLine || readSnapshot(householdId)) {
        setOffline(true);
        return;
      }
      setError(
        e && typeof e === "object" && "message" in e
          ? String((e as { message: unknown }).message)
          : "No pudimos conectar con tu hogar. Revisa la conexión e inténtalo de nuevo.",
      );
    }
  }, [householdId]);

  useEffect(() => {
    void load();
    // Agrupa ráfagas de cambios en una sola recarga.
    let pending: number | undefined;
    const schedule = () => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => void load(), 250);
    };
    let channel = supabase.channel(`alacena:${householdId}`);
    for (const table of TABLES) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `household_id=eq.${householdId}` },
        schedule,
      );
    }
    channel.subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    const timer = window.setInterval(onVisible, 30000);
    return () => {
      ++loadSeq.current;
      window.clearTimeout(pending);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [load, householdId]);

  const who = profile?.name ?? null;
  const hh = householdId;

  const log = useCallback(
    async (action: string, text: string) => {
      if (!profile) return;
      await supabase
        .from("activity")
        .insert({ household_id: hh, who: profile.name, avatar: profile.avatar, action, text })
        .throwOnError();
    },
    [profile, hh],
  );

  const patch = (fn: (d: AlacenaData) => AlacenaData) => setData((d) => fn(d));

  // ---------- Despensa ----------
  const addPantry = async (name: string, qty: number, unit: string, cat: string, expiresOn: string | null = null) => {
    await supabase.from("pantry").insert({ household_id: hh, name, qty, unit, cat, added_by: who, expires_on: expiresOn }).throwOnError();
    await log("add", `agregó ${name} (${qty} ${unit}) a la alacena`);
    await load();
  };
  const changePantryQty = async (item: PantryItem, delta: number) => {
    const qty = Math.max(0, +(item.qty + delta).toFixed(2));
    patch((d) => ({ ...d, pantry: d.pantry.map((p) => (p.id === item.id ? { ...p, qty } : p)) }));
    await supabase.from("pantry").update({ qty }).eq("id", item.id).eq("household_id", hh).throwOnError();
  };
  const removePantry = async (item: PantryItem) => {
    await supabase.from("pantry").delete().eq("id", item.id).eq("household_id", hh).throwOnError();
    await log("remove", `quitó ${item.name} de la alacena`);
    await load();
  };

  const updatePantry = async (id: string, changes: Partial<Pick<PantryItem, "name" | "qty" | "unit" | "cat" | "expiresOn">>) => {
    patch((d) => ({ ...d, pantry: d.pantry.map((p) => (p.id === id ? { ...p, ...changes } : p)) }));
    const row: Record<string, unknown> = {};
    if (changes.name !== undefined) row.name = changes.name;
    if (changes.qty !== undefined) row.qty = Math.max(0, changes.qty);
    if (changes.unit !== undefined) row.unit = changes.unit;
    if (changes.cat !== undefined) row.cat = changes.cat;
    if (changes.expiresOn !== undefined) {
      row.expires_on = changes.expiresOn;
      row.expiry_notified_on = null;
    }
    await supabase.from("pantry").update(row).eq("id", id).eq("household_id", hh).throwOnError();
  };

  // ---------- Precios anotados en tiendas sin web (58 Market, Mass, feria...) ----------
  const addStorePrice = async (store: string, product: string, price: number) => {
    const s = store.trim().slice(0, 40);
    const p = product.trim().slice(0, 120);
    if (!s || !p || !(price > 0)) return;
    // Un solo precio vigente por tienda y producto: el nuevo reemplaza al anterior.
    const old = dataRef.current.storePrices.filter((x) => x.store.toLowerCase() === s.toLowerCase() && x.product.toLowerCase() === p.toLowerCase());
    for (const o of old) await supabase.from("store_prices").delete().eq("id", o.id).eq("household_id", hh).throwOnError();
    await supabase.from("store_prices").insert({ household_id: hh, store: s, product: p, price: Math.round(price), noted_by: who }).throwOnError();
    await log("add", `anotó ${p} a $${Math.round(price).toLocaleString("es-CL")} en ${s}`);
    await load();
  };
  const removeStorePrice = async (id: string) => {
    patch((d) => ({ ...d, storePrices: d.storePrices.filter((x) => x.id !== id) }));
    await supabase.from("store_prices").delete().eq("id", id).eq("household_id", hh).throwOnError();
  };

  // ---------- Seguimiento de precios ----------
  const trackProduct = async (p: TrackInput) => {
    const exists = dataRef.current.tracked.find(
      (t) => (p.knastaKid && t.knastaKid === p.knastaKid) || (p.solotodoId && t.solotodoId === p.solotodoId) || (t.store === p.store && t.name.toLowerCase() === p.name.toLowerCase()),
    );
    if (exists) return;
    const { data: row } = await supabase
      .from("tracked_products")
      .insert({
        household_id: hh,
        name: p.name.slice(0, 200),
        store: p.store.slice(0, 60),
        source: p.source,
        knasta_kid: p.knastaKid ?? null,
        solotodo_id: p.solotodoId ?? null,
        query: (p.query || p.name).slice(0, 120),
        url: p.url?.slice(0, 600) ?? null,
        image: p.image?.slice(0, 600) ?? null,
        last_price: p.price,
        last_checked_at: new Date().toISOString(),
        hint_prev_price: p.hints?.prevPrice ?? null,
        hint_prev_day: p.hints?.prevDay ?? null,
        hint_best_price: p.hints?.bestPrice ?? null,
        hint_best_day: p.hints?.bestDay ?? null,
        added_by: who,
      })
      .select("id")
      .single()
      .throwOnError();
    const id = (row as { id: string }).id;
    const seed = (p.seed ?? []).filter((x) => x.price > 0 && x.t < Date.now() - 6 * 3600_000).slice(-60);
    await supabase
      .from("price_points")
      .insert([
        ...seed.map((x) => ({ tracked_id: id, household_id: hh, price: x.price, seen_at: new Date(x.t).toISOString() })),
        { tracked_id: id, household_id: hh, price: p.price, list_price: p.listPrice && p.listPrice > p.price ? p.listPrice : null },
      ])
      .throwOnError();
    await log("add", `empezó a seguir el precio de ${p.name} (${p.store})`);
    await load();
  };
  const untrackProduct = async (id: string) => {
    patch((d) => ({ ...d, tracked: d.tracked.filter((t) => t.id !== id), pricePoints: d.pricePoints.filter((x) => x.trackedId !== id) }));
    await supabase.from("tracked_products").delete().eq("id", id).eq("household_id", hh).throwOnError();
  };
  const setTrackTarget = async (id: string, target: number | null) => {
    patch((d) => ({ ...d, tracked: d.tracked.map((t) => (t.id === id ? { ...t, targetPrice: target } : t)) }));
    await supabase.from("tracked_products").update({ target_price: target }).eq("id", id).eq("household_id", hh).throwOnError();
  };

  // ---------- Memoria del asistente ----------
  const addMemory = async (text: string) => {
    const t = text.trim().slice(0, 300);
    if (!t || dataRef.current.memory.some((m) => m.text.toLowerCase() === t.toLowerCase())) return;
    await supabase.from("household_memory").insert({ household_id: hh, text: t, added_by: who }).throwOnError();
    await load();
  };
  const removeMemory = async (id: string) => {
    patch((d) => ({ ...d, memory: d.memory.filter((m) => m.id !== id) }));
    await supabase.from("household_memory").delete().eq("id", id).eq("household_id", hh).throwOnError();
  };

  // ---------- Intereses para ofertas ----------
  const saveInterests = async (interests: string[], keywords: string[]) => {
    const value = { interests: interests.slice(0, 30), keywords: keywords.map((k) => k.trim().slice(0, 40)).filter(Boolean).slice(0, 40) };
    patch((d) => ({ ...d, interests: { ...value, country: d.interests?.country ?? null, budget: d.interests?.budget ?? null } }));
    await supabase
      .from("household_interests")
      .upsert({ household_id: hh, ...value, updated_by: who, updated_at: new Date().toISOString() })
      .throwOnError();
  };

  // ---------- Gastos ----------
  const saveBudget = async (budget: number | null) => {
    const value = budget && budget > 0 ? Math.round(budget) : null;
    patch((d) => ({ ...d, interests: { interests: d.interests?.interests ?? [], keywords: d.interests?.keywords ?? [], country: d.interests?.country ?? null, budget: value } }));
    await supabase
      .from("household_interests")
      .upsert({ household_id: hh, monthly_budget: value, updated_by: who, updated_at: new Date().toISOString() })
      .throwOnError();
  };
  /** Ponerle precio a una compra que quedó sin precio (la fecha se conserva). */
  const setPurchasePrice = async (id: string, price: number) => {
    const p = Math.max(0, Math.round(price * 100) / 100);
    patch((d) => ({ ...d, purchases: d.purchases.map((x) => (x.id === id ? { ...x, price: p, total: Math.round(p * x.qty) } : x)) }));
    await supabase.from("purchases").update({ price: p }).eq("id", id).eq("household_id", hh).throwOnError();
  };

  // ---------- Recordatorios ----------
  const removePurchase = async (id: string) => {
    patch((d) => ({ ...d, purchases: d.purchases.filter((p) => p.id !== id) }));
    await supabase.from("purchases").delete().eq("id", id).eq("household_id", hh).throwOnError();
  };

  const addReminder = async (text: string, dueAt: number | null) => {
    await supabase
      .from("reminders")
      .insert({ household_id: hh, text, due_at: dueAt ? new Date(dueAt).toISOString() : null, added_by: who })
      .throwOnError();
    await log("add", `creó el recordatorio “${text}”`);
    await load();
  };
  const toggleReminder = async (r: Reminder) => {
    patch((d) => ({ ...d, reminders: d.reminders.map((x) => (x.id === r.id ? { ...x, done: !r.done } : x)) }));
    await supabase.from("reminders").update({ done: !r.done }).eq("id", r.id).eq("household_id", hh).throwOnError();
  };
  const removeReminder = async (r: Reminder) => {
    patch((d) => ({ ...d, reminders: d.reminders.filter((x) => x.id !== r.id) }));
    await supabase.from("reminders").delete().eq("id", r.id).eq("household_id", hh).throwOnError();
  };
  const updateWish = async (id: string, changes: Partial<Pick<WishItem, "name" | "price" | "store" | "link">>) => {
    patch((d) => ({ ...d, wishlist: d.wishlist.map((w) => (w.id === id ? { ...w, ...changes } : w)) }));
    await supabase.from("wishlist").update(changes).eq("id", id).eq("household_id", hh).throwOnError();
  };

  // ---------- Compras ----------
  const addShopping = async (name: string, qty: number, unit: string, price: number, cat = "Otros") => {
    await supabase
      .from("shopping")
      .insert({ household_id: hh, name, qty, unit, price, cat, unit_price: price, added_by: who })
      .throwOnError();
    await log("add", `agregó ${name} a la lista de compras`);
    await load();
  };
  const updateShopping = async (id: string, changes: Partial<Pick<ShoppingItem, "name" | "qty" | "unit" | "cat" | "price">>) => {
    patch((d) => ({ ...d, shopping: d.shopping.map((s) => (s.id === id ? { ...s, ...changes } : s)) }));
    const row: Record<string, unknown> = {};
    if (changes.name !== undefined) row.name = changes.name;
    if (changes.qty !== undefined) row.qty = changes.qty;
    if (changes.unit !== undefined) row.unit = changes.unit;
    if (changes.cat !== undefined) row.cat = changes.cat;
    if (changes.price !== undefined) {
      row.price = changes.price;
      row.unit_price = changes.price;
    }
    await supabase.from("shopping").update(row).eq("id", id).eq("household_id", hh).throwOnError();
  };
  const removeShopping = async (item: ShoppingItem) => {
    await supabase.from("shopping").delete().eq("id", item.id).eq("household_id", hh).throwOnError();
    await log("remove", `quitó ${item.name} de la lista de compras`);
    await load();
  };
  const markBought = async (item: ShoppingItem) => {
    const unit = pantryUnitFor(item.unit);
    patch((d) => ({ ...d, shopping: d.shopping.filter((s) => s.id !== item.id) }));
    const existing = dataRef.current.pantry.find(
      (p) => p.name.toLowerCase() === item.name.toLowerCase() && pantryUnitFor(p.unit) === unit,
    );
    if (existing) {
      await supabase
        .from("pantry")
        .update({ qty: +(existing.qty + item.qty).toFixed(2) })
        .eq("id", existing.id)
        .eq("household_id", hh)
        .throwOnError();
    } else {
      await supabase
        .from("pantry")
        .insert({ household_id: hh, name: item.name, qty: item.qty, unit, cat: pantryCategoryFor(item.cat), added_by: who })
        .throwOnError();
    }
    await supabase.from("shopping").delete().eq("id", item.id).eq("household_id", hh).throwOnError();
    // Registro para "Gastos del mes" (si la tabla no existe aún, no bloquea la compra).
    await supabase.from("purchases").insert({
      household_id: hh,
      name: item.name,
      qty: item.qty,
      unit: item.unit,
      price: item.price || 0,
      total: Math.round((item.price || 0) * (item.qty || 1)),
      cat: item.cat,
      bought_by: who,
    });
    await log("buy", `compró ${item.name} y lo agregó a la alacena`);
    await load();
  };

  /** Compra que no estaba en la lista (por ejemplo, de una boleta): despensa + gastos. */
  const buyDirect = async (name: string, qty: number, unit: string, price: number, cat: string) => {
    const pUnit = pantryUnitFor(unit);
    const existing = dataRef.current.pantry.find((p) => p.name.toLowerCase() === name.toLowerCase() && pantryUnitFor(p.unit) === pUnit);
    if (existing) {
      await supabase.from("pantry").update({ qty: +(existing.qty + qty).toFixed(2) }).eq("id", existing.id).eq("household_id", hh).throwOnError();
    } else {
      await supabase.from("pantry").insert({ household_id: hh, name, qty, unit: pUnit, cat: pantryCategoryFor(cat), added_by: who }).throwOnError();
    }
    await supabase.from("purchases").insert({ household_id: hh, name, qty, unit, price: price || 0, total: Math.round((price || 0) * (qty || 1)), cat, bought_by: who });
    await log("buy", `compró ${name} y lo agregó a la alacena`);
    await load();
  };

  /** Compra anotada a mano (feria, almacén, otro súper): solo el monto. Se resta del presupuesto del supermercado. */
  const addExpense = async (total: number, where: string, note: string) => {
    const amount = Math.round(total);
    if (!(amount > 0)) return;
    const name = (note.trim() || `Compra en ${where.trim() || "otro lugar"}`).slice(0, 80);
    await supabase.from("purchases").insert({ household_id: hh, name, qty: 1, unit: "unid", price: amount, total: amount, cat: "Otros", bought_by: who }).throwOnError();
    await log("buy", `anotó una compra de ${money(amount)}${where.trim() ? ` en ${where.trim()}` : ""}`);
    await load();
  };

  // ---------- Carnicería ----------
  const addButcher = async (name: string, corte: string, totalGrams: number, gramsPerPortion: number) => {
    await supabase
      .from("butcher")
      .insert({
        household_id: hh,
        name,
        corte,
        total_grams: totalGrams,
        grams_per_portion: gramsPerPortion,
        remaining_grams: totalGrams,
        added_by: who,
      })
      .throwOnError();
    await log("add", `agregó ${name} (${grams(totalGrams)}) a la carnicería`);
    await load();
  };
  const usePortion = async (item: ButcherItem, portions: number) => {
    const remaining = Math.max(0, Math.min(item.totalGrams, +(item.remainingGrams - portions * item.gramsPerPortion).toFixed(0)));
    patch((d) => ({ ...d, butcher: d.butcher.map((b) => (b.id === item.id ? { ...b, remainingGrams: remaining } : b)) }));
    await supabase.from("butcher").update({ remaining_grams: remaining }).eq("id", item.id).eq("household_id", hh).throwOnError();
    if (portions > 0) await log("portion", `usó 1 porción de ${item.name} (${item.gramsPerPortion} g)`);
    await load();
  };
  const updatePortionSize = async (id: string, g: number) => {
    await supabase.from("butcher").update({ grams_per_portion: g }).eq("id", id).eq("household_id", hh).throwOnError();
    await load();
  };
  const removeButcher = async (item: ButcherItem) => {
    await supabase.from("butcher").delete().eq("id", item.id).eq("household_id", hh).throwOnError();
    await log("remove", `eliminó el registro de ${item.name} de la carnicería`);
    await load();
  };

  // ---------- Deseos ----------
  const addWish = async (name: string, store: string, price: number, link: string) => {
    await supabase.from("wishlist").insert({ household_id: hh, name, store, price, link, added_by: who }).throwOnError();
    await log("add", `agregó ${name} a la lista de deseos`);
    await load();
  };
  const toggleWish = async (item: WishItem) => {
    const done = !item.done;
    patch((d) => ({ ...d, wishlist: d.wishlist.map((w) => (w.id === item.id ? { ...w, done } : w)) }));
    await supabase.from("wishlist").update({ done }).eq("id", item.id).eq("household_id", hh).throwOnError();
  };
  const removeWish = async (item: WishItem) => {
    await supabase.from("wishlist").delete().eq("id", item.id).eq("household_id", hh).throwOnError();
    await log("remove", `quitó ${item.name} de la lista de deseos`);
    await load();
  };

  // ---------- Mascotas ----------
  const addPet = async (name: string, kind: string, foodName: string, totalGrams: number, daily: number) => {
    const dailyGrams = kind === "Gato" && !daily ? 60 : daily;
    await supabase
      .from("pets")
      .insert({
        household_id: hh,
        name,
        kind,
        food_name: foodName,
        total_grams: totalGrams,
        daily_grams: dailyGrams,
        remaining_grams: totalGrams,
        auto_daily: kind === "Gato",
        last_auto_date: today(),
        added_by: who,
      })
      .throwOnError();
    await log("add", `agregó comida de ${name} (${grams(totalGrams)})`);
    await load();
  };
  const toggleAutoDaily = async (pet: PetItem) => {
    const auto = !pet.autoDaily;
    patch((d) => ({ ...d, pets: d.pets.map((p) => (p.id === pet.id ? { ...p, autoDaily: auto } : p)) }));
    await supabase
      .from("pets")
      .update({ auto_daily: auto, last_auto_date: today() })
      .eq("id", pet.id)
      .eq("household_id", hh)
      .throwOnError();
    await log(
      auto ? "add" : "remove",
      `${auto ? "activó" : "desactivó"} el descuento diario automático de ${pet.name} (${pet.dailyGrams} g/día)`,
    );
    await load();
  };
  const feedPet = async (pet: PetItem, times: number) => {
    const remaining = Math.max(0, +(pet.remainingGrams - times * pet.dailyGrams).toFixed(0));
    patch((d) => ({ ...d, pets: d.pets.map((p) => (p.id === pet.id ? { ...p, remainingGrams: remaining } : p)) }));
    await supabase.from("pets").update({ remaining_grams: remaining }).eq("id", pet.id).eq("household_id", hh).throwOnError();
    if (times > 0) await log("portion", `alimentó a ${pet.name} (${pet.dailyGrams} g)`);
    await load();
  };
  const refillPet = async (pet: PetItem, addGrams: number) => {
    await supabase
      .from("pets")
      .update({
        total_grams: +(pet.totalGrams + addGrams).toFixed(0),
        remaining_grams: +(pet.remainingGrams + addGrams).toFixed(0),
      })
      .eq("id", pet.id)
      .eq("household_id", hh)
      .throwOnError();
    await log("add", `agregó ${grams(addGrams)} de comida para ${pet.name}`);
    await load();
  };
  const updateDailyGrams = async (id: string, g: number) => {
    await supabase.from("pets").update({ daily_grams: g }).eq("id", id).eq("household_id", hh).throwOnError();
    await load();
  };
  const removePet = async (pet: PetItem) => {
    await supabase.from("pets").delete().eq("id", pet.id).eq("household_id", hh).throwOnError();
    await log("remove", `eliminó el registro de comida de ${pet.name}`);
    await load();
  };

  // Envuelve cada acción: si falla, muestra un aviso y recarga el estado real.
  function safe<A extends unknown[]>(fn: (...a: A) => Promise<void>) {
    return async (...args: A) => {
      setError("");
      try {
        await fn(...args);
      } catch {
        setError("No se pudo guardar el cambio. Revisa tu conexión: recargamos los datos para mostrarte el estado real.");
        void load();
      }
    };
  }

  // Guarda la copia local cada vez que cambian los datos.
  useEffect(() => {
    if (!loaded) return;
    const t = window.setTimeout(() => writeSnapshot(householdId, data), 800);
    return () => window.clearTimeout(t);
  }, [data, loaded, householdId]);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if (!navigator.onLine) setOffline(true);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return {
    error,
    retry: load,
    data,
    loaded,
    offline,
    actions: {
      addPantry: safe(addPantry),
      changePantryQty: safe(changePantryQty),
      removePantry: safe(removePantry),
      addShopping: safe(addShopping),
      updateShopping: safe(updateShopping),
      removeShopping: safe(removeShopping),
      markBought: safe(markBought),
      addButcher: safe(addButcher),
      usePortion: safe(usePortion),
      updatePortionSize: safe(updatePortionSize),
      removeButcher: safe(removeButcher),
      addWish: safe(addWish),
      toggleWish: safe(toggleWish),
      removeWish: safe(removeWish),
      addPet: safe(addPet),
      feedPet: safe(feedPet),
      refillPet: safe(refillPet),
      updateDailyGrams: safe(updateDailyGrams),
      toggleAutoDaily: safe(toggleAutoDaily),
      removePet: safe(removePet),
      updatePantry: safe(updatePantry),
      updateWish: safe(updateWish),
      addReminder: safe(addReminder),
      toggleReminder: safe(toggleReminder),
      removeReminder: safe(removeReminder),
      removePurchase: safe(removePurchase),
      saveBudget: safe(saveBudget),
      setPurchasePrice: safe(setPurchasePrice),
      addStorePrice: safe(addStorePrice),
      trackProduct: safe(trackProduct),
      saveInterests: safe(saveInterests),
      buyDirect: safe(buyDirect),
      addExpense: safe(addExpense),
      addMemory: safe(addMemory),
      removeMemory: safe(removeMemory),
      untrackProduct: safe(untrackProduct),
      setTrackTarget: safe(setTrackTarget),
      removeStorePrice: safe(removeStorePrice),
    },
  };
}

export type Actions = ReturnType<typeof useAlacena>["actions"];
