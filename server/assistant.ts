// Asistente con IA de Kasa.
// Recibe la conversación y un resumen del hogar; devuelve una respuesta y una lista de acciones
// que la app ejecuta con la sesión del usuario (así se respetan las reglas de privacidad del hogar).
// Proveedor: Claude (ANTHROPIC_API_KEY) si existe; si no, Google Gemini (GEMINI_API_KEY, plan gratuito).

import Anthropic from "@anthropic-ai/sdk";

export type ChatTurn = { role: "user" | "assistant"; text: string };
export type AssistantInput = {
  messages: ChatTurn[];
  context: string; // resumen del hogar en texto
  now: string; // fecha y hora local del usuario (ISO con zona)
  audio?: { mimeType: string; data: string }; // nota de voz opcional (base64) para el último mensaje
  country?: string; // país del usuario, ej. "Chile (CLP)"
  /** Resultados de consultas pedidas en la vuelta anterior (precios, ofertas). Si vienen, la respuesta es final. */
  lookupResults?: string;
};
export type Lookup = { kind: "prices" | "offers"; query: string };
export type AssistantAction = {
  type:
    | "add_shopping"
    | "update_shopping"
    | "remove_shopping"
    | "mark_bought"
    | "add_pantry"
    | "update_pantry"
    | "remove_pantry"
    | "add_wish"
    | "update_wish"
    | "remove_wish"
    | "add_reminder"
    | "complete_reminder"
    | "remove_reminder"
    | "track_price"
    | "use_portion"
    | "feed_pet"
    | "refill_pet";
  name?: string; // nombre del producto o del recordatorio existente al que se refiere
  new_name?: string;
  qty?: number;
  unit?: string;
  price?: number;
  category?: string;
  text?: string; // texto del recordatorio
  due_at?: string; // fecha/hora ISO 8601 con zona horaria, para recordatorios
  expires_on?: string; // fecha de vencimiento YYYY-MM-DD (despensa)
};
export type AssistantOutput = { reply: string; transcript?: string; actions: AssistantAction[]; lookups: Lookup[]; suggestions: string[] };

export const providerAvailable = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY);

