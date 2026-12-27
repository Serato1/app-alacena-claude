// "Mi plata": finanzas personales de cada usuario (privadas: solo las ve su dueño).
// Lo libre del mes (lo que queda después de aportar a la casa), gastos fijos personales,
// gastos por categoría, ahorro con metas y lo que va quedando.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type Bucket = { name: string; emoji: string; limit?: number | null };
/** income/house/freeAmount son los valores "de siempre"; housePct = el aporte a la casa es un % del sueldo; variable = el sueldo cambia cada mes. */
export type PersonalBudget = { income: number | null; house: number | null; housePct?: number | null; variable?: boolean; freeAmount: number | null; buckets: Bucket[] };
/** Valores de un mes puntual (sueldo distinto, aporte distinto o libre distinto). month = "2026-12". */
export type PersonalMonth = { month: string; income: number | null; house: number | null; freeAmount: number | null };
export type PersonalFixed = { id: string; name: string; amount: number; emoji?: string; dueDay?: number | null; detail?: string | null; accountId?: string | null };
export type PersonalGoal = { id: string; name: string; emoji: string; target: number | null };
export type MoveKind = "gasto" | "ingreso" | "ahorro" | "retiro";
export type AccountKind = "debito" | "credito" | "digital" | "efectivo";
export type AccountPurpose = "personal" | "casa" | "fijos" | "ahorro" | "entretenimiento" | "mascotas" | "otro";
export type PersonalAccount = { id: string; name: string; bank: string | null; last4: string | null; kind: AccountKind; purpose: AccountPurpose; balance: number | null; monthly: number | null; /** Cuándo se anotó el saldo (para el efectivo: lo gastado después se resta solo). */ balanceAt?: number | null; /** Tarjeta de crédito: cupo total. */ creditLimit?: number | null };
export type IngestStatus = { connected: boolean; lastUsedAt: number | null; /** Última vez que el programa de Gmail revisó (aunque no hubiera correos nuevos). */ lastSeenAt?: number | null; uses: number; readPdfs?: boolean; consentedAt?: number | null };
/** Lo que el usuario le enseñó a Kasa: "con X, siempre haz Y". */
export type MoveRule = { whoKey: string; label: string | null; action: "gasto" | "ingreso" | "no_cuenta"; bucket: string | null };
export const PURPOSES: Array<{ key: AccountPurpose; label: string; emoji: string }> = [
  { key: "personal", label: "Personal", emoji: "👤" },
  { key: "casa", label: "Gastos de la casa", emoji: "🏠" },
  { key: "fijos", label: "Pagos fijos", emoji: "📌" },
  { key: "ahorro", label: "Ahorro", emoji: "🐷" },
  { key: "entretenimiento", label: "Entretenimiento", emoji: "🎬" },
  { key: "mascotas", label: "Mascotas", emoji: "🐾" },
  { key: "otro", label: "Otro", emoji: "💳" },
];
export const KINDS: Array<{ key: AccountKind; label: string }> = [
  { key: "debito", label: "Débito / cuenta" },
  { key: "credito", label: "Crédito" },
  { key: "digital", label: "Billetera digital" },
  { key: "efectivo", label: "Efectivo" },
];
export type PersonalMove = { id: string; kind: MoveKind; amount: number; note: string; bucket: string | null; fixedId: string | null; goalId: string | null; at: number; accountId?: string | null; source?: "manual" | "correo" | "cartola" | "aviso"; merchant?: string | null; isTransfer?: boolean; /** Detectado automáticamente y todavía sin confirmar. */ review?: boolean; /** "No cuenta": se ve, pero no suma ni resta. */ ignored?: boolean; whoKey?: string | null; housePaymentId?: string | null };
export type PersonalData = { budget: PersonalBudget | null; months?: PersonalMonth[]; accounts?: PersonalAccount[]; ingest?: IngestStatus; phone?: IngestStatus; rules?: MoveRule[]; fixed: PersonalFixed[]; /** Monto de un gasto fijo solo para un mes: clave `${fixedId}|${YYYY-MM}`. */ fixedMonths?: Record<string, number>; goals: PersonalGoal[]; moves: PersonalMove[] };

