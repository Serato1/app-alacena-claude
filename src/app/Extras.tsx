import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ManualExpenseButton } from "../components/ManualExpense";
import { ReceiptButton } from "../components/ReceiptButton";
import type { PickedImage } from "../lib/image";
import { createPortal } from "react-dom";
import { C, CATEGORY_COLORS, SHOPPING_CATEGORIES, money, type AlacenaData, type Purchase, type ShoppingItem } from "../lib/alacena";
import { analyzeSpending, normName, purchasesInMonth, type Need, type SpendingReport } from "../lib/spending";
import { useBestPrices } from "../lib/prices";
import type { Actions } from "../lib/useAlacena";
import { play, vibrate } from "../lib/sound";

// ============================================================ Modo "En el súper"
// Pantalla simple para usar mientras compras: tocas cada producto al echarlo al carro,
// ves el total que llevas y al final pasas todo a la despensa de una vez.

export function SuperMode({ data, actions, householdId, onClose }: { data: AlacenaData; actions: Actions; householdId: string; onClose: () => void }) {
  const key = `alacena-carro:${householdId}`;
  const [inCart, setInCart] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}");
    } catch {
      return {};
    }
  });
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(inCart));
    } catch {
      /* ignorar */
    }
  }, [inCart, key]);

  const known = new Set(SHOPPING_CATEGORIES);
  const groups = useMemo(
    () =>
      [
        ...SHOPPING_CATEGORIES.filter((c) => c !== "Otros").map((cat) => ({ cat, items: data.shopping.filter((i) => i.cat === cat) })),
        { cat: "Otros", items: data.shopping.filter((i) => i.cat === "Otros" || !known.has(i.cat)) },
      ].filter((g) => g.items.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.shopping],
  );
  const cartItems = data.shopping.filter((i) => inCart[i.id]);
  const cartTotal = cartItems.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
  const listTotal = data.shopping.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);

  function toggle(i: ShoppingItem) {
    play(inCart[i.id] ? "tap" : "pop");
    vibrate(inCart[i.id] ? 6 : 14);
    setInCart((c) => ({ ...c, [i.id]: !c[i.id] }));
  }

  async function finish() {
    if (!cartItems.length) return;
    setFinishing(true);
    for (const i of cartItems) await actions.markBought(i);
    play("feed");
    vibrate(30);
    setInCart({});
    setFinishing(false);
    onClose();
  }

  // Se dibuja directo en <body> para cubrir toda la pantalla (encima de barras y pestañas).
  return createPortal(
    <div className="ala-super" role="dialog" aria-label="Modo súper">
      <div className="ala-super-head">
        <button className="ala-back-btn" onClick={onClose} aria-label="Salir del modo súper">
          ←
        </button>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", letterSpacing: 0.8 }}>Modo súper</div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>
            {cartItems.length} de {data.shopping.length} en el carro
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px 140px" }}>
        {data.shopping.length === 0 && <div style={{ textAlign: "center", color: C.textMuted, padding: 40 }}>La lista está vacía.</div>}
        {groups.map((g) => (
          <div key={g.cat} style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: 1, color: CATEGORY_COLORS[g.cat] ?? C.textMuted, margin: "4px 4px 8px" }}>{g.cat}</div>
            {g.items.map((i) => {
              const on = !!inCart[i.id];
              return (
                <button key={i.id} className={`ala-press ala-super-row${on ? " is-on" : ""}`} onClick={() => toggle(i)} aria-pressed={on}>
                  <span className="ala-super-check">{on ? "✓" : ""}</span>
                  <span style={{ flex: 1, textAlign: "left", minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 17, fontWeight: 800, textDecoration: on ? "line-through" : "none" }}>{i.name}</span>
                    <span style={{ display: "block", fontSize: 13.5, color: C.textMuted }}>
                      {i.qty} {i.unit}
                      {i.price ? ` · ${money(i.price * (i.qty || 1))}` : ""}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="ala-super-foot">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
          <span style={{ fontSize: 13, color: C.textMuted, fontWeight: 600 }}>En el carro</span>
          <span style={{ fontSize: 26, fontWeight: 900 }}>{money(cartTotal)}</span>
        </div>
        <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 10 }}>Lista completa: {money(listTotal)} (solo suma productos con precio)</div>
        <button className="ala-press ala-btn-primary" style={{ width: "100%", opacity: cartItems.length && !finishing ? 1 : 0.5 }} disabled={!cartItems.length || finishing} onClick={() => void finish()}>
          {finishing ? "Guardando…" : `Terminar compra (${cartItems.length}) → pasar a la despensa`}
        </button>
      </div>
    </div>,
    document.body,
  );
}

// ============================================================ Gastos: análisis del mes

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NEED_LABEL: Record<Need, string> = { necesario: "Necesario", prescindible: "Gustos y antojos", otros: "Otros" };
const NEED_COLOR: Record<Need, string> = { necesario: C.green, prescindible: C.clay, otros: C.textMuted };

const card: CSSProperties = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, marginBottom: 12 };
const label: CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted };
const pct = (v: number, t: number) => `${Math.round((v / Math.max(1, t)) * 100)}%`;

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="ala-card" style={card}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <div style={label}>{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

/** Barra horizontal de un solo color con su valor al lado. */
function HBar({ name, value, max, total, color = C.green, note }: { name: string; value: number; max: number; total: number; color?: string; note?: string }) {
  return (
    <div style={{ marginBottom: 10 }} title={`${name}: ${money(value)} (${pct(value, total)})`}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {name}
          {note && <span style={{ color: C.textMuted, fontWeight: 500 }}> · {note}</span>}
        </span>
        <span style={{ whiteSpace: "nowrap" }}>
          {money(value)} <span style={{ color: C.textMuted, fontWeight: 500 }}>· {pct(value, total)}</span>
        </span>
      </div>
      <div style={{ height: 8, marginTop: 4 }}>
        <div className="ala-bar" style={{ width: `${Math.max(2, (value / Math.max(1, max)) * 100)}%`, height: "100%", background: color, borderRadius: "0 4px 4px 0" }} />
      </div>
    </div>
  );
}

function NeedBadge({ need }: { need: Need }) {
  if (need === "otros") return null;
  const soft = need === "necesario" ? C.greenSoft : C.claySoft;
  return (
    <span style={{ fontSize: 10.5, fontWeight: 800, color: C.text, background: soft, borderRadius: 99, padding: "2px 7px", marginLeft: 6, whiteSpace: "nowrap" }}>
      <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: 99, background: NEED_COLOR[need], marginRight: 4, verticalAlign: 1 }} />
      {need === "necesario" ? "necesario" : "gusto"}
    </span>
  );
}