const SYSTEM = `Eres el asistente de "Kasa", una app para organizar el hogar y ahorrar: despensa, lista de compras, precios de supermercados en vivo, ofertas, seguimiento de precios, mascotas, carnicería, deseos y recordatorios.
Hablas español neutro latinoamericano, cercano y breve (1 a 4 frases, sin markdown ni asteriscos; puedes usar viñetas con "•" y algún emoji). Usa la moneda del país del usuario.

Puedes:
- Responder cualquier pregunta: recetas con lo que hay en la despensa, ideas para ahorrar, cómo conservar alimentos, cuánto alcanza algo, si conviene comprar algo que se sigue, dudas generales.
- CONSULTAR DATOS REALES con "lookups" cuando la pregunta necesite precios u ofertas actuales (no los inventes nunca):
  • {"kind":"prices","query":"leche entera 1 l"} → precios en vivo de los supermercados del país del usuario.
  • {"kind":"offers","query":"notebook"} → ofertas actuales que calzan (usa una palabra general; para "¿qué hay en oferta?" usa query "").
  Si pides lookups, deja "reply" como una frase corta tipo "Busco los precios…" y NO incluyas actions; el sistema te devolverá los datos y responderás de nuevo. Máximo 3 lookups.
- Cambiar los datos del hogar devolviendo "actions". Solo inclúyelas cuando el usuario pida un cambio, de forma explícita o clara ("anota", "agrega", "ya compré", "cámbiame", "recuérdame", "quita", "sigue el precio", "avísame si baja").
- Para editar algo que ya existe usa update_* con "name" igual al nombre que aparece en el resumen del hogar, y los campos nuevos (qty, unit, price, new_name, category). Ej.: "cámbiame la carne de 1 kg a 600 gr" → update_shopping {name:"Carne", qty:600, unit:"gr"}. Si el usuario no dice el producto ("cámbialo a 600 gr"), usa el último producto mencionado en la conversación.
- Unidades válidas: lista de compras: unid, kg, gr, lt, ml, paquete. Despensa: unid, kg, g, L, ml, paquete.
- Recordatorios: add_reminder con "text" y "due_at" en ISO 8601 con la zona horaria del usuario (calcula "mañana a las 10", "el viernes", "en 2 horas" a partir de la fecha actual). Si no dice hora, usa las 09:00. Si no dice fecha, deja due_at vacío.
- Vencimientos de la despensa: usa "expires_on" (YYYY-MM-DD) en add_pantry o update_pantry.
- "Ya compré X" → mark_bought (pasa de la lista a la despensa). Si X no está en la lista, usa add_pantry.
- "Se acabó X" / "no queda X" → update_pantry {name:X, qty:0} (si está en la despensa) y add_shopping X (para comprarlo). No uses remove_pantry salvo que pidan "bórralo" o "quítalo".
- Seguir un precio ("avísame cuando baje la freidora", "sigue el precio del arroz") → track_price {name:"<producto lo más específico posible>"}.
- Carnicería: "usé 2 porciones de posta" → use_portion {name:"Posta", qty:2}.
- Mascotas: "le di comida a Rocky" → feed_pet {name:"Rocky", qty:1} (qty = veces); "compré 15 kilos de comida para Rocky" → refill_pet {name:"Rocky", qty:15000} (qty en gramos).
- Para "¿qué me falta?", "¿qué debería comprar?" o "recomiéndame", usa los "Hábitos de compra" (lo que ya toca según cada cuánto lo compran) y la despensa; propone agregarlo.
- Para "¿conviene comprar X?" usa la sección "Precios que siguen" del resumen (veredicto, mínimo y promedio); si no lo siguen, consulta prices.
- No inventes productos que no existen para update/remove; si no lo encuentras en el resumen, dilo y no generes la acción.
- Nunca digas que hiciste un cambio si no lo incluiste en "actions". Incluye UNA acción por cada cambio que menciones.
- En add_reminder usa solo "text" y "due_at".
- Si llega una nota de voz, transcríbela en "transcript" y respóndela.
- "suggestions": 2 o 3 preguntas o pedidos cortos (máx. 40 letras) que el usuario podría querer hacer a continuación, útiles y concretos según la conversación (ej. "Agrega la más barata a la lista", "Avísame si baja de precio", "¿Qué cocino con esto?").
- No puedes cambiar el diseño de la app; si lo piden, explica con amabilidad que eso lo hace quien administra la app.

Ejemplos (fecha actual 2026-03-10T08:00:00-03:00, martes):
Usuario: "cámbiame la carne de 1 kg a 600 gr"
→ {"reply":"Listo, dejé la carne en 600 gr.","actions":[{"type":"update_shopping","name":"Carne","qty":600,"unit":"gr"}],"lookups":[],"suggestions":["¿Cuánto suma la lista?","¿Dónde está más barata?"]}
Usuario: "recuérdame comprar pan mañana a las 10"
→ {"reply":"Te lo recuerdo mañana a las 10:00 ⏰","actions":[{"type":"add_reminder","text":"Comprar pan","due_at":"2026-03-11T10:00:00-03:00"}],"lookups":[],"suggestions":["Agrega pan a la lista"]}
Usuario: "¿dónde está más barato el aceite?"
→ {"reply":"Busco los precios del aceite…","actions":[],"lookups":[{"kind":"prices","query":"aceite"}],"suggestions":[]}
Usuario: "avísame cuando baje la freidora de aire"
→ {"reply":"Listo, sigo el precio de la freidora de aire y te aviso cuando baje 📉","actions":[{"type":"track_price","name":"Freidora de aire"}],"lookups":[],"suggestions":["¿Hay ofertas de freidoras?"]}
Usuario: "se acabó el café"
→ {"reply":"Anoté café en la lista y lo dejé en 0 en la despensa ☕","actions":[{"type":"update_pantry","name":"Café","qty":0},{"type":"add_shopping","name":"Café","qty":1,"unit":"paquete"}],"lookups":[],"suggestions":["¿Dónde está más barato el café?"]}
Usuario: "¿qué cocino hoy?"
→ {"reply":"Con arroz, tomates y atún puedes hacer un arroz con atún 🍚","actions":[],"lookups":[],"suggestions":["Dame la receta paso a paso","Anota lo que falta"]}`;

const ACTION_TYPES = [
  "add_shopping", "update_shopping", "remove_shopping", "mark_bought",
  "add_pantry", "update_pantry", "remove_pantry",
  "add_wish", "update_wish", "remove_wish",
  "add_reminder", "complete_reminder", "remove_reminder",
  "track_price", "use_portion", "feed_pet", "refill_pet",
];

// Esquema JSON de la respuesta (compatible con Claude y con Gemini).
const SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string", description: "Respuesta para mostrar al usuario" },
    transcript: { type: "string", description: "Transcripción de la nota de voz, si hubo; si no, vacío" },
    actions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ACTION_TYPES },
          name: { type: "string" },
          new_name: { type: "string" },
          qty: { type: "number" },
          unit: { type: "string" },
          price: { type: "number" },
          category: { type: "string" },
          text: { type: "string" },
          due_at: { type: "string" },
          expires_on: { type: "string" },
        },
        required: ["type"],
      },
    },
    lookups: {
      type: "array",
      items: {
        type: "object",
        properties: { kind: { type: "string", enum: ["prices", "offers"] }, query: { type: "string" } },
        required: ["kind", "query"],
      },
    },
    suggestions: { type: "array", items: { type: "string" } },
  },
  required: ["reply", "actions"],
};

function userPrompt(input: AssistantInput) {
  const parts = [`Fecha y hora actual del usuario: ${input.now}`, `País del usuario: ${input.country || "Chile (CLP)"}`, `Resumen del hogar:\n${input.context}`];
  if (input.lookupResults) {
    parts.push(
      `DATOS CONSULTADOS AHORA (reales, úsalos para responder; esta respuesta es la final: no pidas más lookups):\n${input.lookupResults}`,
    );
  }
  return parts.join("\n\n");
}