export const DEFAULT_BUCKETS: Bucket[] = [
  { name: "Comida y salidas", emoji: "🍔" },
  { name: "Transporte", emoji: "🚌" },
  { name: "Ropa y cuidado", emoji: "👕" },
  { name: "Gustos", emoji: "🎮" },
  { name: "Otros", emoji: "📦" },
];

const EMPTY: PersonalData = { budget: null, months: [], fixed: [], goals: [], moves: [] };
const SNAP = (uid: string) => `kasa-mi-plata:${uid}`;
const num = (v: unknown) => Number(v) || 0;
const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Lo libre del mes: el monto indicado, o el ingreso menos el aporte a la casa. */
export function freeOf(b: PersonalBudget | null): number | null {
  if (!b) return null;
  if (b.freeAmount != null) return b.freeAmount;
  if (b.income != null) return Math.max(0, b.income - houseFor(b, b.income));
  return null;
}

export const monthKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Aporte a la casa para un sueldo dado (monto fijo o % del sueldo). */
export function houseFor(b: PersonalBudget, income: number | null): number {
  if (b.housePct != null && income != null) return Math.round((income * b.housePct) / 100);
  return b.house ?? 0;
}

export type MonthFree = {
  free: number;
  income: number | null;
  house: number | null;
  /** El sueldo cambia y este mes aún no se ha indicado: se usa el de siempre como estimado. */
  estimated: boolean;
  /** Este mes tiene valores propios. */
  custom: boolean;
  /** Cuánto falta para cubrir el aporte a la casa (si el sueldo no alcanzó). */
  short: number;
};

/** Lo libre de un mes: usa los valores propios del mes si existen; si no, los de siempre. */
export function monthFree(d: PersonalData, start: number): MonthFree | null {
  const b = d.budget;
  if (!b) return null;
  const m = (d.months ?? []).find((x) => x.month === monthKey(start));
  const estimated = !!b.variable && !m;
  if (m?.freeAmount != null) return { free: m.freeAmount, income: null, house: null, estimated: false, custom: true, short: 0 };
  const income = m?.income ?? b.income;
  if (income != null) {
    const house = m?.house ?? houseFor(b, income);
    const raw = income - house;
    return { free: Math.max(0, raw), income, house, estimated, custom: !!m, short: raw < 0 ? -raw : 0 };
  }
  if (b.freeAmount != null) return { free: b.freeAmount, income: null, house: null, estimated, custom: false, short: 0 };
  return null;
}

export type MonthSummary = {
  start: number;
  end: number;
  isCurrent: boolean;
  info: MonthFree | null;
  free: number;
  extra: number;
  /** Gastos del mes (incluye los fijos ya pagados). */
  spent: number;
  fixedTotal: number;
  /** Fijos pagados completos este mes. */
  fixedPaid: Set<string>;
  /** Cuánto se ha pagado de cada fijo este mes (por id). */
  fixedPaidAmt: Map<string, number>;
  /** Monto de cada fijo en este mes (el habitual o el cambiado solo para este mes). */
  fixedAmount: Map<string, number>;
  /** Fijos que faltan por pagar este mes (se reservan). */
  fixedPending: number;
  /** Gastos que no son fijos. */
  variable: number;
  saved: number;
  withdrawn: number;
  /** Lo que queda disponible para gastar. */
  left: number;
  daysLeft: number;
  perDay: number;
  byBucket: Map<string, number>;
  /** Movimientos personales del mes (sin los de cuentas de la casa). */
  moves: PersonalMove[];
  /** Todos los movimientos del mes, incluidos los de cuentas de la casa. */
  allMoves: PersonalMove[];
  casaSpent: number;
  /** Todo lo del mes para mostrar, incluido lo que "no cuenta". */
  shown: PersonalMove[];
};

