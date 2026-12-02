import { useEffect, useRef, useState } from "react";
import { C, money, type AlacenaData } from "../lib/alacena";
import type { Actions } from "../lib/useAlacena";
import { HELP, findByName, haveAnswer, parseIntent, suggestions, totalAnswer, type ParsedItem } from "../lib/assistant";
import { buildContext, describeAction, localNowISO, runActions, type AIAction } from "../lib/aiActions";
import { authHeaders, buscarPrecios } from "../lib/api";
import { play, vibrate } from "../lib/sound";

type Msg = { from: "user" | "bot"; text: string; chips?: string[] };
type AIStatus = { ai: boolean; voice: boolean } | null;

// Reconocimiento de voz del navegador (gratis, lo procesa el teléfono o el navegador).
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

const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = reject;
    r.readAsDataURL(b);
  });

export function Assistant({ data, actions, onClose }: { data: AlacenaData; actions: Actions; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      from: "bot",
      text: "¡Hola! Soy tu asistente de la alacena. Escríbeme o toca 🎤 y dime qué necesitas.",
      chips: ["¿Qué me falta?", "¿Qué cocino hoy?", "Recuérdame comprar pan mañana", "Ayuda"],
    },
  ]);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<AIStatus>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  const lastItemRef = useRef<string | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);
  useEffect(() => {
    fetch("/api/asistente")
      .then((r) => (r.ok ? r.json() : { ai: false, voice: false }))
      .then((j: AIStatus) => setStatus(j ?? { ai: false, voice: false }))
      .catch(() => setStatus({ ai: false, voice: false }));
    return () => {
      recRef.current?.stop();
      if (mediaRef.current?.state === "recording") mediaRef.current.stop();
    };
  }, []);

  const say = (m: Msg) => setMsgs((x) => [...x, m]);

  // ------------------------------------------------ Con IA
  // Motivo por el que la IA no respondió la última vez (para explicarlo en modo básico).
  const aiFailRef = useRef<"sin_ia" | "red" | "sesion" | "limite" | "error" | null>(null);

  async function askAI(q: string, audio?: { mimeType: string; data: string }): Promise<boolean> {
    const history = [...msgsRef.current, { from: "user" as const, text: q }]
      .slice(-12)
      .map((m) => ({ role: m.from === "user" ? "user" : "assistant", text: m.text }));
    let res: Response;
    try {
      res = await fetch("/api/asistente", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ messages: history, context: buildContext(dataRef.current), now: localNowISO(), audio }),
      });
    } catch {
      aiFailRef.current = "red";
      return false;
    }
    if (res.status === 501) {
      aiFailRef.current = "sin_ia";
      setStatus({ ai: false, voice: false });
      return false;
    }
    if (res.status === 401) {
      aiFailRef.current = "sesion";
      return false;
    }
    if (res.status === 429) {
      aiFailRef.current = "limite";
      say({ from: "bot", text: "Usé mucho la IA en poco rato 😅 Espera un minuto. Mientras tanto te respondo en modo básico." });
      return false;
    }
    if (!res.ok) {
      aiFailRef.current = "error";
      return false;
    }
    aiFailRef.current = null;
    if (status?.ai !== true) setStatus({ ai: true, voice: true });
    const out = (await res.json()) as { reply: string; transcript?: string; actions: AIAction[] };
    if (audio && out.transcript) {
      setMsgs((x) => {
        const copy = [...x];
        for (let i = copy.length - 1; i >= 0; i--) {
          if (copy[i].from === "user") {
            copy[i] = { ...copy[i], text: `🎤 ${out.transcript}` };
            break;
          }
        }
        return copy;
      });
    }
    const userText = out.transcript || q;
    const problems = out.actions?.length ? await runActions(out.actions, dataRef.current, actions, userText) : [];
    if (out.actions?.length) {
      play("add");
      vibrate(12);
    }
    const done = (out.actions ?? [])
      .map((a) => {
        const line = describeAction(a);
        if (a.type === "add_reminder" && a.due_at) {
          const when = new Date(a.due_at).toLocaleString("es-CL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
          return `${line} (${when})`;
        }
        return line;
      })
      .filter(Boolean);
    say({
      from: "bot",
      text:
        out.reply +
        (done.length ? `\n\nCambios hechos:\n${done.join("\n")}` : "") +
        (problems.length ? `\n(Ojo: ${problems.join("; ")}.)` : ""),
    });
    return true;
  }

  // ------------------------------------------------ Modo básico (sin IA)
  async function basic(q: string) {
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
            const unit = ({ gr: "g", lt: "L" } as Record<string, string>)[it.unit] ?? it.unit;
            if (existing) await actions.changePantryQty(existing, it.qty);
            else await actions.addPantry(it.name, it.qty, unit, "Otros");
          } else {
            await actions.addWish(it.name, "", 0, "");
          }
        }
        lastItemRef.current = intent.items[intent.items.length - 1]?.name ?? null;
        const where = intent.target === "shopping" ? "la lista de compras" : intent.target === "pantry" ? "la despensa" : "tus deseos";
        play("add");
        vibrate(12);
        say({ from: "bot", text: `Listo ✅ Agregué ${joinY(intent.items.map(describe))} a ${where}.` });
        break;
      }
      case "update": {
        const name = intent.name ?? lastItemRef.current;
        const inList = name ? findByName(d.shopping, name) : undefined;
        const inPantry = !inList && name ? findByName(d.pantry, name) : undefined;
        if (!inList && !inPantry) {
          say({ from: "bot", text: name ? `No encontré “${name}” en la lista ni en la despensa.` : "¿Qué producto quieres cambiar? Ej: “cámbiame la carne a 600 gr”." });
          break;
        }
        if (inList) {
          await actions.updateShopping(inList.id, {
            ...(intent.qty ? { qty: intent.qty } : {}),
            ...(intent.unit ? { unit: intent.unit } : {}),
            ...(intent.price !== undefined ? { price: intent.price } : {}),
          });
        } else if (inPantry) {
          const unit = intent.unit ? (({ gr: "g", lt: "L" } as Record<string, string>)[intent.unit] ?? intent.unit) : undefined;
          await actions.updatePantry(inPantry.id, { ...(intent.qty !== undefined ? { qty: intent.qty } : {}), ...(unit ? { unit } : {}) });
        }
        const item = (inList ?? inPantry)!;
        lastItemRef.current = item.name;
        play("pop");
        say({
          from: "bot",
          text: `Listo ✅ ${item.name}: ${intent.price !== undefined ? `precio ${money(intent.price)}` : `${intent.qty} ${intent.unit ?? item.unit}`}.`,
        });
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
        say({ from: "bot", text: [done.length ? `Quité ${joinY(done)}.` : "", missing.length ? `No encontré ${joinY(missing)}.` : ""].filter(Boolean).join(" ") });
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
            done.length ? `¡Bien! Pasé ${joinY(done)} a la despensa 🥫.` : "",
            missing.length ? `${joinY(missing)} no estaba en la lista. Si quieres guardarlo en la despensa di "agrega ${missing[0].toLowerCase()} a la despensa".` : "",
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
      default: {
        play("error");
        const why = aiFailRef.current;
        const reason =
          why === "red"
            ? "No pude conectarme con la IA (revisa tu señal o internet)."
            : why === "sesion"
              ? "Tu sesión expiró: cierra sesión y vuelve a entrar para usar la IA."
              : why === "limite"
                ? "La IA está en pausa por un minuto por uso intenso."
                : why === "error"
                  ? "La IA no respondió esta vez; intenta de nuevo en un momento."
                  : "La IA no está activada en esta app.";
        say({
          from: "bot",
          text: `${reason} Mientras tanto entiendo órdenes como “agrega 2 kilos de arroz”, “cámbiame la carne a 600 gr”, “¿tengo huevos?” o “¿qué me falta?”.`,
          chips: ["Ayuda"],
        });
      }
    }
  }

  async function handle(input: string, audio?: { mimeType: string; data: string }) {
    const q = input.trim();
    if (!q && !audio) return;
    say({ from: "user", text: audio ? "🎤 Nota de voz…" : q });
    setText("");
    setBusy(true);
    try {
      // Siempre se intenta primero con la IA; solo si el servidor confirma que no hay IA se omite.
      if (status?.ai !== false || aiFailRef.current !== "sin_ia") {
        const ok = await askAI(q, audio);
        if (ok) return;
      }
      if (audio) {
        say({ from: "bot", text: "No pude escuchar la nota de voz ahora. Escríbemelo, por favor." });
        return;
      }
      await basic(q);
    } finally {
      setBusy(false);
    }
  }

  async function recordAudio() {
    if (mediaRef.current?.state === "recording") {
      mediaRef.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setListening(false);
        const mime = (rec.mimeType || type || "audio/webm").split(";")[0];
        const blob = new Blob(chunks, { type: mime });
        if (blob.size < 1000) return;
        if (blob.size > 4_000_000) {
          say({ from: "bot", text: "La nota de voz es muy larga. Intenta con algo más corto." });
          return;
        }
        void handle("", { mimeType: mime, data: await blobToBase64(blob) });
      };
      mediaRef.current = rec;
      rec.start();
      setListening(true);
      play("tap");
      setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 30000);
    } catch {
      say({ from: "bot", text: "Necesito permiso para usar el micrófono. Actívalo en el navegador." });
    }
  }

  function toggleMic() {
    const Speech = getSpeech();
    if (!Speech) {
      if (status?.voice && typeof MediaRecorder !== "undefined") {
        void recordAudio();
        return;
      }
      say({ from: "bot", text: "Tu navegador no permite dictar aquí. Toca el micrófono 🎤 del teclado del celular para dictar igual." });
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
            <div style={{ fontSize: 12, color: C.textMuted }}>
              {status === null ? "Conectando…" : status.ai ? "Con IA · entiende lo que le digas" : "Modo básico · órdenes simples"}
            </div>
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
          {busy && (
            <div style={{ alignSelf: "flex-start", fontSize: 13, color: C.textMuted, padding: "6px 4px" }} className="ala-pulse">
              Pensando…
            </div>
          )}
          <div ref={endRef} />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handle(text);
          }}
          style={{ display: "flex", gap: 8, padding: "10px 12px calc(10px + env(safe-area-inset-bottom))", borderTop: `1px solid ${C.border}` }}
        >
          <button type="button" onClick={toggleMic} aria-label={listening ? "Detener" : "Hablar"} className={listening ? "ala-mic is-on" : "ala-mic"} disabled={busy}>
            {listening ? "■" : "🎤"}
          </button>
          <input
            className="ala-input"
            style={{ flex: 1, borderRadius: 999 }}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={listening ? "Te escucho… toca ■ para terminar" : "Escribe lo que necesites…"}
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
