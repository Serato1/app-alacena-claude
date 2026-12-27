import { useState } from "react";
import { createPortal } from "react-dom";
import { C, money } from "../lib/alacena";
import type { Actions } from "../lib/useAlacena";
import { vibrate } from "../lib/sound";

const PLACES = ["Feria", "Almacén", "Líder", "Jumbo", "Unimarc", "Santa Isabel", "Tottus", "Acuenta", "Otro"];

const parse = (v: string) => Number(v.replace(/[^\d]/g, "")) || 0;

/** Compra hecha fuera de la lista (feria, almacén, otro súper): solo monto y lugar. Se resta del presupuesto del supermercado. */
export function ManualExpenseButton({ actions, compact }: { actions: Actions; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={compact ? "ala-chip ala-press" : "ala-btn-secondary ala-press"} onClick={() => setOpen(true)} style={compact ? { padding: "6px 12px" } : { width: "100%", padding: 12 }}>
        🧾 Anotar compra a mano
      </button>
      {open && <ManualExpenseSheet actions={actions} onClose={() => setOpen(false)} />}
    </>
  );
}

function ManualExpenseSheet({ actions, onClose }: { actions: Actions; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [place, setPlace] = useState("Feria");
  const [other, setOther] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const n = parse(amount);
  const where = place === "Otro" ? other : place;
  return createPortal(
    <div className="ala-sheet-backdrop" onClick={onClose}>
      <div className="ala-sheet ala-sheet-small" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Anotar compra" style={{ padding: "16px 16px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>🧾 Anotar compra</div>
          <button className="ala-icon-btn" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div style={{ fontSize: 13, color: C.textMuted, lineHeight: 1.4, marginBottom: 10 }}>¿Compraste en otro lado? Anota el total y se resta del presupuesto del supermercado.</div>
        <input
          className="ala-input"
          autoFocus
          inputMode="numeric"
          placeholder="$0"
          value={n ? money(n) : amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-label="Monto"
          style={{ width: "100%", boxSizing: "border-box", fontSize: 28, fontWeight: 800, textAlign: "center", padding: 12 }}
        />
        <div style={{ fontSize: 12, fontWeight: 700, color: C.textMuted, margin: "12px 0 6px" }}>¿Dónde?</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {PLACES.map((p) => (
            <button key={p} type="button" className="ala-chip" onClick={() => setPlace(p)} style={{ padding: "5px 11px", border: `1.5px solid ${place === p ? C.green : C.border}`, background: place === p ? C.greenSoft : undefined, fontWeight: place === p ? 800 : 500 }}>
              {p}
            </button>
          ))}
        </div>
        {place === "Otro" && <input className="ala-input" placeholder="¿Dónde compraste?" value={other} maxLength={40} onChange={(e) => setOther(e.target.value)} style={{ width: "100%", boxSizing: "border-box", marginTop: 8 }} />}
        <input className="ala-input" placeholder="¿Qué compraste? (opcional)" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} style={{ width: "100%", boxSizing: "border-box", margin: "10px 0 14px" }} />
        <button
          className="ala-btn-primary ala-press"
          disabled={!(n > 0) || busy}
          onClick={async () => {
            setBusy(true);
            vibrate(10);
            await actions.addExpense(n, where, note ? `${note.trim()}${where ? ` (${where})` : ""}` : "");
            setBusy(false);
            onClose();
          }}
          style={{ width: "100%", padding: 13 }}
        >
          Anotar {n > 0 ? money(n) : ""}
        </button>
      </div>
    </div>,
    document.body,
  );
}
