import { useEffect, useRef, useState } from "react";
import { C, guessCategory, money, type AlacenaData } from "../lib/alacena";
import type { Actions } from "../lib/useAlacena";
import { HELP, findByName, haveAnswer, parseIntent, suggestions, totalAnswer, type ParsedItem } from "../lib/assistant";
import { buildContext, countryLabel, describeAction, localNowISO, runActions, runUndo, type AIAction, type UndoOp } from "../lib/aiActions";
import { fetchOffers, isForYou, offerInterests } from "./Ofertas";
import { relevance } from "../../shared/text";
import { classify } from "../../shared/interests";
import { unitPrice } from "../../shared/units";
import { authHeaders, buscarPrecios, compararSupermercados, type Quote } from "../lib/api";
import { useHouseholdId } from "../auth/household";
import { computeHabits } from "../lib/habits";
import { analyze } from "../lib/tracking";
import { daysUntil } from "../lib/alacena";
import { activeCountry } from "../lib/country";
import { FollowButton, trackFromQuote } from "./Seguimiento";
import { play, vibrate } from "../lib/sound";

type Msg = {
  from: "user" | "bot";
  text: string;
  chips?: string[];
  undo?: UndoOp[];
  undone?: boolean;
  /** Tarjetas de productos (de una búsqueda de precios) con botones para actuar. */
  cards?: Quote[];
  /** Miniatura de la foto enviada. */
  image?: string;
  /** Cambios que borran algo: esperan confirmación. */
  confirm?: { actions: AIAction[]; reply: string; userText: string; suggestions?: string[]; state?: "ok" | "no" };
  at?: number;
};
type Lookup = { kind: "prices" | "offers" | "compare"; query: string };
type AIOut = { reply: string; transcript?: string; actions: AIAction[]; lookups?: Lookup[]; suggestions?: string[] };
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

/** Resumen del día al abrir el asistente: lo importante del hogar, calculado al instante. */
function dailyBrief(d: AlacenaData, name: string | null): string {
  const h = new Date().getHours();
  const hello = `${h < 12 ? "¡Buenos días" : h < 20 ? "¡Buenas tardes" : "¡Buenas noches"}${name ? `, ${name}` : ""}!`;
  const lines: string[] = [];
  const due = computeHabits(d).due.slice(0, 4).map((x) => x.name);
  if (due.length) lines.push(`🛒 Según tus hábitos, ya toca comprar: ${due.join(", ")}.`);
  const exp = d.pantry.filter((p) => p.qty > 0 && p.expiresOn && (daysUntil(p.expiresOn) ?? 99) <= 2 && (daysUntil(p.expiresOn) ?? -9) >= 0).map((p) => p.name);
  if (exp.length) lines.push(`🥫 Vence pronto: ${exp.slice(0, 3).join(", ")}.`);
  for (const t of d.tracked) {
    const a = analyze(t, d.pricePoints);
    if (a.verdict === "comprar") {
      lines.push(`📉 ${t.name.split(" ").slice(0, 4).join(" ")}: ${a.title.toLowerCase()} (${a.current != null ? money(a.current) : ""}).`);
      break;
    }
  }
  const today = new Date().toDateString();
  const rem = d.reminders.filter((r) => !r.done && r.dueAt && new Date(r.dueAt).toDateString() === today);
  if (rem.length) lines.push(`⏰ Hoy: ${rem.map((r) => r.text).slice(0, 2).join(" · ")}.`);
  if (d.shopping.length) lines.push(`🧾 Tienes ${d.shopping.length} ${d.shopping.length === 1 ? "producto" : "productos"} en la lista.`);
  if (!lines.length) return `${hello} Soy Kasa, el cerebro de tu hogar ✨ Pregúntame precios, ofertas o qué cocinar; mándame una foto de tu boleta o de tu refri, o cuéntame algo para recordarlo.`;
  return `${hello} Esto es lo importante hoy:\n${lines.map((l) => `• ${l}`).join("\n")}\n\n¿En qué te ayudo?`;
}

