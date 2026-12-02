import type { CSSProperties, ReactNode } from "react";
import { C, SHADOW, type Hint } from "../lib/alacena";
import { play, vibrate } from "../lib/sound";

export const rowCard: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  background: C.card,
  border: `1px solid ${C.border}`,
  borderRadius: 16,
  boxShadow: SHADOW,
  padding: "13px 14px",
  marginBottom: 8,
};

export const panel: CSSProperties = {
  background: C.card,
  border: `1px solid ${C.border}`,
  borderRadius: 16,
  boxShadow: SHADOW,
  padding: 14,
  marginBottom: 12,
};

export const sectionLabel: CSSProperties = {
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: 1,
  textTransform: "uppercase",
  color: C.textMuted,
};

export function FormCard({ children, accent = C.green }: { children: ReactNode; accent?: string }) {
  return (
    <div
      style={{
        background: C.card,
        border: `1px solid ${C.border}`,
        borderTop: `3px solid ${accent}`,
        borderRadius: 16,
        boxShadow: SHADOW,
        padding: 14,
      }}
    >
      {children}
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>{children}</div>;
}

export function Field({
  placeholder,
  value,
  onChange,
  type = "text",
  flex = 1,
  label,
}: {
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "number" | "url";
  flex?: number;
  label?: string;
}) {
  return (
    <input
      className="ala-input"
      placeholder={placeholder}
      aria-label={label ?? placeholder}
      value={value}
      type={type}
      inputMode={type === "number" ? "decimal" : undefined}
      min={type === "number" ? 0 : undefined}
      step={type === "number" ? "any" : undefined}
      onChange={(e) => onChange(e.target.value)}
      style={{ flex }}
    />
  );
}

export function Select({
  value,
  onChange,
  options,
  flex = 1,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  flex?: number;
  label?: string;
}) {
  return (
    <select className="ala-input" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} style={{ flex }}>
      {options.map((o) => (
        <option value={o} key={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

export function PrimaryButton({ onClick, label, color = C.green }: { onClick: () => void; label: string; color?: string }) {
  return (
    <button
      className="ala-press"
      onClick={() => {
        play("add");
        vibrate(14);
        onClick();
      }}
      style={{
        width: "100%",
        padding: "12px 0",
        borderRadius: 12,
        border: "none",
        background: color,
        color: "#fff",
        fontWeight: 700,
        fontSize: 14,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );
}

export function SmallButton({ onClick, label, wide, aria }: { onClick: () => void; label: string; wide?: boolean; aria?: string }) {
  return (
    <button
      className="ala-press"
      aria-label={aria}
      onClick={() => {
        play(wide ? "feed" : "tap");
        vibrate(8);
        onClick();
      }}
      style={{
        minWidth: wide ? 66 : 34,
        height: 34,
        padding: wide ? "0 10px" : 0,
        borderRadius: 10,
        border: `1px solid ${C.border}`,
        background: C.inputBg,
        fontWeight: 700,
        fontSize: wide ? 12 : 16,
        cursor: "pointer",
        color: C.text,
        flexShrink: 0,
      }}
    >
      {label}
    </button>
  );
}

export function DeleteButton({ onClick, label = "Eliminar" }: { onClick: () => void; label?: string }) {
  return (
    <button
      className="ala-press"
      aria-label={label}
      title={label}
      onClick={() => {
        play("delete");
        vibrate(16);
        onClick();
      }}
      style={{
        border: "none",
        background: "transparent",
        color: C.red,
        fontSize: 16,
        cursor: "pointer",
        padding: "4px 6px",
        flexShrink: 0,
      }}
    >
      ✕
    </button>
  );
}

export function Empty({ text }: { text: string }) {
  return <div style={{ textAlign: "center", color: C.textMuted, fontSize: 13, padding: "28px 10px" }}>{text}</div>;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="tablist"
      style={{
        display: "flex",
        gap: 4,
        background: "#E9EEEC",
        borderRadius: 14,
        padding: 4,
        marginBottom: 14,
      }}
    >
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            role="tab"
            aria-selected={active}
            className="ala-press"
            onClick={() => {
              if (!active) {
                play("tap");
                vibrate(6);
              }
              onChange(o.id);
            }}
            style={{
              flex: 1,
              padding: "9px 4px",
              borderRadius: 11,
              border: "none",
              cursor: "pointer",
              fontSize: 12.5,
              fontWeight: active ? 800 : 600,
              background: active ? C.card : "transparent",
              color: active ? C.green : C.textMuted,
              boxShadow: active ? "0 1px 3px rgba(16,24,40,0.12)" : "none",
              transition: "background 0.15s, color 0.15s",
            }}
            key={o.id}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({ text, active, color = C.green, onClick }: { text: string; active: boolean; color?: string; onClick: () => void }) {
  return (
    <button
      className="ala-press"
      onClick={onClick}
      style={{
        flexShrink: 0,
        padding: "6px 12px",
        borderRadius: 999,
        border: `1px solid ${active ? color : C.border}`,
        background: active ? color : C.card,
        color: active ? "#fff" : C.textMuted,
        fontSize: 12.5,
        fontWeight: active ? 700 : 600,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </button>
  );
}

export function HintBox({ hint }: { hint: Hint }) {
  if (!hint) return null;
  const style =
    hint.level === "buy"
      ? { color: C.clay, background: C.claySoft, icon: "🛒 " }
      : hint.level === "maybe"
        ? { color: C.gold, background: C.goldSoft, icon: "🔎 " }
        : { color: C.green, background: C.greenSoft, icon: "✅ " };
  return (
    <div
      style={{
        fontSize: 12,
        fontWeight: 600,
        color: style.color,
        background: style.background,
        borderRadius: 10,
        padding: "6px 10px",
        marginBottom: 8,
      }}
    >
      {style.icon}
      {hint.text}
    </div>
  );
}

export function LinkButton({ onClick, label, color }: { onClick: () => void; label: string; color: string }) {
  return (
    <button
      onClick={onClick}
      style={{
        border: "none",
        background: "transparent",
        color,
        fontSize: 12,
        fontWeight: 600,
        textDecoration: "underline",
        cursor: "pointer",
        padding: 0,
        textAlign: "left",
      }}
    >
      {label}
    </button>
  );
}