export function monthSummary(d: PersonalData, offset = 0, now = new Date()): MonthSummary {
  const s = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const start = s.getTime();
  const end = new Date(s.getFullYear(), s.getMonth() + 1, 1).getTime();
  const isCurrent = offset === 0;
  const shown = d.moves.filter((m) => m.at >= start && m.at < end).sort((a, b) => b.at - a.at);
  // Lo marcado como "no cuenta" (entre mis cuentas, me lo pasaron, etc.) no suma ni resta.
  const allMoves = shown.filter((m) => !m.ignored);
  // Lo pagado con cuentas de la casa no sale de la plata personal.
  const casaIds = new Set((d.accounts ?? []).filter((a) => a.purpose === "casa").map((a) => a.id));
  const isCasa = (m: PersonalMove) => !!m.accountId && casaIds.has(m.accountId);
  const moves = allMoves.filter((m) => !isCasa(m));
  const casaSpent = allMoves.filter((m) => isCasa(m) && m.kind === "gasto").reduce((a, m) => a + m.amount, 0);
  const sum = (k: MoveKind) => moves.filter((m) => m.kind === k).reduce((a, m) => a + m.amount, 0);
  const info = monthFree(d, start);
  const free = info?.free ?? 0;
  const extra = sum("ingreso");
  const spent = sum("gasto");
  const saved = sum("ahorro");
  const withdrawn = sum("retiro");
  const mk = monthKey(start);
  const fixedAmount = new Map(d.fixed.map((f) => [f.id, d.fixedMonths?.[`${f.id}|${mk}`] ?? f.amount]));
  const amt = (f: PersonalFixed) => fixedAmount.get(f.id) ?? f.amount;
  const fixedPaidAmt = new Map<string, number>();
  for (const m of allMoves) if (m.kind === "gasto" && m.fixedId) fixedPaidAmt.set(m.fixedId, (fixedPaidAmt.get(m.fixedId) ?? 0) + m.amount);
  const fixedPaid = new Set(d.fixed.filter((f) => (fixedPaidAmt.get(f.id) ?? 0) >= amt(f) * 0.999 && (fixedPaidAmt.get(f.id) ?? 0) > 0).map((f) => f.id));
  const fixedTotal = d.fixed.reduce((a, f) => a + amt(f), 0);
  const fixedPending = d.fixed.reduce((a, f) => a + Math.max(0, amt(f) - (fixedPaidAmt.get(f.id) ?? 0)), 0);
  const variable = moves.filter((m) => m.kind === "gasto" && !m.fixedId).reduce((a, m) => a + m.amount, 0);
  const left = free + extra + withdrawn - spent - saved - fixedPending;
  const daysInMonth = Math.round((end - start) / 86_400_000);
  const daysLeft = isCurrent ? daysInMonth - now.getDate() + 1 : 0;
  const byBucket = new Map<string, number>();
  for (const m of moves) if (m.kind === "gasto" && !m.fixedId) byBucket.set(m.bucket || "Otros", (byBucket.get(m.bucket || "Otros") ?? 0) + m.amount);
  return { start, end, isCurrent, info, free, extra, spent, fixedTotal, fixedPaid, fixedPaidAmt, fixedAmount, fixedPending, variable, saved, withdrawn, left, daysLeft, perDay: daysLeft > 0 ? Math.max(0, left) / daysLeft : 0, byBucket, moves, allMoves, shown, casaSpent };
}

/** Tarjeta de crédito: deuda anotada + compras detectadas después − pagos a la tarjeta. Sin deuda anotada, cuenta desde el 1 del mes. */
export function creditUsage(a: PersonalAccount, moves: PersonalMove[]): { used: number; limit: number | null; available: number | null } {
  const now = new Date();
  const since = a.balance != null && a.balanceAt ? a.balanceAt : new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  let used = a.balance ?? 0;
  for (const m of moves) {
    if (m.accountId !== a.id || m.at < since || m.ignored) continue;
    if (m.kind === "gasto") used += m.amount;
    else if (m.kind === "ingreso") used -= m.amount; // pago de la tarjeta o devolución
  }
  used = Math.max(0, Math.round(used));
  const limit = a.creditLimit ?? null;
  return { used, limit, available: limit != null ? limit - used : null };
}

