// Finanzas compartidas de la casa: presupuesto, aportes de cada integrante, cuentas del mes y pagos.
// Las ven el administrador del hogar y los integrantes a quienes él dé acceso (lo exige la base de datos).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type HouseBill = {
  id: string;
  name: string;
  emoji: string;
  amount: number;
  kind: "fijo" | "variable";
  linkPurchases: boolean;
  dueDay: number | null;
  account: string | null;
  detail: string | null;
  sort: number;
};
export type HousePayment = { id: string; billId: string | null; month: string; amount: number; note: string | null; paidBy: string | null; paidAt: number };
export type HouseMember = { userId: string; name: string; contribution: number | null; payDay: number | null; canView: boolean; isOwner: boolean; hasRow: boolean };
export type HouseAccess = { member: boolean; owner: boolean; canView: boolean };
export type HouseData = { access: HouseAccess | null; budget: number | null; members: HouseMember[]; bills: HouseBill[]; payments: HousePayment[]; /** Monto de una cuenta solo para un mes: clave `${billId}|${YYYY-MM}`. */ monthAmounts: Record<string, number> };

const EMPTY: HouseData = { access: null, budget: null, members: [], bills: [], payments: [], monthAmounts: {} };
export const monthOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const niceName = (s: string) => {
  const base = s.includes("@") ? s.split("@")[0].replace(/[._-]+/g, " ").replace(/\d+/g, "").trim() : s;
  const first = base.split(" ")[0] || "Integrante";
  return first.charAt(0).toUpperCase() + first.slice(1);
};