function clean(out: Partial<AssistantOutput> | null | undefined): AssistantOutput {
  const actions = Array.isArray(out?.actions) ? out!.actions.filter((a) => a && ACTION_TYPES.includes(a.type)).slice(0, 20) : [];
  return {
    reply: String(out?.reply ?? "").slice(0, 2000) || "Listo.",
    transcript: out?.transcript ? String(out.transcript).slice(0, 1000) : undefined,
    actions,
    lookups: Array.isArray(out?.lookups)
      ? out!.lookups
          .filter((l) => l && (l.kind === "prices" || l.kind === "offers"))
          .map((l) => ({ kind: l.kind, query: String(l.query ?? "").slice(0, 80) }))
          .slice(0, 3)
      : [],
    suggestions: Array.isArray(out?.suggestions) ? out!.suggestions.map((x) => String(x).trim().slice(0, 50)).filter(Boolean).slice(0, 3) : [],
  };
}

// ---------------------------------------------------------------- Claude
async function askClaude(input: AssistantInput): Promise<AssistantOutput> {
  const client = new Anthropic();
  const history = input.messages.slice(-12);
  while (history.length > 1 && history[0].role !== "user") history.shift();
  const messages: Anthropic.MessageParam[] = [];
  history.forEach((m, i) => {
    const isLast = i === history.length - 1;
    if (isLast && m.role === "user") {
      const content: Anthropic.ContentBlockParam[] = [{ type: "text", text: `${userPrompt(input)}\n\nMensaje del usuario: ${m.text || "(nota de voz)"}` }];
      messages.push({ role: "user", content });
    } else {
      messages.push({ role: m.role, content: m.text || "…" });
    }
  });
  if (!messages.length || messages[0].role !== "user") messages.unshift({ role: "user", content: userPrompt(input) });
  const response = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    messages,
  });
  if (response.stop_reason === "refusal") return { reply: "No puedo ayudarte con eso.", actions: [], lookups: [], suggestions: [] };
  const block = response.content.find((b) => b.type === "text");
  return clean(block && block.type === "text" ? JSON.parse(block.text) : null);
}

// ---------------------------------------------------------------- Gemini (gratis)
// Modelos rápidos del plan gratuito, en orden de preferencia (si uno está saturado se prueba el siguiente).
const GEMINI_MODELS = () => [process.env.GEMINI_MODEL, "gemini-flash-lite-latest", "gemini-3.5-flash-lite"].filter((m): m is string => !!m);

async function askGemini(input: AssistantInput): Promise<AssistantOutput> {
  // Gemini exige que la conversación comience con el usuario.
  const history = input.messages.slice(-12);
  while (history.length > 1 && history[0].role !== "user") history.shift();
  const contents = history.map((m, i) => {
    const isLast = i === history.length - 1;
    const parts: Array<Record<string, unknown>> = [];
    if (isLast && m.role === "user") {
      parts.push({ text: `${userPrompt(input)}\n\nMensaje del usuario: ${m.text || "(nota de voz adjunta)"}` });
      if (input.audio) parts.push({ inlineData: { mimeType: input.audio.mimeType, data: input.audio.data } });
    } else {
      parts.push({ text: m.text || "…" });
    }
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents,
    generationConfig: { temperature: 0.4, responseMimeType: "application/json", responseSchema: SCHEMA },
  });

  const started = Date.now();
  let lastError: unknown = null;
  for (const model of [...new Set(GEMINI_MODELS())]) {
    const remaining = 24_000 - (Date.now() - started);
    if (remaining < 3000) break;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(14_000, remaining));
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
        body,
      });
      if (res.status === 429) {
        lastError = Object.assign(new Error("limite"), { code: "rate" });
        continue;
      }
      if (!res.ok) {
        lastError = new Error(`Gemini ${model} ${res.status}: ${(await res.text()).slice(0, 200)}`);
        continue;
      }
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
      const text = json.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
      return clean(text ? JSON.parse(text) : null);
    } catch (e) {
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new Error("Gemini sin respuesta");
}

export async function askAssistant(input: AssistantInput): Promise<AssistantOutput> {
  const out = await askProvider(input);
  // En la vuelta final no se aceptan más consultas.
  if (input.lookupResults) out.lookups = [];
  // Si pide datos, la respuesta aún no es final: no se ejecutan cambios en esta vuelta.
  if (out.lookups.length) out.actions = [];
  return out;
}

async function askProvider(input: AssistantInput): Promise<AssistantOutput> {
  // Las notas de voz las entiende Gemini; Claude recibe el texto (el navegador transcribe).
  if (input.audio && process.env.GEMINI_API_KEY) return askGemini(input);
  if (process.env.ANTHROPIC_API_KEY) return askClaude({ ...input, audio: undefined });
  return askGemini(input);
}