/** Efectivo que tienes ahora: lo último que anotaste + lo que entró − lo que gastaste en efectivo desde entonces. */
export function cashNow(d: PersonalData): { account: PersonalAccount | null; amount: number | null; spentSince: number } {
  const account = (d.accounts ?? []).find((a) => a.kind === "efectivo") ?? null;
  if (!account || account.balance == null) return { account, amount: null, spentSince: 0 };
  const since = account.balanceAt ?? 0;
  let amount = account.balance, spentSince = 0;
  for (const m of d.moves) {
    if (m.accountId !== account.id || m.at < since) continue;
    if (m.kind === "ingreso" || m.kind === "retiro") amount += m.amount;
    else {
      amount -= m.amount;
      if (m.kind === "gasto") spentSince += m.amount;
    }
  }
  return { account, amount, spentSince };
}

/** Lo ahorrado (de todos los meses) por meta; la clave "" es el ahorro sin meta. */
export function savingsByGoal(d: PersonalData): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of d.moves) {
    if (x.kind !== "ahorro" && x.kind !== "retiro") continue;
    const k = x.goalId ?? "";
    m.set(k, (m.get(k) ?? 0) + (x.kind === "ahorro" ? x.amount : -x.amount));
  }
  return m;
}

function readSnap(uid: string): PersonalData | null {
  try {
    const raw = localStorage.getItem(SNAP(uid));
    return raw ? (JSON.parse(raw) as PersonalData) : null;
  } catch {
    return null;
  }
}
function writeSnap(uid: string, d: PersonalData) {
  try {
    localStorage.setItem(SNAP(uid), JSON.stringify(d));
  } catch {
    /* sin espacio */
  }
}

