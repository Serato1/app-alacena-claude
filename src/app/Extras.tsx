import { useEffect, useMemo, useState } from "react";
import { ReceiptButton } from "../components/ReceiptButton";
import type { PickedImage } from "../lib/image";
import { createPortal } from "react-dom";
import { C, CATEGORY_COLORS, SHOPPING_CATEGORIES, money, type AlacenaData, type ShoppingItem } from "../lib/alacena";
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

// ============================================================ Gastos del mes

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function Gastos({ data, actions, onScanReceipt }: { data: AlacenaData; actions: Actions; onScanReceipt?: (img: PickedImage) => void }) {
  const now = new Date();
  const [offset, setOffset] = useState(0);
  const month = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const prevStart = new Date(month.getFullYear(), month.getMonth() - 1, 1);

  const inMonth = data.purchases.filter((p) => p.boughtAt >= month.getTime() && p.boughtAt < next.getTime());
  // Mes en curso: se compara con los mismos días del mes anterior (no con el mes completo).
  const prevLimit = offset === 0 ? new Date(prevStart.getFullYear(), prevStart.getMonth(), now.getDate() + 1).getTime() : month.getTime();
  const prevMonth = data.purchases.filter((p) => p.boughtAt >= prevStart.getTime() && p.boughtAt < Math.min(prevLimit, month.getTime()));
  const total = inMonth.reduce((s, p) => s + p.total, 0);
  const prevTotal = prevMonth.reduce((s, p) => s + p.total, 0);
  const noPrice = inMonth.filter((p) => !p.total).length;

  const byCat = Object.entries(
    inMonth.reduce<Record<string, number>>((acc, p) => {
      acc[p.cat] = (acc[p.cat] ?? 0) + p.total;
      return acc;
    }, {}),
  )
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...byCat.map(([, v]) => v));
  const diff = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  const canGoBack = offset < 5;

  return (
    <div>
      {onScanReceipt && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1, fontSize: 12.5, color: C.textMuted, lineHeight: 1.4 }}>¿Compraste algo? Saca una foto a la boleta y lo registro solo.</div>
          <ReceiptButton onPick={onScanReceipt} />
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <button className="ala-icon-btn" disabled={!canGoBack} onClick={() => setOffset(offset + 1)} aria-label="Mes anterior">
          ‹
        </button>
        <div style={{ fontWeight: 800, fontSize: 17, textTransform: "capitalize" }}>
          {MONTHS[month.getMonth()]} {month.getFullYear()}
        </div>
        <button className="ala-icon-btn" disabled={offset === 0} onClick={() => setOffset(offset - 1)} aria-label="Mes siguiente">
          ›
        </button>
      </div>

      <div className="ala-card" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted }}>Gastado en el mes</div>
        <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: -0.6, marginTop: 4 }}>{money(total)}</div>
        <div style={{ fontSize: 13, color: C.textMuted, marginTop: 2 }}>
          {inMonth.length} {inMonth.length === 1 ? "producto comprado" : "productos comprados"}
          {diff !== null && (
            <span style={{ color: diff > 0 ? C.red : C.green, fontWeight: 700 }}>
              {" · "}
              {diff > 0 ? `▲ ${diff}%` : diff < 0 ? `▼ ${-diff}%` : "igual"} {offset === 0 ? "vs mismos días del mes anterior" : "vs mes anterior"}
            </span>
          )}
        </div>
        {noPrice > 0 && (
          <div style={{ fontSize: 12, color: C.clay, background: C.claySoft, borderRadius: 10, padding: "6px 10px", marginTop: 10 }}>
            {noPrice === 1 ? "1 compra no tenía precio" : `${noPrice} compras no tenían precio`}: ponle precio en la lista antes de marcarla como comprada para que se sume.
          </div>
        )}
      </div>

      {byCat.length > 0 && (
        <div className="ala-card" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted, marginBottom: 10 }}>Por categoría</div>
          {byCat.map(([cat, v]) => (
            <div key={cat} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, fontWeight: 600 }}>
                <span>{cat}</span>
                <span>
                  {money(v)} <span style={{ color: C.textMuted, fontWeight: 500 }}>· {Math.round((v / Math.max(1, total)) * 100)}%</span>
                </span>
              </div>
              <div style={{ height: 8, borderRadius: 99, background: C.segBg, overflow: "hidden", marginTop: 4 }}>
                <div className="ala-bar" style={{ width: `${(v / max) * 100}%`, height: "100%", background: CATEGORY_COLORS[cat] ?? C.green, borderRadius: 99 }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted, margin: "6px 4px 8px" }}>Compras</div>
      {inMonth.length === 0 && (
        <div style={{ textAlign: "center", color: C.textMuted, fontSize: 13.5, padding: "24px 10px" }}>
          Aún no hay compras este mes. Se registran al tocar el círculo de un producto en la lista o al terminar el modo súper.
        </div>
      )}
      {inMonth.map((p) => (
        <div key={p.id} className="ala-card" style={{ display: "flex", alignItems: "center", gap: 8, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "10px 12px", marginBottom: 6 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>{p.name}</div>
            <div style={{ fontSize: 12, color: C.textMuted }}>
              {p.qty} {p.unit} · {new Date(p.boughtAt).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}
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
    </div>
  );
}