export function useHouseFinance(householdId: string, ownerId: string | null) {
  const [data, setData] = useState<HouseData>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const acc = await supabase.rpc("my_house_finance_access", { target: householdId });
    const a = acc.data as { member: boolean; owner: boolean; can_view: boolean } | null;
    const access: HouseAccess | null = a ? { member: a.member, owner: a.owner, canView: a.can_view } : null;
    if (!access?.canView) {
      setData({ ...EMPTY, access });
      setLoaded(true);
      return;
    }
    const since = monthOf(Date.now() - 400 * 864e5);
    const [hf, hfm, hm, bills, pays, bm] = await Promise.all([
      supabase.from("house_finance").select("budget").eq("household_id", householdId).maybeSingle(),
      supabase.from("house_finance_members").select("user_id,name,contribution,pay_day,can_view").eq("household_id", householdId),
      supabase.from("household_members").select("user_id,display_name").eq("household_id", householdId),
      supabase.from("house_bills").select("id,name,emoji,amount,kind,link_purchases,due_day,account,detail,sort").eq("household_id", householdId).order("sort").order("created_at"),
      supabase.from("house_bill_payments").select("id,bill_id,month,amount,note,paid_by,paid_at").eq("household_id", householdId).gte("month", since).order("paid_at", { ascending: false }),
      supabase.from("house_bill_months").select("bill_id,month,amount").eq("household_id", householdId).gte("month", since),
    ]);
    const err = hf.error || hfm.error || hm.error || bills.error || pays.error || bm.error;
    const monthAmounts: Record<string, number> = {};
    for (const r of bm.data ?? []) monthAmounts[`${r.bill_id}|${r.month}`] = Number(r.amount);
    if (err) setError("No se pudieron cargar las cuentas de la casa.");
    const rows = new Map((hfm.data ?? []).map((r) => [r.user_id as string, r]));
    const seen = new Set<string>();
    const members: HouseMember[] = [];
    for (const m of hm.data ?? []) {
      const id = m.user_id as string;
      if (seen.has(id)) continue;
      seen.add(id);
      const r = rows.get(id);
      members.push({
        userId: id,
        name: (r?.name as string) || niceName((m.display_name as string) || ""),
        contribution: r?.contribution != null ? Number(r.contribution) : null,
        payDay: (r?.pay_day as number | null) ?? null,
        canView: id === ownerId ? true : ((r?.can_view as boolean | undefined) ?? true),
        isOwner: id === ownerId,
        hasRow: !!r,
      });
    }
    members.sort((x, y) => Number(y.isOwner) - Number(x.isOwner) || x.name.localeCompare(y.name));
    const billIds = new Set<string>();
    setData({
      access,
      budget: hf.data?.budget != null ? Number(hf.data.budget) : null,
      members,
      bills: (bills.data ?? [])
        .filter((b) => !billIds.has(b.id) && billIds.add(b.id))
        .map((b) => ({ id: b.id, name: b.name, emoji: b.emoji, amount: Number(b.amount), kind: b.kind, linkPurchases: b.link_purchases, dueDay: b.due_day, account: b.account, detail: b.detail ?? null, sort: b.sort })),
      monthAmounts,
      payments: dedupe(pays.data ?? []).map((p) => ({ id: p.id, billId: p.bill_id, month: p.month, amount: Number(p.amount), note: p.note, paidBy: p.paid_by, paidAt: Date.parse(p.paid_at) })),
    });
    setLoaded(true);
  }, [householdId, ownerId]);

  useEffect(() => {
    setLoaded(false);
    void load();
    const onFocus = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onFocus);
    const ch = supabase
      .channel(`house-finance-${householdId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "house_bill_payments", filter: `household_id=eq.${householdId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "house_bills", filter: `household_id=eq.${householdId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "house_bill_months", filter: `household_id=eq.${householdId}` }, () => void load())
      .subscribe();
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      void supabase.removeChannel(ch);
    };
  }, [householdId, load]);

  const run = useCallback(
    async (p: PromiseLike<{ error: unknown }>, msg = "No se pudo guardar. Revisa tu conexión.") => {
      const { error: e } = await p;
      if (e) {
        setError(msg);
        return false;
      }
      await load();
      return true;
    },
    [load],
  );

  const actions = {
    clearError: () => setError(null),
    setBudget: (budget: number | null) => run(supabase.from("house_finance").upsert({ household_id: householdId, budget, updated_at: new Date().toISOString() })),
    saveMember: (m: { userId: string; name?: string; contribution?: number | null; payDay?: number | null; canView?: boolean }) =>
      run(
        supabase.from("house_finance_members").upsert({
          household_id: householdId,
          user_id: m.userId,
          ...(m.name !== undefined ? { name: m.name.trim().slice(0, 40) || null } : {}),
          ...(m.contribution !== undefined ? { contribution: m.contribution } : {}),
          ...(m.payDay !== undefined ? { pay_day: m.payDay } : {}),
          ...(m.canView !== undefined ? { can_view: m.canView } : {}),
        }),
      ),
    saveBill: (b: Omit<HouseBill, "id" | "sort"> & { id?: string }) => {
      const row = { household_id: householdId, name: b.name.trim().slice(0, 60), emoji: b.emoji || "🧾", amount: b.amount, kind: b.kind, link_purchases: b.linkPurchases, due_day: b.dueDay, account: b.account?.trim() || null, detail: b.detail?.trim() || null };
      return b.id ? run(supabase.from("house_bills").update(row).eq("id", b.id)) : run(supabase.from("house_bills").insert({ ...row, sort: 100 }));
    },
    removeBill: (id: string) => run(supabase.from("house_bills").delete().eq("id", id)),
    addPayment: (p: { billId: string | null; month: string; amount: number; note?: string | null }) =>
      run(supabase.from("house_bill_payments").insert({ household_id: householdId, bill_id: p.billId, month: p.month, amount: p.amount, note: p.note ?? null })),
    /** Cambia el monto de una cuenta solo para ese mes (null = volver al habitual). */
    setMonthAmount: (billId: string, month: string, amount: number | null) =>
      amount == null
        ? run(supabase.from("house_bill_months").delete().eq("bill_id", billId).eq("month", month))
        : run(supabase.from("house_bill_months").upsert({ household_id: householdId, bill_id: billId, month, amount })),
    removePayment: (id: string) => run(supabase.from("house_bill_payments").delete().eq("id", id)),
    reload: load,
  };
  return { data, loaded, error, actions };
}

function dedupe<T extends { id: string }>(rows: T[]): T[] {
  const s = new Set<string>();
  return rows.filter((r) => !s.has(r.id) && s.add(r.id));
}

export type HouseActions = ReturnType<typeof useHouseFinance>["actions"];

/** Resumen de un mes: cuánto se planificó, cuánto se pagó y gastó en cada cuenta, y los aportes. */
export function houseMonth(d: HouseData, month: string, purchasesTotal: number) {
  const pays = d.payments.filter((p) => p.month === month);
  const bills = d.bills.map((base) => {
    const custom = d.monthAmounts[`${base.id}|${month}`];
    const b = { ...base, usual: base.amount, custom: custom != null, amount: custom ?? base.amount };
    const mine = pays.filter((p) => p.billId === b.id);
    const manual = mine.reduce((a, p) => a + p.amount, 0);
    const auto = b.linkPurchases ? purchasesTotal : 0;
    const spent = manual + auto;
    return { ...b, payments: mine, manual, auto, spent, paid: b.kind === "fijo" ? manual >= b.amount * 0.999 && manual > 0 : spent >= b.amount, over: Math.max(0, spent - b.amount) };
  });
  const planned = bills.reduce((a, b) => a + b.amount, 0);
  const spent = bills.reduce((a, b) => a + b.spent, 0);
  const contributions = d.members.reduce((a, m) => a + (m.contribution ?? 0), 0);
  const aportes = d.members.map((m) => ({ ...m, received: pays.filter((p) => p.billId === null && p.note === `aporte:${m.userId}`) }));
  const budget = d.budget ?? (contributions || planned);
  return { bills, planned, spent, contributions, aportes, budget, cushion: budget - planned, left: budget - spent, fixedPending: bills.filter((b) => b.kind === "fijo" && !b.paid) };
}