export function usePersonal(userId: string) {
  const [data, setData] = useState<PersonalData>(() => readSnap(userId) ?? EMPTY);
  const [loaded, setLoaded] = useState(() => !!readSnap(userId));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const since = new Date();
    since.setMonth(since.getMonth() - 13, 1);
    const [b, f, g, m, all, mo, ac, ikAll, fm, ru] = await Promise.all([
      supabase.from("personal_budget").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("personal_fixed").select("*").eq("user_id", userId).order("created_at"),
      supabase.from("personal_goals").select("*").eq("user_id", userId).order("created_at"),
      supabase.from("personal_moves").select("*").eq("user_id", userId).gte("at", since.toISOString()).order("at", { ascending: false }).limit(2000),
      // Ahorros antiguos (para el total de cada meta).
      supabase.from("personal_moves").select("*").eq("user_id", userId).in("kind", ["ahorro", "retiro"]).lt("at", since.toISOString()).limit(2000),
      supabase.from("personal_months").select("*").eq("user_id", userId).gte("month", monthKey(since.getTime())),
      supabase.from("personal_accounts").select("*").eq("user_id", userId).order("created_at"),
      supabase.from("personal_ingest_keys").select("label,last_used_at,last_seen_at,uses,read_pdfs,consented_at").eq("user_id", userId),
      supabase.from("personal_fixed_months").select("fixed_id,month,amount").eq("user_id", userId).gte("month", monthKey(since.getTime())),
      supabase.from("personal_rules").select("who_key,label,action,bucket").eq("user_id", userId).order("created_at"),
    ]);
    const keyRows = (ikAll.data ?? []) as Record<string, unknown>[];
    const ingestOf = (label: string): IngestStatus => {
      const k = keyRows.find((x) => (x.label ?? "gmail") === label);
      return k
        ? {
            connected: true,
            lastUsedAt: k.last_used_at ? new Date(String(k.last_used_at)).getTime() : null,
            lastSeenAt: k.last_seen_at ? new Date(String(k.last_seen_at)).getTime() : null,
            uses: num(k.uses),
            readPdfs: !!k.read_pdfs,
            consentedAt: k.consented_at ? new Date(String(k.consented_at)).getTime() : null,
          }
        : { connected: false, lastUsedAt: null, uses: 0 };
    };
    const err = b.error ?? f.error ?? g.error ?? m.error;
    if (err) {
      setError("No se pudo cargar. Revisa tu conexión.");
      setLoaded(true);
      return;
    }
    const row = b.data as Record<string, unknown> | null;
    const toMove = (x: Record<string, unknown>): PersonalMove => ({
      id: String(x.id),
      kind: x.kind as MoveKind,
      amount: num(x.amount),
      note: String(x.note ?? ""),
      bucket: (x.bucket as string) ?? null,
      fixedId: (x.fixed_id as string) ?? null,
      goalId: (x.goal_id as string) ?? null,
      at: new Date(String(x.at)).getTime(),
      accountId: (x.account_id as string) ?? null,
      source: ((x.source as string) ?? "manual") as PersonalMove["source"],
      merchant: (x.merchant as string) ?? null,
      isTransfer: !!x.is_transfer,
      review: !!x.review,
      ignored: !!x.ignored,
      whoKey: (x.who_key as string | null) ?? null,
      housePaymentId: (x.house_payment_id as string | null) ?? null,
    });
    const next: PersonalData = {
      budget: row
        ? {
            income: numOrNull(row.income),
            house: numOrNull(row.house),
            freeAmount: numOrNull(row.free_amount),
            housePct: numOrNull(row.house_pct),
            variable: !!row.variable,
            buckets: Array.isArray(row.buckets) && row.buckets.length ? (row.buckets as Bucket[]) : DEFAULT_BUCKETS,
          }
        : null,
      fixedMonths: Object.fromEntries(((fm.error ? [] : fm.data ?? []) as Record<string, unknown>[]).map((x) => [`${x.fixed_id}|${x.month}`, num(x.amount)])),
      months: ((mo.error ? [] : mo.data ?? []) as Record<string, unknown>[]).map((x) => ({ month: String(x.month), income: numOrNull(x.income), house: numOrNull(x.house), freeAmount: numOrNull(x.free_amount) })),
      accounts: ((ac.error ? [] : ac.data ?? []) as Record<string, unknown>[]).map((x) => ({
        id: String(x.id),
        name: String(x.name),
        bank: (x.bank as string) ?? null,
        last4: (x.last4 as string) ?? null,
        kind: x.kind as AccountKind,
        purpose: x.purpose as AccountPurpose,
        balance: numOrNull(x.balance),
        balanceAt: x.balance_at ? new Date(String(x.balance_at)).getTime() : null,
        monthly: numOrNull(x.monthly),
        creditLimit: numOrNull(x.credit_limit),
      })),
      ingest: ingestOf("gmail"),
      phone: ingestOf("celular"),
      rules: ((ru.data ?? []) as Record<string, unknown>[]).map((x) => ({ whoKey: String(x.who_key), label: (x.label as string | null) ?? null, action: x.action as MoveRule["action"], bucket: (x.bucket as string | null) ?? null })),
      fixed: ((f.data ?? []) as Record<string, unknown>[]).map((x) => ({ id: String(x.id), name: String(x.name), amount: num(x.amount), emoji: String(x.emoji ?? "📌"), dueDay: (x.due_day as number | null) ?? null, detail: (x.detail as string | null) ?? null, accountId: (x.account_id as string | null) ?? null })),
      goals: ((g.data ?? []) as Record<string, unknown>[]).map((x) => ({ id: String(x.id), name: String(x.name), emoji: String(x.emoji ?? "🎯"), target: numOrNull(x.target) })),
      moves: [...new Map([...((m.data ?? []) as Record<string, unknown>[]), ...((all.data ?? []) as Record<string, unknown>[])].map((x) => [String(x.id), x])).values()].map(toMove),
    };
    setError(null);
    setData(next);
    writeSnap(userId, next);
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    void load();
    const onFocus = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [load]);

  const patch = (fn: (d: PersonalData) => PersonalData) =>
    setData((d) => {
      const n = fn(d);
      writeSnap(userId, n);
      return n;
    });
  const run = async (fn: () => PromiseLike<{ error: unknown }>) => {
    const { error: e } = await fn();
    if (e) {
      setError("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
      await load();
      return false;
    }
    return true;
  };
  const tmp = () => `tmp-${Math.random().toString(36).slice(2)}`;

  const actions = {
    reload: load,
    clearError: () => setError(null),
    saveBudget: async (b: PersonalBudget) => {
      patch((d) => ({ ...d, budget: b }));
      return run(() =>
        supabase.from("personal_budget").upsert({
          user_id: userId,
          income: b.income,
          house: b.house,
          house_pct: b.housePct ?? null,
          variable: !!b.variable,
          free_amount: b.freeAmount,
          buckets: b.buckets,
          updated_at: new Date().toISOString(),
        }),
      );
    },
    /** Valores propios de un mes (sueldo, aporte o libre de ese mes). */
    saveMonth: async (m: PersonalMonth) => {
      patch((d) => ({ ...d, months: [...(d.months ?? []).filter((x) => x.month !== m.month), m] }));
      return run(() => supabase.from("personal_months").upsert({ user_id: userId, month: m.month, income: m.income, house: m.house, free_amount: m.freeAmount, updated_at: new Date().toISOString() }));
    },
    /** Vuelve a usar los valores de siempre para ese mes. */
    clearMonth: async (month: string) => {
      patch((d) => ({ ...d, months: (d.months ?? []).filter((x) => x.month !== month) }));
      return run(() => supabase.from("personal_months").delete().eq("user_id", userId).eq("month", month));
    },
    saveAccount: async (a: Omit<PersonalAccount, "id"> & { id?: string }) => {
      const prevBal = a.id ? (data.accounts ?? []).find((x) => x.id === a.id)?.balance : undefined;
      const balanceAt = a.balance != null && (prevBal === undefined || prevBal !== a.balance) ? new Date().toISOString() : undefined;
      const row = { name: a.name.slice(0, 40), bank: a.bank?.slice(0, 40) || null, last4: a.last4 && /^\d{4}$/.test(a.last4) ? a.last4 : null, kind: a.kind, purpose: a.purpose, balance: a.balance, monthly: a.monthly, credit_limit: a.kind === "credito" ? a.creditLimit ?? null : null, ...(balanceAt ? { balance_at: balanceAt } : {}) };
      if (a.id) {
        patch((d) => ({ ...d, accounts: (d.accounts ?? []).map((x) => (x.id === a.id ? { ...x, ...row } : x)) }));
        await run(() => supabase.from("personal_accounts").update(row).eq("id", a.id!));
      } else {
        patch((d) => ({ ...d, accounts: [...(d.accounts ?? []), { id: tmp(), ...row }] }));
        const ok = await run(() => supabase.from("personal_accounts").insert(row));
        if (ok) await load();
      }
    },
    /** La "cuenta" Efectivo (cash): si no existe, la crea. Devuelve su id. */
    cashAccount: async (): Promise<string | null> => {
      const have = (data.accounts ?? []).find((a) => a.kind === "efectivo");
      if (have && !have.id.startsWith("tmp-")) return have.id;
      const { data: row, error: e } = await supabase.from("personal_accounts").insert({ name: "Efectivo", kind: "efectivo", purpose: "personal" }).select("id").single();
      if (e || !row) return null;
      await load();
      return String((row as { id: string }).id);
    },
    removeAccount: async (id: string) => {
      patch((d) => ({ ...d, accounts: (d.accounts ?? []).filter((x) => x.id !== id), moves: d.moves.map((m) => (m.accountId === id ? { ...m, accountId: null } : m)) }));
      await run(() => supabase.from("personal_accounts").delete().eq("id", id));
    },
    /** Crea la llave personal para el script del correo (se muestra una sola vez). */
    newIngestKey: async (readPdfs: boolean, label: "gmail" | "celular" = "gmail"): Promise<string | null> => {
      // Solo con la autorización expresa del usuario (la base de datos la exige).
      const { data: k, error: e } = await supabase.rpc("personal_ingest_key_new", { p_consent: true, p_read_pdfs: readPdfs, p_label: label });
      if (e || typeof k !== "string") {
        setError("No se pudo crear la conexión. Intenta de nuevo.");
        return null;
      }
      const st: IngestStatus = { connected: true, lastUsedAt: null, lastSeenAt: null, uses: 0, readPdfs, consentedAt: Date.now() };
      patch((d) => (label === "gmail" ? { ...d, ingest: st } : { ...d, phone: st }));
      return k;
    },
    revokeIngestKey: async (label: "gmail" | "celular" = "gmail") => {
      const off: IngestStatus = { connected: false, lastUsedAt: null, uses: 0 };
      patch((d) => (label === "gmail" ? { ...d, ingest: off } : { ...d, phone: off }));
      await run(() => supabase.from("personal_ingest_keys").delete().eq("user_id", userId).eq("label", label));
    },
    /**
     * El usuario define qué es un movimiento detectado: gasto (con categoría o gasto fijo), ingreso o "no cuenta".
     * Con remember, Kasa lo hace solo la próxima vez con esa persona o comercio (y ordena los pendientes iguales).
     */
    classifyMove: async (m: PersonalMove, c: { action: "gasto" | "ingreso" | "no_cuenta"; bucket?: string | null; fixedId?: string | null }, remember: boolean) => {
      const kind: MoveKind = c.action === "ingreso" ? "ingreso" : c.action === "gasto" ? "gasto" : m.kind;
      const row = { kind, ignored: c.action === "no_cuenta", review: false, bucket: kind === "gasto" && c.action === "gasto" && !c.fixedId ? (c.bucket ?? m.bucket ?? "Otros") : kind === "gasto" ? m.bucket : null, fixed_id: c.action === "gasto" ? (c.fixedId ?? null) : null };
      const apply = (x: PersonalMove): PersonalMove => ({ ...x, kind, ignored: row.ignored, review: false, bucket: row.bucket, fixedId: row.fixed_id });
      const sameWho = remember && m.whoKey ? (x: PersonalMove) => x.id !== m.id && x.review && x.whoKey === m.whoKey : () => false;
      patch((d) => ({ ...d, moves: d.moves.map((x) => (x.id === m.id ? apply(x) : sameWho(x) ? { ...apply(x), fixedId: null } : x)), rules: remember && m.whoKey ? [...(d.rules ?? []).filter((r) => r.whoKey !== m.whoKey), { whoKey: m.whoKey, label: m.merchant || m.note || m.whoKey, action: c.action, bucket: row.bucket }] : d.rules }));
      // Si ese pago había quedado anotado como cuenta de la casa y ya no es gasto, se quita de allá.
      if (m.housePaymentId && c.action !== "gasto") await supabase.from("house_bill_payments").delete().eq("id", m.housePaymentId);
      const ok = await run(() => supabase.from("personal_moves").update(row).eq("id", m.id));
      if (ok && remember && m.whoKey) {
        await run(() => supabase.from("personal_rules").upsert({ who_key: m.whoKey!, label: (m.merchant || m.note || m.whoKey!).slice(0, 80), action: c.action, bucket: c.action === "gasto" ? row.bucket : null }));
        await run(() => supabase.from("personal_moves").update({ ...row, fixed_id: null }).eq("user_id", userId).eq("review", true).eq("who_key", m.whoKey!));
      }
      return ok;
    },
    removeRule: async (whoKey: string) => {
      patch((d) => ({ ...d, rules: (d.rules ?? []).filter((r) => r.whoKey !== whoKey) }));
      await run(() => supabase.from("personal_rules").delete().eq("who_key", whoKey));
    },
    /** Guarda varios movimientos (cartola). Los repetidos (mismo external_id) se ignoran. */
    importMoves: async (rows: Array<{ kind: MoveKind; amount: number; note: string; bucket: string | null; accountId: string | null; merchant: string; externalId: string; at: number; transfer?: boolean }>) => {
      const ok = await run(() =>
        supabase.from("personal_moves").upsert(
          rows.map((r) => ({
            kind: r.kind,
            amount: r.amount,
            note: r.note.slice(0, 120) || null,
            bucket: r.bucket,
            account_id: r.accountId,
            merchant: r.merchant.slice(0, 80) || null,
            external_id: r.externalId,
            source: "cartola",
            is_transfer: !!r.transfer,
            at: new Date(r.at).toISOString(),
          })),
          { onConflict: "user_id,external_id", ignoreDuplicates: true },
        ),
      );
      if (ok) await load();
      return ok;
    },
    addFixed: async (name: string, amount: number) => {
      const id = tmp();
      patch((d) => ({ ...d, fixed: [...d.fixed, { id, name, amount }] }));
      const ok = await run(() => supabase.from("personal_fixed").insert({ name: name.slice(0, 60), amount }));
      if (ok) await load();
    },
    setFixedMonth: async (fixedId: string, month: string, amount: number | null) => {
      const key = `${fixedId}|${month}`;
      patch((d) => {
        const fm = { ...(d.fixedMonths ?? {}) };
        if (amount == null) delete fm[key];
        else fm[key] = amount;
        return { ...d, fixedMonths: fm };
      });
      const ok = await run(() =>
        amount == null
          ? supabase.from("personal_fixed_months").delete().eq("fixed_id", fixedId).eq("month", month)
          : supabase.from("personal_fixed_months").upsert({ fixed_id: fixedId, month, amount }),
      );
      if (!ok) await load();
      return ok;
    },
    saveFixed: async (f: { id?: string; name: string; amount: number; emoji: string; dueDay: number | null; detail: string | null; accountId: string | null }) => {
      const row = { name: f.name.trim().slice(0, 60), amount: f.amount, emoji: f.emoji || "📌", due_day: f.dueDay, detail: f.detail?.trim().slice(0, 300) || null, account_id: f.accountId };
      if (f.id) patch((d) => ({ ...d, fixed: d.fixed.map((x) => (x.id === f.id ? { ...x, ...f } : x)) }));
      else patch((d) => ({ ...d, fixed: [...d.fixed, { ...f, id: tmp() }] }));
      const ok = await run(() => (f.id ? supabase.from("personal_fixed").update(row).eq("id", f.id) : supabase.from("personal_fixed").insert(row)));
      if (ok) await load();
      return ok;
    },
    removeFixed: async (id: string) => {
      patch((d) => ({ ...d, fixed: d.fixed.filter((f) => f.id !== id) }));
      await run(() => supabase.from("personal_fixed").delete().eq("id", id));
    },
    addGoal: async (name: string, emoji: string, target: number | null) => {
      patch((d) => ({ ...d, goals: [...d.goals, { id: tmp(), name, emoji, target }] }));
      const ok = await run(() => supabase.from("personal_goals").insert({ name: name.slice(0, 60), emoji, target }));
      if (ok) await load();
    },
    removeGoal: async (id: string) => {
      patch((d) => ({ ...d, goals: d.goals.filter((g) => g.id !== id), moves: d.moves.map((m) => (m.goalId === id ? { ...m, goalId: null } : m)) }));
      await run(() => supabase.from("personal_goals").delete().eq("id", id));
    },
    /** Cuánto efectivo tienes: lo anotado + lo que entró − lo gastado en efectivo desde entonces. */
    setCash: async (amount: number) => {
      const id = await actions.cashAccount();
      if (!id) return false;
      const at = new Date().toISOString();
      patch((d) => ({ ...d, accounts: (d.accounts ?? []).map((x) => (x.id === id ? { ...x, balance: amount, balanceAt: Date.now() } : x)) }));
      return run(() => supabase.from("personal_accounts").update({ balance: amount, balance_at: at }).eq("id", id));
    },
    addMove: async (m: Omit<PersonalMove, "id" | "at"> & { at?: number }) => {
      const at = m.at ?? Date.now();
      patch((d) => ({ ...d, moves: [{ ...m, id: tmp(), at }, ...d.moves] }));
      const ok = await run(() =>
        supabase.from("personal_moves").insert({
          kind: m.kind,
          amount: m.amount,
          note: m.note.slice(0, 120) || null,
          bucket: m.bucket,
          fixed_id: m.fixedId,
          goal_id: m.goalId,
          account_id: m.accountId ?? null,
          ignored: !!m.ignored,
          at: new Date(at).toISOString(),
        }),
      );
      if (ok) await load();
    },
    removeMove: async (id: string) => {
      patch((d) => ({ ...d, moves: d.moves.filter((m) => m.id !== id) }));
      if (!id.startsWith("tmp-")) await run(() => supabase.from("personal_moves").delete().eq("id", id));
    },
  };

  return { data, loaded, error, actions };
}
export type PersonalActions = ReturnType<typeof usePersonal>["actions"];