/** Achica la foto (máx. 1280 px, JPEG) para enviarla rápido a la IA. */
async function compressImage(file: File): Promise<{ mimeType: string; data: string; thumb: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    const draw = (max: number, q: number) => {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", q);
    };
    const full = draw(1280, 0.8);
    return { mimeType: "image/jpeg", data: full.split(",")[1] ?? "", thumb: draw(320, 0.7) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Muestra la respuesta como si se escribiera (rápido; se puede tocar para verla completa). */
function Typewriter({ text, onDone, onStep }: { text: string; onDone: () => void; onStep: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || text.length < 12) {
      setN(text.length);
      onDone();
      return;
    }
    const step = Math.max(2, Math.ceil(text.length / 60));
    const t = window.setInterval(() => {
      setN((x) => {
        const v = Math.min(text.length, x + step);
        if (v >= text.length) {
          window.clearInterval(t);
          window.setTimeout(onDone, 0);
        }
        return v;
      });
      onStep();
    }, 16);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <span onClick={() => setN(text.length)}>
      {text.slice(0, n)}
      {n < text.length && <span className="ala-caret">▍</span>}
    </span>
  );
}

/** Primeras sugerencias según lo que hay en el hogar. */
function openingChips(d: AlacenaData): string[] {
  const chips: string[] = [];
  if (d.shopping.length) chips.push("¿Dónde conviene comprar mi lista?");
  const t = d.tracked[0];
  if (t) chips.push(`¿Conviene comprar ${t.name.split(" ").slice(0, 3).join(" ")}?`);
  chips.push("¿Qué hay en oferta para mí?");
  chips.push("¿Qué cocino hoy?");
  if (chips.length < 4) chips.push("Recuérdame comprar pan mañana");
  return chips.slice(0, 4);
}

export function Assistant({
  data,
  actions,
  onClose,
  initialAsk,
  userName,
}: {
  data: AlacenaData;
  actions: Actions;
  onClose: () => void;
  initialAsk?: string;
  userName?: string | null;
}) {
  const householdId = useHouseholdId();
  const chatKey = `kasa-chat:${householdId}`;
  // La conversación se recuerda en este teléfono; cada día empieza con un resumen nuevo.
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    const brief: Msg = { from: "bot", text: dailyBrief(data, userName ?? null), chips: openingChips(data), at: Date.now() };
    try {
      const saved = JSON.parse(localStorage.getItem(chatKey) ?? "[]") as Msg[];
      if (Array.isArray(saved) && saved.length) {
        const last = saved[saved.length - 1]?.at ?? 0;
        const sameDay = new Date(last).toDateString() === new Date().toDateString();
        return sameDay ? saved : [...saved.slice(-10), brief];
      }
    } catch {
      /* sin historial */
    }
    return [brief];
  });
  const [speakOn, setSpeakOn] = useState(() => {
    try {
      return localStorage.getItem("kasa-voz-respuestas") === "1";
    } catch {
      return false;
    }
  });
  const [typingIdx, setTypingIdx] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("Pensando…");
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
    // Pregunta que viene de una sugerencia de Inicio: se envía al abrir.
    if (initialAsk) window.setTimeout(() => void handleRef.current(initialAsk), 50);
    void authHeaders()
      .then((h) => fetch("/api/asistente", { headers: h }))
      .then((r) => (r.ok ? r.json() : { ai: false, voice: false }))
      .then((j: AIStatus) => setStatus(j ?? { ai: false, voice: false }))
      .catch(() => setStatus({ ai: false, voice: false }));
    return () => {
      recRef.current?.stop();
      if (mediaRef.current?.state === "recording") mediaRef.current.stop();
    };
  }, []);

  const say = (m: Msg) => {
    if (m.from === "bot") {
      setTypingIdx(msgsRef.current.length);
      if (speakOnRef.current) speak(m.text);
    }
    setMsgs((x) => [...x, { ...m, at: Date.now() }]);
  };
  const speakOnRef = useRef(speakOn);
  speakOnRef.current = speakOn;

  // Guarda la conversación (sin fotos) para retomarla después.
  useEffect(() => {
    try {
      localStorage.setItem(chatKey, JSON.stringify(msgs.slice(-40).map((m) => ({ ...m, image: undefined, confirm: m.confirm ? { ...m.confirm, state: m.confirm.state ?? "no" } : undefined }))));
    } catch {
      /* sin almacenamiento */
    }
  }, [msgs, chatKey]);

  /** Lee la respuesta en voz alta (útil en el súper, con las manos ocupadas). */
  function speak(t: string) {
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      synth.cancel();
      const clean = t
        .replace(/\p{Extended_Pictographic}/gu, "")
        .replace(/•/g, ",")
        .replace(/\n+/g, ". ")
        .slice(0, 600);
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = activeCountry().locale;
      u.rate = 1.05;
      synth.speak(u);
    } catch {
      /* el teléfono no permite voz */
    }
  }

  // ------------------------------------------------ Con IA
  // Motivo por el que la IA no respondió la última vez (para explicarlo en modo básico).
  const aiFailRef = useRef<"sin_ia" | "red" | "sesion" | "limite" | "error" | null>(null);

  /** Una vuelta al servidor de IA. Devuelve la respuesta, o null si no se pudo (y por qué en aiFailRef). */
  async function callAI(
    history: Array<{ role: string; text: string }>,
    audio?: { mimeType: string; data: string },
    lookupResults?: string,
    image?: { mimeType: string; data: string },
  ): Promise<AIOut | null> {
    let res: Response;
    try {
      res = await fetch("/api/asistente", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({
          messages: history,
          context: `Nombre de quien habla: ${userName || "(sin nombre)"}\n${buildContext(dataRef.current)}`,
          now: localNowISO(),
          audio,
          image,
          country: countryLabel(),
          lookupResults,
        }),
      });
    } catch {
      aiFailRef.current = "red";
      return null;
    }
    if (res.status === 501) {
      aiFailRef.current = "sin_ia";
      setStatus({ ai: false, voice: false });
      return null;
    }
    if (res.status === 401) {
      aiFailRef.current = "sesion";
      return null;
    }
    if (res.status === 429) {
      aiFailRef.current = "limite";
      say({ from: "bot", text: "Usé mucho la IA en poco rato 😅 Espera un minuto. Mientras tanto te respondo en modo básico." });
      return null;
    }
    if (!res.ok) {
      aiFailRef.current = "error";
      return null;
    }
    aiFailRef.current = null;
    if (status?.ai !== true) setStatus({ ai: true, voice: true });
    return (await res.json()) as AIOut;
  }

  /** Consulta datos reales que pidió la IA (precios en vivo y ofertas) y los resume en texto. */
  async function runLookups(list: Lookup[], cards: Quote[]): Promise<string> {
    const parts = await Promise.all(
      list.map(async (l) => {
        if (l.kind === "compare") {
          setBusyText("🧾 Comparando tu lista en los supermercados…");
          const items = dataRef.current.shopping.map((i) => ({ name: i.name, qty: i.qty }));
          if (!items.length) return "La lista de compras está vacía.";
          const r = await compararSupermercados({ items, comuna: null, store: null, sucursal: null, force: false }).catch(() => null);
          if (!r || !r.stores.length) return "No se pudo comparar la lista ahora.";
          const lines = r.stores.slice(0, 5).map((st) => `• ${st.store}: ${money(st.totalWithFallback)} (encontró ${st.found} de ${items.length}; más barato en ${st.cheapestCount})`);
          return `Comparación de la lista (${items.length} productos):\n${lines.join("\n")}\nRecomendado: ${r.recommended ?? "-"}; ahorro posible: ${money(r.savings)}.`;
        }
        if (l.kind === "prices") {
          setBusyText(`🔎 Buscando precios de “${l.query}”…`);
          const r = await buscarPrecios(l.query).catch(() => null);
          cards.push(...(r?.quotes ?? []).slice(0, 4));
          const lines = (r?.quotes ?? []).slice(0, 8).map((x) => {
            const up = unitPrice(x.price, x.productName);
            return `• ${x.store}: ${x.productName} — ${money(x.price)}${up ? ` (${up.label})` : ""}${x.listPrice ? ` (antes ${money(x.listPrice)}, en oferta)` : ""}${x.promo ? ` [${x.promo}]` : ""}`;
          });
          return `Precios en vivo de “${l.query}” (ordenados del más conveniente al menos):\n${lines.length ? lines.join("\n") : r?.error ?? "Sin resultados."}`;
        }
        setBusyText(l.query ? `🔥 Buscando ofertas de “${l.query}”…` : "🔥 Revisando las ofertas de hoy…");
        const r = await fetchOffers(dataRef.current.interests).catch(() => null);
        const all = r?.offers ?? [];
        const q = l.query.trim();
        const qi = q ? classify(q) : [];
        const picked = (q
          ? all.filter((o) => relevance(q, `${o.title} ${o.store ?? ""}`) >= 0.5 || offerInterests(o).some((i) => qi.includes(i)))
          : all.filter((o) => isForYou(o, dataRef.current.interests))
        ).slice(0, 8);
        const lines = picked.map(
          (o) => `• ${o.title.split("\n")[0].slice(0, 140)}${o.price ? ` — ${money(o.price)}` : ""}${o.store ? ` en ${o.store}` : ""}${o.oldPrice ? ` (antes ${money(o.oldPrice)})` : ""}${o.pct ? ` -${o.pct}%` : ""}`,
        );
        return `Ofertas actuales${q ? ` de “${q}”` : " para el hogar"}:\n${lines.length ? lines.join("\n") : "No hay ofertas que calcen ahora."}`;
      }),
    );
    return parts.join("\n\n");
  }

  async function askAI(q: string, audio?: { mimeType: string; data: string }, image?: { mimeType: string; data: string }): Promise<boolean> {
    const history = [...msgsRef.current, { from: "user" as const, text: q }]
      .slice(-12)
      .map((m) => ({ role: m.from === "user" ? "user" : "assistant", text: m.text }));
    setBusyText("Pensando…");
    if (image) setBusyText("👀 Mirando la foto…");
    let out = await callAI(history, audio, undefined, image);
    if (!out) return false;
    if (audio && out.transcript) {
      const t = out.transcript;
      setMsgs((x) => {
        const copy = [...x];
        for (let i = copy.length - 1; i >= 0; i--) {
          if (copy[i].from === "user") {
            copy[i] = { ...copy[i], text: `🎤 ${t}` };
            break;
          }
        }
        return copy;
      });
      history[history.length - 1] = { role: "user", text: t };
    }
    // Modo agente: si la IA pide datos reales, se consultan en vivo y se le devuelven para la respuesta final.
    const cards: Quote[] = [];
    if (out.lookups?.length) {
      const results = await runLookups(out.lookups, cards);
      setBusyText("✍️ Preparando la respuesta…");
      const final = await callAI(history, undefined, results);
      if (!final) {
        say({ from: "bot", text: `Esto encontré:\n\n${results}` });
        return true;
      }
      out = { ...final, transcript: out.transcript };
    }
    const userText = out.transcript || q;
    // Si la IA quiere borrar algo, primero se confirma.
    const destructive = (out.actions ?? []).filter((a) => /^remove_/.test(a.type) || a.type === "forget");
    if (destructive.length) {
      say({
        from: "bot",
        text: `Antes de hacerlo, confirma por favor:\n${(out.actions ?? [])
          .map((a) => describeAction(a).replace("Quitado de", "Quitar de").replace("Olvidado:", "Olvidar:").replace("Recordatorio borrado:", "Borrar recordatorio:"))
          .filter(Boolean)
          .join("\n")}`,
        confirm: { actions: out.actions, reply: out.reply, userText, suggestions: out.suggestions },
      });
      return true;
    }
    await applyAndSay(out.actions ?? [], out.reply, userText, out.suggestions, cards);
    return true;
  }

  /** Ejecuta los cambios y muestra la respuesta con lo que se hizo. */
  async function applyAndSay(acts: AIAction[], reply: string, userText: string, suggestions?: string[], cards: Quote[] = []) {
    const out = { actions: acts, reply, suggestions };
    const undo: UndoOp[] = [];
    const problems = out.actions?.length ? await runActions(out.actions, dataRef.current, actions, userText, undo) : [];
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
      chips: out.suggestions?.length ? out.suggestions : undefined,
      undo: undo.length ? undo : undefined,
      cards: cards.length ? cards : undefined,
    });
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

  const handleRef = useRef<(q: string) => Promise<void>>(async () => undefined);
  async function handle(input: string, audio?: { mimeType: string; data: string }, image?: { mimeType: string; data: string; thumb: string }) {
    const q = input.trim() || (image ? "Mira esta foto y ayúdame" : "");
    if (!q && !audio) return;
    say({ from: "user", text: audio ? "🎤 Nota de voz…" : image ? `📷 ${input.trim() || "Foto"}` : q, image: image?.thumb });
    setText("");
    setBusy(true);
    try {
      // Siempre se intenta primero con la IA; solo si el servidor confirma que no hay IA se omite.
      if (status?.ai !== false || aiFailRef.current !== "sin_ia") {
        const ok = await askAI(q, audio, image ? { mimeType: image.mimeType, data: image.data } : undefined);
        if (ok) return;
      }
      if (image) {
        say({ from: "bot", text: "No pude revisar la foto ahora. Intenta de nuevo en un momento." });
        return;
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

  handleRef.current = (q: string) => handle(q);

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
          <button
            onClick={() => {
              const v = !speakOn;
              setSpeakOn(v);
              try {
                localStorage.setItem("kasa-voz-respuestas", v ? "1" : "0");
              } catch {
                /* sin almacenamiento */
              }
              if (!v) window.speechSynthesis?.cancel();
              play("tap");
            }}
            aria-label={speakOn ? "No leer respuestas en voz alta" : "Leer respuestas en voz alta"}
            title={speakOn ? "Respuestas en voz alta: activado" : "Leer respuestas en voz alta"}
            className="ala-icon-btn"
            style={{ opacity: speakOn ? 1 : 0.6 }}
          >
            {speakOn ? "🔊" : "🔈"}
          </button>
          <button
            onClick={() => {
              play("tap");
              window.speechSynthesis?.cancel();
              setMsgs([{ from: "bot", text: dailyBrief(dataRef.current, userName ?? null), chips: openingChips(dataRef.current), at: Date.now() }]);
            }}
            aria-label="Nueva conversación"
            title="Nueva conversación"
            className="ala-icon-btn"
          >
            🧹
          </button>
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
                {m.image && <img src={m.image} alt="Foto enviada" style={{ display: "block", maxWidth: 180, borderRadius: 12, marginBottom: 6 }} />}
                {m.from === "bot" && i === typingIdx ? <Typewriter text={m.text} onDone={() => setTypingIdx(null)} onStep={() => endRef.current?.scrollIntoView({ block: "end" })} /> : m.text}
              </div>
              {m.cards && (
                <div className="ala-chat-cards">
                  {m.cards.map((c, k) => (
                    <div key={k} className="ala-chat-card">
                      <div style={{ fontSize: 11, fontWeight: 800, color: C.textMuted }}>{c.store}</div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.3, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{c.productName}</div>
                      <div style={{ fontSize: 15, fontWeight: 800, margin: "4px 0 6px" }}>
                        {money(c.price)} {c.listPrice ? <s style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>{money(c.listPrice)}</s> : null}
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          className="ala-chip"
                          onClick={() => {
                            play("add");
                            void actions.addShopping(c.productName, 1, "unid", c.price, guessCategory(c.productName).shopping);
                            say({ from: "bot", text: `🛒 Agregué ${c.productName} (${c.store}, ${money(c.price)}) a la lista.` });
                          }}
                        >
                          + Lista
                        </button>
                        <FollowButton data={data} actions={actions} input={trackFromQuote(c, c.productName)} compact />
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {m.confirm && (
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  {m.confirm.state ? (
                    <span style={{ fontSize: 12, color: C.textMuted }}>{m.confirm.state === "ok" ? "✅ Confirmado" : "Cancelado"}</span>
                  ) : (
                    <>
                      <button
                        className="ala-chip"
                        style={{ background: C.redSoft, color: C.red }}
                        disabled={busy}
                        onClick={async () => {
                          const cf = m.confirm!;
                          setMsgs((x) => x.map((y, k) => (k === i ? { ...y, confirm: { ...cf, state: "ok" } } : y)));
                          setBusy(true);
                          try {
                            await applyAndSay(cf.actions, cf.reply, cf.userText, cf.suggestions);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Sí, hazlo
                      </button>
                      <button
                        className="ala-chip"
                        disabled={busy}
                        onClick={() => {
                          setMsgs((x) => x.map((y, k) => (k === i ? { ...y, confirm: { ...y.confirm!, state: "no" } } : y)));
                          say({ from: "bot", text: "Listo, no borré nada 👍" });
                        }}
                      >
                        No
                      </button>
                    </>
                  )}
                </div>
              )}
              {m.undo && (
                <button
                  className="ala-chip"
                  disabled={busy || m.undone}
                  onClick={async () => {
                    play("tap");
                    const n = await runUndo(m.undo!, dataRef.current, actions);
                    setMsgs((x) => x.map((y, k) => (k === i ? { ...y, undone: true } : y)));
                    say({ from: "bot", text: n ? "Listo, lo deshice ↩️" : "No encontré qué deshacer (quizás ya se cambió)." });
                  }}
                  style={{ marginTop: 6, opacity: m.undone ? 0.5 : 1 }}
                >
                  {m.undone ? "Deshecho" : "↩️ Deshacer"}
                </button>
              )}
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
              {busyText}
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
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const img = await compressImage(f);
                void handle(text, undefined, img);
              } catch {
                say({ from: "bot", text: "No pude abrir esa foto. Prueba con otra." });
              }
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()} aria-label="Enviar una foto (boleta, refrigerador o producto)" title="Foto: boleta, refri o producto" className="ala-mic" disabled={busy}>
            📷
          </button>
          <input
            className="ala-input"
            style={{ flex: 1, borderRadius: 999 }}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={listening ? "Te escucho… toca ■ para terminar" : "Pregunta, pide o manda una foto…"}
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
