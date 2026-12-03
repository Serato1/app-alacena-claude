// "Mi plata": finanzas personales de cada usuario (privadas: solo las ve su dueño).
// Lo libre del mes (lo que queda después de aportar a la casa), gastos fijos personales,
// gastos por categoría, ahorro con metas y lo que va quedando.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type Bucket = { name: string; emoji: string; limit?: number | null };
export type PersonalBudget = { income: number | null; house: number | null; freeAmount: number | null; buckets: Bucket[] };
export type PersonalFixed = { id: string; name: string; amount: number };
export type PersonalGoal = { id: string; name: string; emoji: string; target: number | null };
export type MoveKind = "gasto" | "ingreso" | "ahorro" | "retiro";
export type PersonalMove = { id: string; kind: MoveKind; amount: number; note: string; bucket: string | null; fixedId: string | null; goalId: string | null; at: number };
export type PersonalData = { budget: PersonalBudget | null; fixed: PersonalFixed[]; goals: PersonalGoal[]; moves: PersonalMove[] };

export const DEFAULT_BUCKETS: Bucket[] = [
  { name: "Comida y salidas", emoji: "🍔" },
  { name: "Transporte", emoji: "🚌" },
  { name: "Ropa y cuidado", emoji: "👕" },
  { name: "Gustos", emoji: "🎮" },
  { name: "Otros", emoji: "📦" },
];

const EMPTY: PersonalData = { budget: null, fixed: [], goals: [], moves: [] };
const SNAP = (uid: string) => `kasa-mi-plata:${uid}`;
const num = (v: unknown) => Number(v) || 0;
const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Lo libre del mes: el monto indicado, o el ingreso menos el aporte a la casa. */
export function freeOf(b: PersonalBudget | null): number | null {
  if (!b) return null;
  if (b.freeAmount != null) return b.freeAmount;
  if (b.income != null) return Math.max(0, b.income - (b.house ?? 0));
  return null;
}

export type MonthSummary = {
  start: number;
  end: number;
  isCurrent: boolean;
  free: number;
  extra: number;
  /** Gastos del mes (incluye los fijos ya pagados). */
  spent: number;
  fixedTotal: number;
  fixedPaid: Set<string>;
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
  moves: PersonalMove[];
};

export function monthSummary(d: PersonalData, offset = 0, now = new Date()): MonthSummary {
  const s = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const start = s.getTime();
  const end = new Date(s.getFullYear(), s.getMonth() + 1, 1).getTime();
  const isCurrent = offset === 0;
  const moves = d.moves.filter((m) => m.at >= start && m.at < end).sort((a, b) => b.at - a.at);
  const sum = (k: MoveKind) => moves.filter((m) => m.kind === k).reduce((a, m) => a + m.amount, 0);
  const free = freeOf(d.budget) ?? 0;
  const extra = sum("ingreso");
  const spent = sum("gasto");
  const saved = sum("ahorro");
  const withdrawn = sum("retiro");
  const fixedPaid = new Set(moves.filter((m) => m.kind === "gasto" && m.fixedId).map((m) => m.fixedId!));
  const fixedTotal = d.fixed.reduce((a, f) => a + f.amount, 0);
  const fixedPending = d.fixed.filter((f) => !fixedPaid.has(f.id)).reduce((a, f) => a + f.amount, 0);
  const variable = moves.filter((m) => m.kind === "gasto" && !m.fixedId).reduce((a, m) => a + m.amount, 0);
  const left = free + extra + withdrawn - spent - saved - fixedPending;
  const daysInMonth = Math.round((end - start) / 86_400_000);
  const daysLeft = isCurrent ? daysInMonth - now.getDate() + 1 : 0;
  const byBucket = new Map<string, number>();
  for (const m of moves) if (m.kind === "gasto" && !m.fixedId) byBucket.set(m.bucket || "Otros", (byBucket.get(m.bucket || "Otros") ?? 0) + m.amount);
  return { start, end, isCurrent, free, extra, spent, fixedTotal, fixedPaid, fixedPending, variable, saved, withdrawn, left, daysLeft, perDay: daysLeft > 0 ? Math.max(0, left) / daysLeft : 0, byBucket, moves };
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
    const [b, f, g, m, all] = await Promise.all([
      supabase.from("personal_budget").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("personal_fixed").select("*").eq("user_id", userId).order("created_at"),
      supabase.from("personal_goals").select("*").eq("user_id", userId).order("created_at"),
      supabase.from("personal_moves").select("*").eq("user_id", userId).gte("at", since.toISOString()).order("at", { ascending: false }).limit(2000),
      // Ahorros antiguos (para el total de cada meta).
      supabase.from("personal_moves").select("*").eq("user_id", userId).in("kind", ["ahorro", "retiro"]).lt("at", since.toISOString()).limit(2000),
    ]);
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
    });
    const next: PersonalData = {
      budget: row
        ? {
            income: numOrNull(row.income),
            house: numOrNull(row.house),
            freeAmount: numOrNull(row.free_amount),
            buckets: Array.isArray(row.buckets) && row.buckets.length ? (row.buckets as Bucket[]) : DEFAULT_BUCKETS,
          }
        : null,
      fixed: ((f.data ?? []) as Record<string, unknown>[]).map((x) => ({ id: String(x.id), name: String(x.name), amount: num(x.amount) })),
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
        supabase.from("personal_budget").upsert({ user_id: userId, income: b.income, house: b.house, free_amount: b.freeAmount, buckets: b.buckets, updated_at: new Date().toISOString() }),
      );
    },
    addFixed: async (name: string, amount: number) => {
      const id = tmp();
      patch((d) => ({ ...d, fixed: [...d.fixed, { id, name, amount }] }));
      const ok = await run(() => supabase.from("personal_fixed").insert({ name: name.slice(0, 60), amount }));
      if (ok) await load();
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