function BudgetEditor({ value, onSave, onCancel }: { value: number | null; onSave: (v: number | null) => void; onCancel: () => void }) {
  const [text, setText] = useState(value ? String(value) : "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(text.replace(/[^\d.,]/g, "").replace(/\./g, "").replace(",", "."));
        onSave(n > 0 ? n : null);
      }}
      style={{ display: "flex", gap: 6, marginTop: 10 }}
    >
      <input className="ala-input" autoFocus inputMode="decimal" placeholder="Presupuesto del mes" value={text} onChange={(e) => setText(e.target.value)} style={{ flex: 1, minWidth: 0 }} aria-label="Presupuesto mensual" />
      <button className="ala-btn-primary" type="submit" style={{ padding: "0 14px" }}>
        Guardar
      </button>
      <button className="ala-btn-secondary" type="button" onClick={value ? () => onSave(null) : onCancel} style={{ padding: "0 12px" }}>
        {value ? "Quitar" : "✕"}
      </button>
    </form>
  );
}

function PriceFix({ p, onSave }: { p: Purchase; onSave: (price: number) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(text.replace(/[^\d.,]/g, "").replace(/\./g, "").replace(",", "."));
        if (n > 0) onSave(n);
      }}
      style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 0", borderTop: `1px solid ${C.border}` }}
    >
      <div style={{ flex: 1, minWidth: 0, fontSize: 13.5 }}>
        <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
        <div style={{ fontSize: 11.5, color: C.textMuted }}>
          {p.qty} {p.unit} · {new Date(p.boughtAt).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}
        </div>
      </div>
      <input className="ala-input" inputMode="decimal" placeholder="Precio c/u" value={text} onChange={(e) => setText(e.target.value)} style={{ width: 100 }} aria-label={`Precio de ${p.name}`} />
      <button className="ala-btn-primary" type="submit" disabled={!text} style={{ padding: "0 12px" }}>
        ✓
      </button>
    </form>
  );
}

