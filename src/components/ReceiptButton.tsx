// Botón "Escanear boleta": elige o toma una foto y el asistente la registra (despensa + gastos).
import { useRef, useState } from "react";
import { compressImage, type PickedImage } from "../lib/image";
import { play } from "../lib/sound";

export function ReceiptButton({ onPick, compact }: { onPick: (img: PickedImage) => void; compact?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          try {
            onPick(await compressImage(f));
          } finally {
            setBusy(false);
          }
        }}
      />
      <button
        className="ala-press ala-receipt-btn"
        disabled={busy}
        style={compact ? { padding: "0 12px" } : undefined}
        onClick={() => {
          play("tap");
          ref.current?.click();
        }}
        aria-label="Escanear boleta: registra lo que compraste con una foto"
      >
        {busy ? "Abriendo…" : compact ? "🧾 Boleta" : "🧾 Escanear boleta"}
      </button>
    </>
  );
}
