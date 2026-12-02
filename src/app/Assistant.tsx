import { useEffect, useRef, useState } from "react";
import { C, money, type AlacenaData } from "../lib/alacena";
import type { Actions } from "../lib/useAlacena";
import { HELP, findByName, haveAnswer, parseIntent, suggestions, totalAnswer, type ParsedItem } from "../lib/assistant";
import { buscarPrecios } from "../lib/api";
import { play, vibrate } from "../lib/sound";

type Msg = { from: "user" | "bot"; text: string; chips?: string[] };

// Reconocimiento de voz del navegador (gratis, lo procesa el propio teléfono o navegador).
type SpeechRec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
function getSpeech(): (new () => SpeechRec) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const describe = (i: ParsedItem) => (i.qty !== 1 || i.unit !== "unid" ? `${i.qty} ${i.unit} de ${i.name.toLowerCase()}` : i.name.toLowerCase());
const joinY = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : xs.join(""));

export function Assistant({ data, actions, onClose }: { data: AlacenaData; actions: Actions; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      from: "bot",
      text: "¡Hola! Soy tu asistente de la alacena. Escríbeme o toca 🎤 y dime qué necesitas.",
      chips: ["¿Qué me falta?", "Agrega leche y pan", "¿Cuánto llevo?", "Ayuda"],
    },
  ]);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const recRef = useRef<SpeechRec | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);
  useEffect(() => {
    return () => recRef.current?.stop();
  }, []);

  const say = (m: Msg) => setMsgs((x) => [...x, m]);

  async function handle(input: string) {
    const q = input.trim();
    if (!q) return;
    say({ from: "user", text: q });
    setText("");
    setBusy(true);
    try {
      const d = dataRef.current;
      const intent = parseIntent(q);
      switch (intent.kind) {
        case "greet":
          say({ from: "bot", text: "¡Hola! ¿Qué agregamos hoy?", chips: ["¿Qué me falta?", "Ayuda"] });
          break;
        case "help":
          say({ from: "bot", text: HELP });
          break;
        case "add": {
          for (const it of intent.items) {
            if (intent.target === "shopping") {
              const existing = findByName(d.shopping, it.name);
              if (existing) await actions.updateShopping(existing.id, { qty: +(existing.qty + it.qty).toFixed(2) });
              else await actions.addShopping(it.name, it.qty, it.unit, 0, "Otros");
            } else if (intent.target === "pantry") {
              const existing = findByName(d.pantry, it.name);
              const unit = { gr: "g", lt: "L" }[it.unit] ?? it.unit;
              if (existing) await actions.changePantryQty(existing, it.qty);
              else await actions.addPantry(it.name, it.qty, unit, "Otros");
            } else {
              await actions.addWish(it.name, "", 0, "");
            }
          }
          const where = intent.target === "shopping" ? "la lista de compras" : intent.target === "pantry" ? "la despensa" : "tus deseos";
          play("add");
          vibrate(12);
          say({ from: "bot", text: `Listo ✅ Agregué ${joinY(intent.items.map(describe))} a ${where}.` });
          break;
        }
        case "remove": {
          const list = intent.target === "shopping" ? d.shopping : intent.target === "pantry" ? d.pantry : d.wishlist;
          const done: string[] = [];
          const missing: string[] = [];
          for (const n of intent.names) {
            const item = findByName(list as Array<{ id: string; name: string }>, n);
            if (!item) {
              missing.push(n);
              continue;
            }
            if (intent.target === "shopping") await actions.removeShopping(item as (typeof d.shopping)[number]);
            else if (intent.target === "pantry") await actions.removePantry(item as (typeof d.pantry)[number]);
            else await actions.removeWish(item as (typeof d.wishlist)[number]);
            done.push(item.name);
          }
          play(done.length ? "delete" : "error");
          say({
            from: "bot",
            text: [done.length ? `Quité ${done.join(", ")}.` : "", missing.length ? `No encontré ${missing.join(", ")}.` : ""].filter(Boolean).join(" "),
          });
          break;
        }
        case "bought": {
          const done: string[] = [];
          const missing: string[] = [];
          for (const n of intent.names) {
            const item = findByName(d.shopping, n);
            if (item) {
              await actions.markBought(item);
              done.push(item.name);
            } else missing.push(n);
          }
          play(done.length ? "pop" : "error");
          say({
            from: "bot",
            text: [
              done.length ? `¡Bien! Pasé ${done.join(", ")} a la despensa 🥫.` : "",
              missing.length ? `${missing.join(", ")} no estaba en la lista. Si quieres guardarlo en la despensa di "agrega ${missing[0].toLowerCase()} a la despensa".` : "",
            ]
              .filter(Boolean)
              .join(" "),
          });
          break;
        }
        case "have":
          say({ from: "bot", text: intent.names.map((n) => haveAnswer(n, d)).join("\n") });
          break;
        case "suggest": {
          const s = suggestions(d);
          say(
            s.length
              ? { from: "bot", text: `Esto se está acabando:\n• ${s.join("\n• ")}`, chips: s.slice(0, 3).map((x) => `Agrega ${x.replace(/\s*\(.*$/, "").toLowerCase()}`) }
              : { from: "bot", text: "Todo bien surtido 👌 No veo nada por acabarse." },
          );
          break;
        }
        case "total":
          say({ from: "bot", text: totalAnswer(d) });
          break;
        case "price": {
          say({ from: "bot", text: `Buscando precios de ${intent.name}…` });
          try {
            const r = await buscarPrecios(intent.name);
            const best = r.quotes.slice(0, 3);
            say(
              best.length
                ? {
                    from: "bot",
                    text: `Precios de ${intent.name}:\n${best.map((b) => `• ${b.store}: ${money(b.price)} (${b.productName})`).join("\n")}`,
                    chips: [`Agrega ${intent.name.toLowerCase()}`],
                  }
                : { from: "bot", text: r.error ?? "No encontré precios ahora." },
            );
          } catch {
            say({ from: "bot", text: "No pude consultar los precios ahora. Revisa tu conexión." });
          }
          break;
        }
        default:
          play("error");
          say({
            from: "bot",
            text: "No te entendí 😅 Prueba con algo como “agrega 2 kilos de arroz”, “¿tengo huevos?” o “¿qué me falta?”.",
            chips: ["Ayuda"],
          });
      }
    } finally {
      setBusy(false);
    }
  }

  function toggleMic() {
    const Speech = getSpeech();
    if (!Speech) {
      say({ from: "bot", text: "Tu navegador no permite dictar por voz. En el teclado del celular puedes tocar el micrófono 🎤 para dictar igual." });
      return;
    }
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new Speech();
    rec.lang = "es-CL";
    rec.interimResults = true;
    rec.continuous = false;
    let finalText = "";
    rec.onresult = (e) => {
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      setText((finalText + interim).trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed") say({ from: "bot", text: "Necesito permiso para usar el micrófono. Actívalo en el navegador." });
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      if (finalText.trim()) void handle(finalText);
    };
    recRef.current = rec;
    setListening(true);
    play("tap");
    rec.start();
  }

  return (
    <div className="ala-sheet-backdrop" onClick={onClose}>
      <div className="ala-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Asistente">
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", borderBottom: `1px solid ${C.border}` }}>
          <span style={{ fontSize: 22 }}>✨</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>Asistente</div>
            <div style={{ fontSize: 12, color: C.textMuted }}>Escribe o dicta lo que necesitas</div>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="ala-icon-btn">
            ✕
          </button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          {msgs.map((m, i) => (
            <div key={i} style={{ alignSelf: m.from === "user" ? "flex-end" : "flex-start", maxWidth: "86%" }}>
              <div
                style={{
                  whiteSpace: "pre-line",
                  fontSize: 14.5,
                  lineHeight: 1.45,
                  padding: "10px 13px",
                  borderRadius: 16,
                  borderBottomRightRadius: m.from === "user" ? 4 : 16,
                  borderBottomLeftRadius: m.from === "bot" ? 4 : 16,
                  background: m.from === "user" ? C.green : C.inputBg,
                  color: m.from === "user" ? "#fff" : C.text,
                  border: m.from === "bot" ? `1px solid ${C.border}` : "none",
                }}
              >
                {m.text}
              </div>
              {m.chips && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  {m.chips.map((c) => (
                    <button key={c} className="ala-chip" onClick={() => void handle(c)} disabled={busy}>
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handle(text);
          }}
          style={{ display: "flex", gap: 8, padding: "10px 12px calc(10px + env(safe-area-inset-bottom))", borderTop: `1px solid ${C.border}` }}
        >
          <button
            type="button"
            onClick={toggleMic}
            aria-label={listening ? "Detener dictado" : "Dictar por voz"}
            className={listening ? "ala-mic is-on" : "ala-mic"}
          >
            {listening ? "■" : "🎤"}
          </button>
          <input
            className="ala-input"
            style={{ flex: 1, borderRadius: 999 }}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={listening ? "Te escucho…" : "Ej: agrega 2 kilos de arroz"}
            aria-label="Mensaje para el asistente"
          />
          <button type="submit" disabled={!text.trim() || busy} className="ala-send" aria-label="Enviar">
            ➤
          </button>
        </form>
      </div>
    </div>
  );
}