/** Tendencia de 6 meses: columnas de un solo tono; el mes elegido va más intenso. */
function Trend({ r, budget }: { r: SpendingReport; budget: number | null }) {
  const dataMax = Math.max(1, ...r.trend.map((t) => t.total), r.projected ?? 0);
  // El presupuesto solo se dibuja si no aplasta las columnas.
  const showBudget = !!budget && budget <= dataMax * 1.6;
  const max = Math.max(dataMax, showBudget ? budget! : 0);
  const H = 96;
  return (
    <div>
      <div style={{ position: "relative", height: H + 40 }}>
        {showBudget && <div style={{ position: "absolute", left: 0, right: 0, bottom: 20 + (budget! / max) * H, borderTop: `1.5px dashed ${C.textMuted}`, opacity: 0.7 }} title={`Presupuesto: ${money(budget!)}`} />}
        <div style={{ position: "absolute", inset: 0, display: "grid", gridTemplateColumns: `repeat(${r.trend.length}, 1fr)`, gap: 2 }}>
          {r.trend.map((t, i) => {
            const last = i === r.trend.length - 1;
            const proj = last && r.projected && r.projected > t.total ? r.projected : 0;
            const name = MONTHS[new Date(t.start).getMonth()];
            const barH = Math.max(t.total ? 3 : 0, (t.total / max) * H);
            const projH = proj ? ((proj - t.total) / max) * H : 0;
            return (
              <div key={t.start} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", minWidth: 0 }} title={`${name}: ${money(t.total)}${proj ? ` · proyección ${money(proj)}` : ""}`}>
                {last && <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 3, whiteSpace: "nowrap" }}>{money(t.total)}</div>}
                <div style={{ width: "62%", maxWidth: 34, display: "flex", flexDirection: "column" }}>
                  {projH > 0 && <div style={{ height: projH, border: `1.5px dashed ${C.green}`, borderBottom: "none", borderRadius: "4px 4px 0 0", opacity: 0.8 }} />}
                  <div className="ala-bar" style={{ height: barH, background: C.green, opacity: last ? 1 : 0.38, borderRadius: projH ? 0 : "4px 4px 0 0" }} />
                </div>
                <div style={{ height: 20, lineHeight: "20px", fontSize: 11, color: last ? C.text : C.textMuted, fontWeight: last ? 800 : 500, textTransform: "capitalize" }}>{name.slice(0, 3)}</div>
              </div>
            );
          })}
        </div>
      </div>
      {(r.projected || showBudget) && (
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11.5, color: C.textMuted, marginTop: 8 }}>
          {r.projected ? (
            <span>
              <span style={{ display: "inline-block", width: 10, height: 8, border: `1.5px dashed ${C.green}`, marginRight: 4 }} />
              Proyección al cierre ({money(r.projected)})
            </span>
          ) : null}
          {showBudget ? (
            <span>
              <span style={{ display: "inline-block", width: 14, borderTop: `1.5px dashed ${C.textMuted}`, marginRight: 4, verticalAlign: 3 }} />
              Presupuesto
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function Gastos({ data, actions, onScanReceipt, onAssistant }: { data: AlacenaData; actions: Actions; onScanReceipt?: (img: PickedImage) => void; onAssistant?: (ask: string) => void }) {
  const [offset, setOffset] = useState(0);
  const [editBudget, setEditBudget] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const budget = data.interests?.budget ?? null;

  const names = useMemo(() => {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth() - offset, 1).getTime();
    return [...new Set(data.purchases.filter((p) => p.boughtAt >= from && p.price > 0).map((p) => p.name.trim()))].slice(0, 60);
  }, [data.purchases, offset]);
  const best = useBestPrices(names);
  const r = useMemo(
    () =>
      analyzeSpending(data.purchases, offset, (n) => {
        const b = best[n.trim().replace(/\s+/g, " ").toLowerCase()] ?? Object.entries(best).find(([k]) => normName(k).endsWith(normName(n)))?.[1];
        return b ? { price: b.price, store: b.store } : undefined;
      }),
    [data.purchases, offset, best],
  );
  const list = useMemo(() => purchasesInMonth(data.purchases, r), [data.purchases, r]);
  const month = new Date(r.start);
  const monthName = `${MONTHS[month.getMonth()]}${month.getFullYear() !== new Date().getFullYear() ? ` ${month.getFullYear()}` : ""}`;
  const needTotal = r.byNeed.necesario + r.byNeed.prescindible + r.byNeed.otros;
  const catMax = Math.max(1, ...r.byCat.map((c) => c.total));
  const budgetBase = r.isCurrent ? (r.projected ?? r.total) : r.total;
  const overBudget = budget ? budgetBase > budget : false;
  const ask = (q: string) => onAssistant?.(q);

  return (
    <div>
      {onScanReceipt && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1, fontSize: 12.5, color: C.textMuted, lineHeight: 1.4 }}>¿Compraste algo? Saca una foto a la boleta y lo registro solo, con precios.</div>
          <ReceiptButton onPick={onScanReceipt} />
        </div>
      )}
      <div style={{ marginBottom: 14 }}>
        <ManualExpenseButton actions={actions} />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <button className="ala-icon-btn" disabled={offset >= 5} onClick={() => setOffset(offset + 1)} aria-label="Mes anterior">
          ‹
        </button>
        <div style={{ fontWeight: 800, fontSize: 17, textTransform: "capitalize" }}>
          {MONTHS[month.getMonth()]} {month.getFullYear()}
        </div>
        <button className="ala-icon-btn" disabled={offset === 0} onClick={() => setOffset(offset - 1)} aria-label="Mes siguiente">
          ›
        </button>
      </div>

      {/* ---------- Total ---------- */}
      <div className="ala-card" style={card}>
        <div style={label}>{r.isCurrent ? "Llevan gastado" : "Gastaron en el mes"}</div>
        <div style={{ fontSize: 34, fontWeight: 900, letterSpacing: -0.8, marginTop: 4 }}>{money(r.total)}</div>
        <div style={{ fontSize: 13, color: C.textMuted, marginTop: 2 }}>
          {r.count} {r.count === 1 ? "compra" : "compras"}
          {r.diffPct !== null && (
            <span style={{ color: C.text, fontWeight: 700 }}>
              {" · "}
              <span style={{ color: r.diffPct > 0 ? C.red : C.green }}>{r.diffPct > 0 ? "▲" : r.diffPct < 0 ? "▼" : "="}</span> {r.diffPct === 0 ? "igual" : `${Math.abs(r.diffPct)}%`}{" "}
              <span style={{ color: C.textMuted, fontWeight: 500 }}>{r.isCurrent ? "vs mismos días del mes pasado" : "vs mes anterior"}</span>
            </span>
          )}
        </div>
        {r.total > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: r.isCurrent && r.projected ? "1fr 1fr" : "1fr", gap: 8, marginTop: 12 }}>
            <div style={{ background: C.segBg, borderRadius: 12, padding: "8px 10px" }}>
              <div style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>Promedio por día</div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{money(Math.round(r.perDay))}</div>
            </div>
            {r.isCurrent && r.projected ? (
              <div style={{ background: C.segBg, borderRadius: 12, padding: "8px 10px" }}>
                <div style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>Si siguen así, cierran en</div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>≈ {money(r.projected)}</div>
              </div>
            ) : null}
          </div>
        )}

        {/* Presupuesto */}
        {budget && !editBudget ? (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, fontWeight: 700 }}>
              <span>
                Presupuesto {money(budget)}{" "}
                <button className="ala-link" onClick={() => setEditBudget(true)} style={{ fontSize: 12 }}>
                  cambiar
                </button>
              </span>
              <span style={{ color: r.total > budget ? C.red : C.textMuted }}>{r.total > budget ? `Te pasaste en ${money(r.total - budget)}` : `Quedan ${money(budget - r.total)}`}</span>
            </div>
            <div style={{ height: 10, background: C.segBg, borderRadius: 4, overflow: "hidden", marginTop: 5, position: "relative" }} title={`${pct(r.total, budget)} del presupuesto`}>
              <div className="ala-bar" style={{ width: `${Math.min(100, (r.total / budget) * 100)}%`, height: "100%", background: r.total > budget ? C.red : C.green, borderRadius: "0 4px 4px 0" }} />
            </div>
            {r.isCurrent && r.projected && (
              <div style={{ fontSize: 12, marginTop: 6, color: overBudget ? C.red : C.textMuted, fontWeight: overBudget ? 700 : 500 }}>
                {overBudget
                  ? `⚠️ A este ritmo te pasarías por ${money(r.projected - budget)}. Para no pasarte: máximo ${money(Math.max(0, (budget - r.total) / Math.max(1, r.daysInMonth - r.daysElapsed)))} por día.`
                  : `✓ A este ritmo cierras dentro del presupuesto. Puedes gastar hasta ${money(Math.max(0, (budget - r.total) / Math.max(1, r.daysInMonth - r.daysElapsed)))} por día.`}
              </div>
            )}
          </div>
        ) : editBudget ? (
          <BudgetEditor
            value={budget}
            onCancel={() => setEditBudget(false)}
            onSave={(v) => {
              setEditBudget(false);
              void actions.saveBudget(v);
            }}
          />
        ) : (
          <button className="ala-link" onClick={() => setEditBudget(true)} style={{ marginTop: 10, fontSize: 13 }}>
            + Ponerle un presupuesto al mes
          </button>
        )}

        {r.noPrice.length > 0 && (
          <div style={{ fontSize: 12, color: C.text, background: C.claySoft, borderRadius: 10, padding: "6px 10px", marginTop: 12 }}>
            {r.noPrice.length === 1 ? "1 compra no tiene precio" : `${r.noPrice.length} compras no tienen precio`} y no se están sumando. Pónselo abajo o escanea la boleta.
          </div>
        )}
      </div>

      {r.total === 0 && r.noPrice.length === 0 && (
        <div style={{ textAlign: "center", color: C.textMuted, fontSize: 13.5, padding: "18px 10px 24px", lineHeight: 1.5 }}>
          Aún no hay compras en {monthName}. Se registran al marcar productos de la lista como comprados, al terminar el modo súper o al escanear una boleta.
        </div>
      )}

      {/* ---------- Ahorro ---------- */}
      {r.total > 0 && (
        <Section title="Ahorro">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div style={{ background: C.greenSoft, borderRadius: 12, padding: "10px 12px" }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: C.text }}>✓ Ahorraron</div>
              <div style={{ fontWeight: 900, fontSize: 20 }}>{money(r.saved)}</div>
              <div style={{ fontSize: 11, color: C.textMuted, lineHeight: 1.3 }}>comprando bajo su precio de siempre</div>
            </div>
            <div style={{ background: C.goldSoft, borderRadius: 12, padding: "10px 12px" }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: C.text }}>💡 Podrían ahorrar</div>
              <div style={{ fontWeight: 900, fontSize: 20 }}>{money(r.couldSave)}</div>
              <div style={{ fontSize: 11, color: C.textMuted, lineHeight: 1.3 }}>más al mes{r.couldSave > 0 ? ` (≈ ${money(r.couldSave * 12)} al año)` : ""}</div>
            </div>
          </div>
          {r.savedRows.length > 0 && (
            <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 10, lineHeight: 1.45 }}>
              Buenas compras: {r.savedRows.map((s) => `${s.name} (${money(s.paid)} en vez de ${money(Math.round(s.usual))})`).join(", ")}.
            </div>
          )}
          {r.overpaid > 0 && <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 6 }}>Pagaron {money(r.overpaid)} más que su precio de siempre en algunos productos.</div>}
          {r.tips.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6 }}>Cómo ahorrar más</div>
              {r.tips.slice(0, 6).map((t, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, padding: "6px 0", borderTop: i ? `1px solid ${C.border}` : "none" }}>
                  <span aria-hidden>{t.kind === "precio" ? "🏷️" : t.kind === "hormiga" ? "🐜" : t.kind === "gustos" ? "🍫" : "📦"}</span>
                  <span style={{ flex: 1, lineHeight: 1.35 }}>{t.text}</span>
                  <span style={{ fontWeight: 800, whiteSpace: "nowrap", color: C.text }}>+{money(t.amount)}/mes</span>
                </div>
              ))}
            </div>
          )}
          {r.tips.length === 0 && r.saved === 0 && <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 10 }}>Con más compras con precio, Kasa podrá decirte dónde y cómo ahorrar.</div>}
        </Section>
      )}

      {/* ---------- Necesario vs gustos ---------- */}
      {needTotal > 0 && (
        <Section title="Necesario vs. gustos">
          <div style={{ display: "flex", gap: 2, height: 16 }}>
            {(["necesario", "otros", "prescindible"] as Need[])
              .filter((k) => r.byNeed[k] > 0)
              .map((k, i, arr) => (
                <div
                  key={k}
                  className="ala-bar"
                  title={`${NEED_LABEL[k]}: ${money(r.byNeed[k])} (${pct(r.byNeed[k], needTotal)})`}
                  style={{ flex: r.byNeed[k], background: NEED_COLOR[k], opacity: k === "otros" ? 0.45 : 1, borderRadius: `${i === 0 ? 4 : 0}px ${i === arr.length - 1 ? 4 : 0}px ${i === arr.length - 1 ? 4 : 0}px ${i === 0 ? 4 : 0}px`, minWidth: 4 }}
                />
              ))}
          </div>
          <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
            {(["necesario", "prescindible", "otros"] as Need[])
              .filter((k) => r.byNeed[k] > 0)
              .map((k) => (
                <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: NEED_COLOR[k], opacity: k === "otros" ? 0.45 : 1, flexShrink: 0 }} />
                  <span style={{ flex: 1, fontWeight: 600 }}>{NEED_LABEL[k]}</span>
                  <span style={{ fontWeight: 800 }}>{money(r.byNeed[k])}</span>
                  <span style={{ color: C.textMuted, width: 38, textAlign: "right" }}>{pct(r.byNeed[k], needTotal)}</span>
                </div>
              ))}
          </div>
          <div style={{ fontSize: 12, color: C.textMuted, marginTop: 8, lineHeight: 1.4 }}>
            {r.byNeed.prescindible / needTotal > 0.25
              ? `Los gustos son ${pct(r.byNeed.prescindible, needTotal)} del gasto: ahí está el mayor margen para ahorrar.`
              : r.byNeed.prescindible > 0
                ? "Bien equilibrado: la mayor parte se va en lo necesario."
                : "Todo lo de este mes fue necesario. 👏"}
          </div>
        </Section>
      )}

      {/* ---------- Gastos hormiga ---------- */}
      {r.total > 0 && (
        <Section title="🐜 Gastos hormiga" right={r.hormigaTotal > 0 ? <span style={{ fontWeight: 800, fontSize: 14 }}>{money(r.hormigaTotal)}</span> : undefined}>
          {r.hormiga.length === 0 ? (
            <div style={{ fontSize: 13, color: C.textMuted, lineHeight: 1.45 }}>Sin gastos hormiga en {monthName}: no hay compras chicas que se repitan mucho. 👌</div>
          ) : (
            <>
              <div style={{ fontSize: 12.5, color: C.textMuted, marginBottom: 8, lineHeight: 1.4 }}>
                Compras chicas que se repiten. Son {pct(r.hormigaTotal, r.total)} del mes y, a este ritmo, ≈ {money(r.hormiga.reduce((a, h) => a + h.perYear, 0))} al año.
              </div>
              {r.hormiga.map((h) => (
                <div key={h.key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderTop: `1px solid ${C.border}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {h.name}
                      <NeedBadge need={h.need} />
                    </div>
                    <div style={{ fontSize: 11.5, color: C.textMuted }}>
                      {h.times} veces · {money(h.avgTicket)} c/vez · ≈ {money(h.perYear)} al año
                    </div>
                  </div>
                  <div style={{ fontWeight: 800 }}>{money(h.total)}</div>
                </div>
              ))}
            </>
          )}
        </Section>
      )}

      {/* ---------- En qué se gasta ---------- */}
      {r.byCat.length > 0 && (
        <Section title="En qué se gasta">
          {r.byCat.map((c) => (
            <HBar key={c.cat} name={c.cat} value={c.total} max={catMax} total={r.total} />
          ))}
        </Section>
      )}

      {r.topProducts.length > 0 && (
        <Section title="Lo que más pesó">
          {r.topProducts.map((p, i) => (
            <div key={p.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: i ? `1px solid ${C.border}` : "none" }}>
              <span style={{ width: 18, color: C.textMuted, fontWeight: 800, fontSize: 13 }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0, fontSize: 14 }}>
                <span style={{ fontWeight: 700 }}>{p.name}</span>
                <NeedBadge need={p.need} />
                {p.times > 1 && <div style={{ fontSize: 11.5, color: C.textMuted }}>{p.times} compras</div>}
              </div>
              <span style={{ fontWeight: 800 }}>{money(p.total)}</span>
            </div>
          ))}
        </Section>
      )}

      {r.trend.some((t, i) => i < r.trend.length - 1 && t.total > 0) && (
        <Section title="Últimos 6 meses" right={r.avg3 > 0 ? <span style={{ fontSize: 12, color: C.textMuted }}>promedio {money(Math.round(r.avg3))}</span> : undefined}>
          <Trend r={r} budget={budget} />
        </Section>
      )}

      {r.byPerson.length > 1 && (
        <Section title="Quién compró">
          {r.byPerson.map((p) => (
            <HBar key={p.who} name={p.who} value={p.total} max={r.byPerson[0].total} total={r.total} />
          ))}
        </Section>
      )}

      {r.noPrice.length > 0 && (
        <Section title="Compras sin precio">
          <div style={{ fontSize: 12.5, color: C.textMuted, marginBottom: 4 }}>Ponles precio para que se sumen al análisis.</div>
          {r.noPrice.slice(0, 10).map((p) => (
            <PriceFix key={p.id} p={p} onSave={(price) => void actions.setPurchasePrice(p.id, price)} />
          ))}
        </Section>
      )}

      {onAssistant && r.total > 0 && (
        <button
          className="ala-btn-primary ala-press"
          onClick={() =>
            ask(
              `Analiza nuestros gastos de ${monthName}: en qué gastamos más, qué gastos hormiga o innecesarios tenemos, cuánto podríamos ahorrar y dame un plan concreto para ahorrar el próximo mes${budget ? ` sin pasarnos del presupuesto de ${money(budget)}` : ""}.`,
            )
          }
          style={{ width: "100%", padding: "13px 16px", fontSize: 15, marginBottom: 14 }}
        >
          ✨ Pídele a Kasa un plan de ahorro
        </button>
      )}

      {list.length > 0 && (
        <>
          <div style={{ ...label, margin: "6px 4px 8px" }}>Todas las compras</div>
          {(showAll ? list : list.slice(0, 8)).map((p) => (
            <div key={p.id} className="ala-card" style={{ display: "flex", alignItems: "center", gap: 8, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "10px 12px", marginBottom: 6 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: C.textMuted }}>
                  {p.qty} {p.unit}
                  {p.price > 0 && p.qty !== 1 ? ` × ${money(p.price)}` : ""} · {new Date(p.boughtAt).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}
                  {p.boughtBy ? ` · ${p.boughtBy}` : ""}
                </div>
              </div>
              <div style={{ fontWeight: 800 }}>{p.total ? money(p.total) : "—"}</div>
              <button
                aria-label={`Borrar compra ${p.name}`}
                onClick={() => {
                  if (window.confirm(`¿Borrar la compra de ${p.name} del historial?`)) void actions.removePurchase(p.id);
                }}
                style={{ border: "none", background: "transparent", color: C.textMuted, fontSize: 15, cursor: "pointer" }}
              >
                ✕
              </button>
            </div>
          ))}
          {list.length > 8 && (
            <button className="ala-btn-secondary" onClick={() => setShowAll(!showAll)} style={{ width: "100%", padding: "10px", marginTop: 4 }}>
              {showAll ? "Ver menos" : `Ver las ${list.length} compras`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
