import { useState } from "react";
import { C } from "../lib/alacena";
import { parseItem, splitList, type ParsedItem } from "../lib/assistant";
import { play, vibrate } from "../lib/sound";

/**
 * Campo único para agregar rápido: "2 litros de leche, pan y huevos".
 * Entiende cantidades y unidades; varias cosas separadas por coma o "y".
 */
export function QuickAdd({
  placeholder,
  color = C.green,
  onAdd,
  children,
}: {
  placeholder: string;
  color?: string;
  onAdd: (items: ParsedItem[]) => void;
  children?: React.ReactNode;
}) {
  const [text, setText] = useState("");
  const [more, setMore] = useState(false);
  const [shake, setShake] = useState(false);

  function submit() {
    const items = splitList(text).map(parseItem).filter((x): x is ParsedItem => !!x);
    if (!items.length) {
      play("error");
      setShake(true);
      setTimeout(() => setShake(false), 350);
      return;
    }
    play("add");
    vibrate(14);
    onAdd(items);
    setText("");
  }

  return (
    <div className="ala-quick" style={{ borderColor: color }}>
      <form
        className={shake ? "ala-shake" : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          className="ala-input"
          style={{ flex: 1, fontSize: 16, padding: "13px 14px" }}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          enterKeyHint="done"
        />
        <button type="submit" className="ala-press ala-add-btn" style={{ background: color }} aria-label="Agregar">
          ＋
        </button>
      </form>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
        <span style={{ fontSize: 12, color: C.textMuted }}>Puedes escribir varias: “2 kg de arroz, pan y leche”</span>
        {children && (
          <button type="button" onClick={() => setMore(!more)} className="ala-link" style={{ color }}>
            {more ? "Ocultar" : "Más opciones"}
          </button>
        )}
      </div>
      {more && <div style={{ marginTop: 12 }}>{children}</div>}
    </div>
  );
}
