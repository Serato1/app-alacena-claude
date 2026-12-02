import { useEffect, useId, useRef, useState } from "react";
import { C } from "../lib/alacena";
import { nombrePorCodigo, reconocerFoto } from "../lib/api";
import { play, vibrate } from "../lib/sound";

/** Reduce una foto para enviarla rápido al servidor. */
async function shrink(file: File, max = 1024): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas.toDataURL("image/jpeg", 0.8);
}

type Scanner = { stop: () => Promise<void>; clear: () => void; isScanning: boolean };

/**
 * Agrega o busca productos con la cámara: foto (reconocimiento con IA en el servidor)
 * o escaneo de código de barras (en el teléfono, nombre desde Open Food Facts).
 */
export function CameraCapture({ onDetect, mode = "search" }: { onDetect: (name: string) => void; mode?: "search" | "add" }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const scannerRef = useRef<Scanner | null>(null);
  const handledRef = useRef(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const regionId = "scan-" + useId().replace(/:/g, "");
  const adding = mode === "add";

  async function stopScanner() {
    const s = scannerRef.current;
    scannerRef.current = null;
    setScanning(false);
    if (s) {
      try {
        if (s.isScanning) await s.stop();
        s.clear();
      } catch {
        /* ya detenido */
      }
    }
  }

  useEffect(() => () => void stopScanner(), []);

  async function handlePhoto(file: File) {
    setBusy(true);
    setStatus(adding ? "Reconociendo el producto…" : "Reconociendo el producto y buscando precios…");
    try {
      const res = await reconocerFoto(await shrink(file));
      let name = res.name;
      if (!name && res.barcode) name = (await nombrePorCodigo(res.barcode)) ?? res.barcode;
      if (res.error || !name) {
        play("error");
        setStatus(res.error ?? "No reconocimos el producto, intenta otra foto");
        return;
      }
      play("add");
      vibrate(14);
      setStatus(`${adding ? "Agregado" : "Detectado"}: ${name}${res.barcode ? ` · código ${res.barcode}` : ""}`);
      onDetect(name);
    } catch {
      play("error");
      setStatus("No pudimos procesar la foto. Revisa tu conexión.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCode(raw: string) {
    const code = raw.replace(/\D/g, "");
    if (code.length < 8 || handledRef.current) return;
    handledRef.current = true;
    play("pop");
    vibrate(20);
    await stopScanner();
    setStatus(`Código ${code} · buscando el producto…`);
    const name = await nombrePorCodigo(code);
    setStatus(
      name
        ? `${adding ? "Agregado" : "Detectado"}: ${name} · código ${code}`
        : `Código ${code}: no encontramos su nombre, puedes editarlo después.`,
    );
    onDetect(name ?? code);
  }

  async function startScanner() {
    handledRef.current = false;
    setScanning(true);
    setStatus("Apunta al código de barras…");
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      await new Promise((r) => setTimeout(r, 30));
      const scanner = new Html5Qrcode(regionId, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
        ],
        useBarCodeDetectorIfSupported: true,
      });
      scannerRef.current = scanner as unknown as Scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: (w: number, h: number) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(h * 0.5, 180)) }) },
        (text) => void handleCode(text),
        () => undefined,
      );
    } catch {
      play("error");
      setStatus(
        window.isSecureContext
          ? "No pudimos abrir la cámara. Revisa el permiso de cámara del navegador."
          : "La cámara solo funciona con conexión segura (https).",
      );
      await stopScanner();
    }
  }

  const btn = {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "11px 8px",
    borderRadius: 12,
    border: `1px solid ${C.border}`,
    background: C.inputBg,
    color: C.text,
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    opacity: busy ? 0.6 : 1,
  } as const;

  return (
    <div className="ala-card" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 14, marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: C.clay, marginBottom: 10 }}>
        {adding ? "Agregar con la cámara" : "Buscar con la cámara"}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handlePhoto(f);
        }}
      />
      <div style={{ display: "flex", gap: 8 }}>
        <button
          className="ala-press"
          disabled={busy}
          onClick={() => {
            play("tap");
            fileRef.current?.click();
          }}
          style={btn}
        >
          📷 Tomar foto
        </button>
        <button
          className="ala-press"
          disabled={busy}
          onClick={() => {
            play("tap");
            if (scanning) {
              void stopScanner();
              setStatus(null);
            } else void startScanner();
          }}
          style={btn}
        >
          {scanning ? "✕ Cerrar cámara" : "🏷️ Escanear código"}
        </button>
      </div>
      <div
        id={regionId}
        style={{ display: scanning ? "block" : "none", width: "100%", marginTop: 10, borderRadius: 12, overflow: "hidden", background: "#000" }}
      />
      {status && <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 10 }}>{status}</div>}
      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 8 }}>
        {adding
          ? "Toma una foto del producto o escanea su código: lo agregamos directo a tu lista."
          : "Toma una foto del producto o escanea su código: buscamos su precio en los supermercados en línea."}
      </div>
    </div>
  );
}
