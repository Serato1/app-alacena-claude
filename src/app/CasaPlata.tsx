// "Plata → De la casa → Cuentas": presupuesto compartido, aportes de cada uno, cuentas del mes y quién puede verlas.
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { C, money, type Purchase } from "../lib/alacena";
import { houseMonth, monthOf, useHouseFinance, type HouseActions, type HouseBill, type HouseData, type HouseMember, type HousePayment } from "../lib/house";
import { vibrate } from "../lib/sound";
import { AmountInput, Chip, MonthAmount, Sheet, parseAmount } from "./MiPlata";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const card: CSSProperties = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, marginBottom: 12 };
const label: CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted };
const row: CSSProperties = { display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: `1px solid ${C.border}` };
const muted: CSSProperties = { fontSize: 12.5, color: C.textMuted, lineHeight: 1.45 };
const EMOJIS = ["🏠", "🏢", "💡", "💧", "🔥", "📶", "📱", "🛒", "🥖", "🥩", "🐱", "🐶", "🚌", "🚗", "⛽", "💊", "🧹", "📺", "🎓", "👶", "💳", "🧾"];

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="ala-card" style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
        <div style={label}>{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

const payDayText = (d: number | null) => (d == null ? "" : d === 0 ? "el último día del mes" : `el día ${d}`);

export function CasaPlata({ householdId, ownerId, userId, purchases }: { householdId: string; ownerId: string | null; userId: string; purchases: Purchase[] }) {
  const { data, loaded, error, actions } = useHouseFinance(householdId, ownerId);
  const [offset, setOffset] = useState(0);
  const [sheet, setSheet] = useState<null | { bill?: HouseBill | null; kind?: "fijo" | "variable"; pay?: HouseBill; detail?: HouseBill } | "settings" | "access" | "quick">(null);
  const now = new Date();
  const monthDate = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const month = monthOf(monthDate.getTime());
  const isCurrent = offset === 0;
  const purchasesTotal = useMemo(() => purchases.filter((p) => monthOf(p.boughtAt) === month).reduce((a, p) => a + (p.total || 0), 0), [purchases, month]);
  const s = useMemo(() => houseMonth(data, month, purchasesTotal), [data, month, purchasesTotal]);
  const owner = !!data.access?.owner;
  const today = now.getDate();
  const fixed = s.bills.filter((b) => b.kind === "fijo");
  const variable = s.bills.filter((b) => b.kind === "variable");
  const dueInfo = (b: (typeof fixed)[number]) => {
    if (!isCurrent || !b.dueDay) return null;
    const diff = b.dueDay - today;
    return diff < 0 ? { text: `Venció el ${b.dueDay}`, tone: "red" as const } : diff === 0 ? { text: "Vence hoy", tone: "red" as const } : diff <= 3 ? { text: `Vence en ${diff} ${diff === 1 ? "día" : "días"} (el ${b.dueDay})`, tone: "gold" as const } : { text: `Vence el ${b.dueDay}`, tone: "muted" as const };
  };
  const fixedPending = fixed.filter((b) => !b.paid).sort((x, y) => (x.dueDay ?? 99) - (y.dueDay ?? 99));
  const fixedPaid = fixed.filter((b) => b.paid);
  const overdue = fixedPending.filter((b) => dueInfo(b)?.tone === "red");
  const fixedPlanned = fixed.reduce((a, b) => a + b.amount, 0);
  const fixedPaidTotal = fixed.reduce((a, b) => a + Math.min(b.manual, b.amount), 0);
  const fixedDueTotal = fixed.reduce((a, b) => a + Math.max(0, b.amount - b.manual), 0);
  const togglePaid = (b: (typeof fixed)[number]) => {
    vibrate(10);
    if (b.paid) {
      if (window.confirm(`¿Desmarcar ${b.name} como pagada?`)) b.payments.forEach((x) => void actions.removePayment(x.id));
    } else void actions.addPayment({ billId: b.id, month, amount: Math.max(1, b.amount - b.manual) });
  };

  if (!loaded) return <div style={{ padding: 30, textAlign: "center", color: C.textMuted }}>Cargando…</div>;
  if (!data.access?.canView)
    return (
      <div className="ala-card" style={{ ...card, textAlign: "center", padding: 24 }}>
        <div style={{ fontSize: 34 }}>🔒</div>
        <div style={{ fontWeight: 800, fontSize: 16, margin: "6px 0 4px" }}>No tienes acceso a las cuentas de la casa</div>
        <div style={muted}>Quien administra el hogar decide quién las ve. Pídele que te dé acceso en Plata → De la casa → “Quién puede ver”.</div>
      </div>
    );

  const empty = data.bills.length === 0 && data.budget == null;
  const pct = s.budget > 0 ? Math.min(100, (s.spent / s.budget) * 100) : 0;
  const nameOf = (id: string | null) => data.members.find((m) => m.userId === id)?.name ?? "Alguien";

  return (
    <div>
      {error && (
        <div onClick={actions.clearError} style={{ fontSize: 13, background: C.redSoft, color: C.text, borderRadius: 12, padding: "8px 12px", marginBottom: 10 }}>
          {error}
        </div>
      )}

      {empty ? (
        <div className="ala-card" style={card}>
          <div style={{ fontWeight: 800, fontSize: 17 }}>🏠 Armen el presupuesto de la casa</div>
          <div style={{ ...muted, margin: "6px 0 12px" }}>
            Anoten cuánto pone cada uno al mes y las cuentas de la casa (arriendo, luz, agua, súper…). Después marcan lo que van pagando y Kasa les dice cuánto queda.
          </div>
          {owner ? (
            <>
              <button className="ala-btn-primary ala-press" onClick={() => setSheet("settings")} style={{ width: "100%", padding: 12, marginBottom: 8 }}>
                1. Presupuesto y aportes
              </button>
              <button className="ala-btn-secondary" onClick={() => setSheet({ bill: null })} style={{ width: "100%", padding: 12 }}>
                2. Agregar una cuenta
              </button>
            </>
          ) : (
            <button className="ala-btn-primary ala-press" onClick={() => setSheet({ bill: null })} style={{ width: "100%", padding: 12 }}>
              Agregar una cuenta
            </button>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <button className="ala-icon-btn" disabled={offset >= 11} onClick={() => setOffset(offset + 1)} aria-label="Mes anterior">
              ‹
            </button>
            <div style={{ fontWeight: 800, fontSize: 17, textTransform: "capitalize" }}>
              {MONTHS[monthDate.getMonth()]} {monthDate.getFullYear()}
            </div>
            <button className="ala-icon-btn" disabled={offset === 0} onClick={() => setOffset(offset - 1)} aria-label="Mes siguiente">
              ›
            </button>
          </div>

          {isCurrent && data.bills.length > 0 && (
            <button className="ala-btn-primary ala-press" onClick={() => setSheet("quick")} style={{ width: "100%", padding: 13, marginBottom: 12, fontSize: 15 }}>
              ➕ Anotar gasto de la casa
            </button>
          )}
          {/* ---------- Resumen ---------- */}
          <div className="ala-card" style={card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <div style={label}>{isCurrent ? "Queda del presupuesto" : "Sobró"}</div>
              {owner && (
                <button className="ala-link" onClick={() => setSheet("settings")} style={{ fontSize: 12.5 }}>
                  Ajustar
                </button>
              )}
            </div>
            <div style={{ fontSize: 34, fontWeight: 900, letterSpacing: -0.8, marginTop: 2, color: s.left < 0 ? C.red : C.text }}>{s.left < 0 ? `−${money(-s.left)}` : money(s.left)}</div>
            <div style={{ fontSize: 13, color: C.textMuted }}>
              Gastado {money(s.spent)} de {money(s.budget)}
            </div>
            <div style={{ height: 12, background: C.segBg, borderRadius: 4, marginTop: 10, overflow: "hidden" }} role="img" aria-label={`Gastado ${Math.round(pct)}% del presupuesto`}>
              <div className="ala-bar" style={{ width: `${Math.max(pct, s.spent > 0 ? 2 : 0)}%`, height: "100%", background: s.left < 0 ? C.red : C.green, borderRadius: "0 4px 4px 0" }} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
              <Mini title="Cuentas planificadas" value={money(s.planned)} />
              <Mini title={s.cushion >= 0 ? "Colchón (sobra)" : "Faltan"} value={money(Math.abs(s.cushion))} warn={s.cushion < 0} />
            </div>
            {isCurrent && s.fixedPending.length > 0 && (
              <div style={{ fontSize: 13, marginTop: 10, padding: "8px 10px", borderRadius: 12, background: C.goldSoft, lineHeight: 1.4 }}>
                {overdue.length > 0 ? `⚠️ Atrasada${overdue.length > 1 ? "s" : ""}: ${overdue.map((b) => b.name).join(", ")}. ` : ""}Falta pagar {s.fixedPending.length} {s.fixedPending.length === 1 ? "cuenta fija" : "cuentas fijas"}: {money(fixedDueTotal)}.
              </div>
            )}
            {data.budget != null && s.contributions > 0 && Math.abs(s.contributions - data.budget) >= 1 && (
              <div style={{ fontSize: 12.5, marginTop: 8, color: C.textMuted }}>
                Ojo: los aportes suman {money(s.contributions)} y el presupuesto es {money(data.budget)}.
              </div>
            )}
          </div>

          {/* ---------- Gastos fijos ---------- */}
          <Section
            title="📌 Gastos fijos del mes"
            right={
              <button className="ala-link" onClick={() => setSheet({ bill: null })} style={{ fontSize: 12.5 }}>
                + Agregar
              </button>
            }
          >
            {fixed.length === 0 ? (
              <div style={muted}>Arriendo, gastos comunes, luz, agua, internet… Agrega cada uno con su monto y el día que vence.</div>
            ) : (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                  <Mini title={`✓ Pagado (${fixedPaid.length}/${fixed.length})`} value={money(fixedPaidTotal)} />
                  <Mini title="⏳ Falta pagar" value={money(fixedDueTotal)} warn={overdue.length > 0} />
                </div>
                <div style={{ height: 8, background: C.segBg, borderRadius: 4, overflow: "hidden", marginBottom: 6 }}>
                  <div className="ala-bar" style={{ width: `${fixedPlanned ? Math.min(100, (fixedPaidTotal / fixedPlanned) * 100) : 0}%`, height: "100%", background: C.green, borderRadius: "0 4px 4px 0" }} />
                </div>
                {fixedPending.length > 0 && (
                  <>
                    <div style={{ ...label, fontSize: 11, margin: "12px 0 2px" }}>Falta pagar</div>
                    {fixedPending.map((b) => (
                      <FixedRow key={b.id} b={b} due={dueInfo(b)} nameOf={nameOf} onToggle={() => togglePaid(b)} onOpen={() => setSheet({ detail: b })} disabled={!isCurrent} />
                    ))}
                  </>
                )}
                {fixedPaid.length > 0 && (
                  <>
                    <div style={{ ...label, fontSize: 11, margin: "12px 0 2px" }}>Pagadas</div>
                    {fixedPaid.map((b) => (
                      <FixedRow key={b.id} b={b} due={null} nameOf={nameOf} onToggle={() => togglePaid(b)} onOpen={() => setSheet({ detail: b })} />
                    ))}
                  </>
                )}
                <div style={{ ...muted, marginTop: 8 }}>Toca el círculo cuando la paguen. Toca el nombre para cambiar el monto de este mes (si llegó más o menos), ver el detalle o editarla.</div>
              </>
            )}
          </Section>

          {/* ---------- Gastos variables ---------- */}
          <Section
            title="📊 Gastos variables"
            right={
              <button className="ala-link" onClick={() => setSheet({ bill: null, kind: "variable" })} style={{ fontSize: 12.5 }}>
                + Agregar
              </button>
            }
          >
            {variable.length === 0 && <div style={muted}>Súper, feria, pasajes, mascotas: lo que se va gastando de a poco durante el mes, con un tope.</div>}
            {variable.map((b) => {
              const p = b.amount > 0 ? Math.min(100, (b.spent / b.amount) * 100) : 0;
              return (
                <div key={b.id} style={{ ...row, alignItems: "flex-start" }}>
                  <span style={{ fontSize: 20, width: 28, textAlign: "center", flexShrink: 0 }}>{b.emoji}</span>
                  <button onClick={() => setSheet({ pay: b })} style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", padding: 0, textAlign: "left", color: C.text, cursor: "pointer" }}>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>{b.name}</div>
                    <div style={{ fontSize: 12, color: C.textMuted }}>
                      {[`Gastado ${money(b.spent)} de ${money(b.amount)}`, b.account].filter(Boolean).join(" · ")}
                    </div>
                    <div style={{ height: 7, background: C.segBg, borderRadius: 4, marginTop: 5, overflow: "hidden" }}>
                      <div className="ala-bar" style={{ width: `${Math.max(p, b.spent > 0 ? 2 : 0)}%`, height: "100%", background: b.over > 0 ? C.red : p >= 80 ? C.gold : C.clay, borderRadius: "0 4px 4px 0" }} />
                    </div>
                    {b.over > 0 && <div style={{ fontSize: 11.5, color: C.red, fontWeight: 700, marginTop: 3 }}>Se pasó por {money(b.over)}</div>}
                  </button>
                  <div style={{ display: "grid", justifyItems: "end", gap: 4 }}>
                    <span style={{ fontWeight: 800, whiteSpace: "nowrap", color: b.over > 0 ? C.red : C.text }}>{b.over > 0 ? `−${money(b.over)}` : money(b.amount - b.spent)}</span>
                    <span style={{ fontSize: 11, color: C.textMuted, marginTop: -4 }}>{b.over > 0 ? "pasado" : "queda"}</span>
                    {b.custom && <span style={{ fontSize: 11, color: C.gold, fontWeight: 700, whiteSpace: "nowrap" }}>habitual {money(b.usual)}</span>}
                    {isCurrent && (
                      <button className="ala-chip" onClick={() => setSheet({ pay: b })} style={{ padding: "3px 9px", fontSize: 12 }}>
                        + Anotar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {variable.length > 0 && <div style={{ ...muted, marginTop: 8 }}>Anota lo que van gastando con “+ Anotar”. Toca una para ver lo anotado, cambiar el tope solo de este mes o editarla.</div>}
          </Section>

          {/* ---------- Aportes ---------- */}
          <Section
            title="Aportes"
            right={
              owner ? (
                <button className="ala-link" onClick={() => setSheet("settings")} style={{ fontSize: 12.5 }}>
                  Cambiar
                </button>
              ) : undefined
            }
          >
            {s.aportes.filter((m) => m.contribution).length === 0 && <div style={muted}>{owner ? "Anota cuánto pone cada uno al mes." : "El administrador aún no anota los aportes."}</div>}
            {s.aportes
              .filter((m) => m.contribution)
              .map((m) => {
                const got = m.received.reduce((a, p) => a + p.amount, 0);
                const done = got >= (m.contribution ?? 0) * 0.999;
                return (
                  <div key={m.userId} style={row}>
                    <button
                      aria-label={done ? `Desmarcar aporte de ${m.name}` : `Marcar que ${m.name} aportó`}
                      disabled={!isCurrent && !done}
                      onClick={() => {
                        vibrate(10);
                        if (done) {
                          if (window.confirm(`¿Desmarcar el aporte de ${m.name}?`)) m.received.forEach((p) => void actions.removePayment(p.id));
                        } else void actions.addPayment({ billId: null, month, amount: Math.max(1, (m.contribution ?? 0) - got), note: `aporte:${m.userId}` });
                      }}
                      style={{ width: 28, height: 28, borderRadius: 99, border: `2px solid ${done ? C.green : C.border}`, background: done ? C.green : "transparent", color: "#fff", fontWeight: 900, cursor: "pointer", flexShrink: 0 }}
                    >
                      {done ? "✓" : ""}
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                        {m.name}
                        {m.userId === userId ? " (tú)" : ""}
                      </div>
                      <div style={{ fontSize: 12, color: C.textMuted }}>
                        {done ? "✓ Ya aportó este mes" : `Aporta ${payDayText(m.payDay) || "cada mes"}`} · {s.contributions > 0 ? Math.round(((m.contribution ?? 0) / s.contributions) * 100) : 0}% del total
                      </div>
                    </div>
                    <span style={{ fontWeight: 800 }}>{money(m.contribution ?? 0)}</span>
                  </div>
                );
              })}
          </Section>
        </>
      )}

      {/* ---------- Quién puede ver ---------- */}
      {owner && (
        <Section
          title="🔒 Quién puede ver"
          right={
            <button className="ala-link" onClick={() => setSheet("access")} style={{ fontSize: 12.5 }}>
              Cambiar
            </button>
          }
        >
          <div style={muted}>
            {data.members.filter((m) => m.canView).map((m) => m.name).join(", ")}
            {data.members.some((m) => !m.canView) ? ` · Sin acceso: ${data.members.filter((m) => !m.canView).map((m) => m.name).join(", ")}` : ""}
          </div>
        </Section>
      )}
      {!owner && <div style={{ ...muted, textAlign: "center", padding: "0 12px 12px" }}>El presupuesto y los aportes los cambia quien administra el hogar. Las cuentas y pagos los puede anotar cualquiera con acceso.</div>}

      {sheet === "quick" && <QuickSheet bills={data.bills} month={month} actions={actions} onClose={() => setSheet(null)} />}
      {sheet === "settings" && <SettingsSheet data={data} actions={actions} onClose={() => setSheet(null)} />}
      {sheet === "access" && <AccessSheet data={data} actions={actions} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === "object" && "bill" in sheet && <BillSheet bill={sheet.bill ?? null} defaultKind={sheet.kind} actions={actions} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === "object" && sheet.detail && (() => {
        const b = s.bills.find((x) => x.id === sheet.detail!.id);
        return b ? <FixedDetail b={b} due={dueInfo(b)} month={month} isCurrent={isCurrent} nameOf={nameOf} actions={actions} onEdit={() => setSheet({ bill: b })} onClose={() => setSheet(null)} /> : null;
      })()}
      {sheet && typeof sheet === "object" && sheet.pay && <PaySheet onEdit={() => setSheet({ bill: sheet.pay })} bill={s.bills.find((b) => b.id === sheet.pay!.id) ?? { ...sheet.pay, usual: sheet.pay.amount, custom: false, payments: [], manual: 0, auto: 0, spent: 0, paid: false, over: 0 }} entries={s.bills.find((b) => b.id === sheet.pay!.id)?.payments ?? []} nameOf={nameOf} month={month} actions={actions} onClose={() => setSheet(null)} />}
    </div>
  );
}

type BillMonth = ReturnType<typeof houseMonth>["bills"][number];
type Due = { text: string; tone: "red" | "gold" | "muted" } | null;
const toneColor = (t: "red" | "gold" | "muted") => (t === "red" ? C.red : t === "gold" ? C.gold : C.textMuted);

function FixedRow({ b, due, nameOf, onToggle, onOpen, disabled }: { b: BillMonth; due: Due; nameOf: (id: string | null) => string; onToggle: () => void; onOpen: () => void; disabled?: boolean }) {
  const partial = !b.paid && b.manual > 0;
  const last = b.payments[0];
  return (
    <div style={row}>
      <button
        aria-label={b.paid ? `Marcar ${b.name} como no pagada` : `Marcar ${b.name} como pagada`}
        disabled={disabled && !b.paid}
        onClick={onToggle}
        style={{ width: 28, height: 28, borderRadius: 99, border: `2px solid ${b.paid ? C.green : due?.tone === "red" ? C.red : C.border}`, background: b.paid ? C.green : "transparent", color: "#fff", fontWeight: 900, cursor: "pointer", flexShrink: 0 }}
      >
        {b.paid ? "✓" : ""}
      </button>
      <button onClick={onOpen} style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", padding: 0, textAlign: "left", color: C.text, cursor: "pointer" }}>
        <div style={{ fontWeight: 700, fontSize: 14.5, color: b.paid ? C.textMuted : C.text }}>
          {b.emoji} {b.name}
        </div>
        <div style={{ fontSize: 12, color: b.paid ? C.textMuted : due ? toneColor(due.tone) : C.textMuted, fontWeight: due && due.tone !== "muted" && !b.paid ? 700 : 400 }}>
          {b.paid && last
            ? `✓ Pagó ${nameOf(last.paidBy)} el ${new Date(last.paidAt).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}`
            : [partial ? `Pagado ${money(b.manual)}, faltan ${money(b.amount - b.manual)}` : null, due?.text ?? "Sin fecha de vencimiento", b.account].filter(Boolean).join(" · ")}
        </div>
        {b.detail && <div style={{ fontSize: 11.5, color: C.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.detail}</div>}
      </button>
      <span style={{ display: "grid", justifyItems: "end" }}>
        <span style={{ fontWeight: 800, whiteSpace: "nowrap", color: b.paid ? C.textMuted : C.text }}>{money(b.amount)}</span>
        {b.custom && <span style={{ fontSize: 11, color: C.gold, fontWeight: 700, whiteSpace: "nowrap" }}>habitual {money(b.usual)}</span>}
      </span>
    </div>
  );
}

function FixedDetail({ b, due, month, isCurrent, nameOf, actions, onEdit, onClose }: { b: BillMonth; due: Due; month: string; isCurrent: boolean; nameOf: (id: string | null) => string; actions: HouseActions; onEdit: () => void; onClose: () => void }) {
  const [other, setOther] = useState("");
  const left = Math.max(0, b.amount - b.manual);
  return (
    <Sheet title={`${b.emoji} ${b.name}`} onClose={onClose}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
        <Mini title={b.paid ? "Estado" : "Falta pagar"} value={b.paid ? "✓ Pagada" : money(left)} warn={!b.paid && due?.tone === "red"} />
        <Mini title="Pagado" value={money(b.manual)} />
      </div>
      <MonthAmount monthName={MONTHS[Number(month.slice(5)) - 1]} amount={b.amount} usual={b.usual} custom={b.custom} onSave={(n) => void actions.setMonthAmount(b.id, month, n)} />
      <div style={{ ...muted, marginBottom: 10 }}>
        {[b.dueDay ? `Vence el día ${b.dueDay} de cada mes` : "Sin fecha de vencimiento", b.account ? `Se paga con ${b.account}` : null].filter(Boolean).join(" · ")}
        {!b.paid && due && due.tone !== "muted" ? <b style={{ color: toneColor(due.tone) }}> · {due.text}</b> : null}
      </div>
      {b.detail && <div style={{ fontSize: 13.5, background: C.segBg, borderRadius: 10, padding: "8px 10px", marginBottom: 12, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{b.detail}</div>}
      {!b.paid && isCurrent && (
        <>
          <button className="ala-btn-primary ala-press" onClick={() => { vibrate(10); void actions.addPayment({ billId: b.id, month, amount: Math.max(1, left) }); onClose(); }} style={{ width: "100%", padding: 12, marginBottom: 8 }}>
            ✓ Marcar pagada ({money(left)})
          </button>
          <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
            <div style={{ flex: 1 }}>
              <AmountInput value={other} onChange={setOther} placeholder="Pagué otro monto…" />
            </div>
            <button className="ala-btn-secondary" disabled={!(parseAmount(other) > 0)} onClick={() => { void actions.addPayment({ billId: b.id, month, amount: parseAmount(other), note: "Pago parcial o distinto" }); onClose(); }} style={{ padding: "0 14px" }}>
              Anotar
            </button>
          </div>
        </>
      )}
      {b.payments.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ ...label, marginBottom: 4 }}>Pagos de este mes</div>
          {b.payments.map((p) => (
            <div key={p.id} style={{ ...row, padding: "6px 0", fontSize: 13.5 }}>
              <span style={{ flex: 1 }}>
                {nameOf(p.paidBy)}
                <span style={{ display: "block", fontSize: 11.5, color: C.textMuted }}>{new Date(p.paidAt).toLocaleDateString("es-CL", { day: "numeric", month: "long" })}{p.note ? ` · ${p.note}` : ""}</span>
              </span>
              <b>{money(p.amount)}</b>
              <button aria-label="Borrar pago" onClick={() => window.confirm("¿Borrar este pago?") && void actions.removePayment(p.id)} style={{ border: "none", background: "transparent", color: C.textMuted, cursor: "pointer" }}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <button className="ala-link" onClick={onEdit} style={{ fontSize: 13.5 }}>
        ✏️ Editar cuenta (nombre, monto, vencimiento, detalle)
      </button>
    </Sheet>
  );
}

function Mini({ title, value, warn }: { title: string; value: string; warn?: boolean }) {
  return (
    <div style={{ background: warn ? C.redSoft : C.segBg, borderRadius: 12, padding: "8px 10px" }}>
      <div style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>{title}</div>
      <div style={{ fontWeight: 900, fontSize: 16 }}>{value}</div>
    </div>
  );
}

function SettingsSheet({ data, actions, onClose }: { data: HouseData; actions: HouseActions; onClose: () => void }) {
  const [budget, setBudget] = useState(data.budget != null ? String(data.budget) : "");
  const [ms, setMs] = useState(data.members.map((m) => ({ userId: m.userId, name: m.name, contribution: m.contribution != null ? String(m.contribution) : "", payDay: m.payDay })));
  const [busy, setBusy] = useState(false);
  const total = ms.reduce((a, m) => a + parseAmount(m.contribution), 0);
  return (
    <Sheet title="Presupuesto y aportes" onClose={onClose}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Presupuesto de la casa al mes</div>
      <AmountInput value={budget} onChange={setBudget} placeholder={total ? money(total) : "Ej: 900.000"} big />
      <div style={{ ...muted, margin: "6px 0 14px" }}>Si lo dejas vacío, se usa la suma de los aportes.</div>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Cuánto pone cada uno</div>
      {ms.map((m, i) => (
        <div key={m.userId} style={{ borderTop: `1px solid ${C.border}`, padding: "10px 0" }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="ala-input" aria-label="Nombre" value={m.name} maxLength={40} onChange={(e) => setMs(ms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} style={{ flex: 1, width: 0 }} />
            <div style={{ flex: 1 }}>
              <AmountInput value={m.contribution} onChange={(v) => setMs(ms.map((x, j) => (j === i ? { ...x, contribution: v } : x)))} placeholder="$ aporte" />
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, fontSize: 12.5, color: C.textMuted, flexWrap: "wrap" }}>
            Lo pone:
            <Chip on={m.payDay === 0} onClick={() => setMs(ms.map((x, j) => (j === i ? { ...x, payDay: 0 } : x)))}>
              Último día
            </Chip>
            <Chip on={m.payDay === 1} onClick={() => setMs(ms.map((x, j) => (j === i ? { ...x, payDay: 1 } : x)))}>
              Día 1
            </Chip>
            <Chip on={m.payDay === 5} onClick={() => setMs(ms.map((x, j) => (j === i ? { ...x, payDay: 5 } : x)))}>
              Día 5
            </Chip>
          </div>
        </div>
      ))}
      <div style={{ fontSize: 13, margin: "8px 0 14px" }}>
        Suman <b>{money(total)}</b>
        {budget && parseAmount(budget) !== total ? ` · el presupuesto es ${money(parseAmount(budget))}` : ""}
      </div>
      <button
        className="ala-btn-primary ala-press"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await actions.setBudget(budget.trim() ? parseAmount(budget) : null);
          for (const m of ms) await actions.saveMember({ userId: m.userId, name: m.name, contribution: m.contribution.trim() ? parseAmount(m.contribution) : null, payDay: m.payDay });
          setBusy(false);
          onClose();
        }}
        style={{ width: "100%", padding: 13 }}
      >
        Guardar
      </button>
    </Sheet>
  );
}

function AccessSheet({ data, actions, onClose }: { data: HouseData; actions: HouseActions; onClose: () => void }) {
  return (
    <Sheet title="🔒 Quién puede ver las cuentas" onClose={onClose}>
      <div style={{ ...muted, marginBottom: 10 }}>Quienes tengan acceso ven el presupuesto, las cuentas, los pagos y los aportes, y pueden anotar pagos. Lo personal de cada uno (“Mía”) nunca se comparte.</div>
      {data.members.map((m: HouseMember) => (
        <label key={m.userId} style={{ ...row, cursor: m.isOwner ? "default" : "pointer" }}>
          <span style={{ flex: 1, fontWeight: 700 }}>
            {m.name}
            <span style={{ display: "block", fontSize: 12, color: C.textMuted, fontWeight: 500 }}>{m.isOwner ? "Administra el hogar · siempre ve" : m.canView ? "Puede ver" : "No puede ver"}</span>
          </span>
          <input
            type="checkbox"
            disabled={m.isOwner}
            checked={m.canView}
            onChange={(e) => void actions.saveMember({ userId: m.userId, canView: e.target.checked })}
            style={{ width: 22, height: 22, accentColor: "var(--c-green)" }}
            aria-label={`${m.name} puede ver las cuentas de la casa`}
          />
        </label>
      ))}
    </Sheet>
  );
}

function BillSheet({ bill, defaultKind, actions, onClose }: { bill: HouseBill | null; defaultKind?: "fijo" | "variable"; actions: HouseActions; onClose: () => void }) {
  const [name, setName] = useState(bill?.name ?? "");
  const [emoji, setEmoji] = useState(bill?.emoji ?? "🧾");
  const [amount, setAmount] = useState(bill ? String(bill.amount) : "");
  const [kind, setKind] = useState<"fijo" | "variable">(bill?.kind ?? defaultKind ?? "fijo");
  const [detail, setDetail] = useState(bill?.detail ?? "");
  const [link, setLink] = useState(bill?.linkPurchases ?? false);
  const [dueDay, setDueDay] = useState(bill?.dueDay ? String(bill.dueDay) : "");
  const [account, setAccount] = useState(bill?.account ?? "");
  const [busy, setBusy] = useState(false);
  const ok = name.trim() && parseAmount(amount) >= 0 && amount.trim();
  return (
    <Sheet title={bill ? "Editar cuenta" : "Nueva cuenta de la casa"} onClose={onClose}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
        {EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => setEmoji(e)} aria-label={e} style={{ fontSize: 20, width: 36, height: 36, borderRadius: 10, border: `2px solid ${emoji === e ? C.green : "transparent"}`, background: C.segBg, cursor: "pointer" }}>
            {e}
          </button>
        ))}
      </div>
      <input className="ala-input" placeholder="Ej: Arriendo, Luz, Supermercado" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} style={{ width: "100%", boxSizing: "border-box", marginBottom: 8 }} />
      <AmountInput value={amount} onChange={setAmount} placeholder="$ habitual al mes" />
      <div style={{ display: "flex", gap: 6, margin: "12px 0 4px" }}>
        <Chip on={kind === "fijo"} onClick={() => setKind("fijo")}>
          📌 Fija (se paga una vez)
        </Chip>
        <Chip on={kind === "variable"} onClick={() => setKind("variable")}>
          📊 Variable (se va gastando)
        </Chip>
      </div>
      <div style={{ ...muted, marginBottom: 10 }}>{kind === "fijo" ? "Arriendo, luz, agua, internet: la marcan como pagada." : "Súper, feria, pasajes, mascotas: anotan lo que van gastando hasta el tope."}</div>
      {kind === "variable" && (
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13.5, marginBottom: 10, cursor: "pointer" }}>
          <input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} style={{ width: 18, height: 18, accentColor: "var(--c-green)" }} />
          <span>Sumar solas las compras que registran en Kasa (lista, modo súper y boletas)</span>
        </label>
      )}
      <textarea
        className="ala-input"
        placeholder="Detalle (opcional): n° de cliente, dónde se paga, qué incluye…"
        value={detail}
        maxLength={300}
        onChange={(e) => setDetail(e.target.value)}
        rows={2}
        style={{ width: "100%", boxSizing: "border-box", marginBottom: 8, resize: "vertical", fontFamily: "inherit" }}
      />
      <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
        {kind === "fijo" && <input className="ala-input" inputMode="numeric" placeholder="Vence el día…" value={dueDay} onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))} style={{ flex: 1, width: 0 }} />}
        <input className="ala-input" placeholder="Se paga con… (ej: Falabella)" value={account} maxLength={60} onChange={(e) => setAccount(e.target.value)} style={{ flex: 1.4, width: 0 }} />
      </div>
      <button
        className="ala-btn-primary ala-press"
        disabled={!ok || busy}
        onClick={async () => {
          setBusy(true);
          const d = Number(dueDay);
          const done = await actions.saveBill({ id: bill?.id, name, emoji, amount: parseAmount(amount), kind, linkPurchases: kind === "variable" && link, dueDay: kind === "fijo" && d >= 1 && d <= 31 ? d : null, account: account || null, detail: detail.trim() || null });
          setBusy(false);
          if (done) onClose();
        }}
        style={{ width: "100%", padding: 13 }}
      >
        Guardar
      </button>
      {bill && (
        <button
          className="ala-btn-secondary"
          onClick={() => {
            if (!window.confirm(`¿Borrar la cuenta ${bill.name}? También se borran sus pagos anotados.`)) return;
            void actions.removeBill(bill.id);
            onClose();
          }}
          style={{ width: "100%", padding: 11, marginTop: 8, color: C.red }}
        >
          Borrar cuenta
        </button>
      )}
    </Sheet>
  );
}

/** Anotar rápido: monto + en qué cuenta de la casa. Lo usual (variables) aparece primero. */
function QuickSheet({ bills, month, actions, onClose }: { bills: HouseBill[]; month: string; actions: HouseActions; onClose: () => void }) {
  const ordered = [...bills.filter((b) => b.kind === "variable"), ...bills.filter((b) => b.kind !== "variable")];
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [billId, setBillId] = useState<string | null>(ordered[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const n = parseAmount(amount);
  return (
    <Sheet title="➕ Gasto de la casa" onClose={onClose}>
      <AmountInput value={amount} onChange={setAmount} autoFocus big />
      <input className="ala-input" placeholder="¿Qué fue? (opcional)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} style={{ width: "100%", boxSizing: "border-box", margin: "8px 0 12px" }} />
      <div style={{ ...muted, marginBottom: 6 }}>¿De qué cuenta sale?</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
        {ordered.map((b) => (
          <Chip key={b.id} on={billId === b.id} onClick={() => setBillId(b.id)}>
            {b.emoji} {b.name}
          </Chip>
        ))}
      </div>
      <button
        className="ala-btn-primary ala-press"
        disabled={!(n > 0) || !billId || busy}
        onClick={async () => {
          setBusy(true);
          vibrate(10);
          const ok = await actions.addPayment({ billId, month, amount: n, note: note.trim() || null });
          setBusy(false);
          if (ok) onClose();
        }}
        style={{ width: "100%", padding: 13 }}
      >
        Anotar {n > 0 ? money(n) : ""}
      </button>
    </Sheet>
  );
}

function PaySheet({ bill, entries, nameOf, month, actions, onClose, onEdit }: { onEdit: () => void; bill: BillMonth; entries: HousePayment[]; nameOf: (id: string | null) => string; month: string; actions: HouseActions; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title={`${bill.emoji} ${bill.name}`} onClose={onClose}>
      {bill.detail && <div style={{ ...muted, background: C.segBg, borderRadius: 10, padding: "8px 10px", marginBottom: 10 }}>{bill.detail}</div>}
      <MonthAmount label="Tope" monthName={MONTHS[Number(month.slice(5)) - 1]} amount={bill.amount} usual={bill.usual} custom={bill.custom} onSave={(n) => void actions.setMonthAmount(bill.id, month, n)} />
      <div style={{ ...muted, marginBottom: 8 }}>¿Cuánto gastaron?</div>
      <AmountInput value={amount} onChange={setAmount} autoFocus big />
      <input className="ala-input" placeholder="Nota (opcional)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} style={{ width: "100%", boxSizing: "border-box", margin: "8px 0 14px" }} />
      <button
        className="ala-btn-primary ala-press"
        disabled={!(parseAmount(amount) > 0) || busy}
        onClick={async () => {
          setBusy(true);
          const ok = await actions.addPayment({ billId: bill.id, month, amount: parseAmount(amount), note: note.trim() || null });
          setBusy(false);
          if (ok) onClose();
        }}
        style={{ width: "100%", padding: 13 }}
      >
        Anotar
      </button>
      {entries.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ ...label, marginBottom: 4 }}>Anotado este mes · {money(entries.reduce((a, e) => a + e.amount, 0))} de {money(bill.amount)}</div>
          {entries.map((e) => (
            <div key={e.id} style={{ ...row, padding: "6px 0", fontSize: 13.5 }}>
              <span style={{ flex: 1 }}>
                {e.note || "Gasto"}
                <span style={{ display: "block", fontSize: 11.5, color: C.textMuted }}>
                  {nameOf(e.paidBy)} · {new Date(e.paidAt).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}
                </span>
              </span>
              <b>{money(e.amount)}</b>
              <button aria-label="Borrar" onClick={() => window.confirm("¿Borrar este gasto anotado?") && void actions.removePayment(e.id)} style={{ border: "none", background: "transparent", color: C.textMuted, cursor: "pointer" }}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <button className="ala-link" onClick={onEdit} style={{ marginTop: 14, fontSize: 13.5 }}>
        ✏️ Editar esta cuenta
      </button>
    </Sheet>
  );
}
