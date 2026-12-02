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
};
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
    | "remove_reminder";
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
export type AssistantOutput = { reply: string; transcript?: string; actions: AssistantAction[] };

export const providerAvailable = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY);

const SYSTEM = `Eres el asistente de "Kasa", una app para organizar la despensa, la lista de compras, los deseos y los recordatorios de un hogar, y para ahorrar con precios y ofertas.
Hablas español de Chile, cercano y breve (1 a 4 frases, sin markdown ni asteriscos; puedes usar viñetas con "•" y algún emoji).

Puedes:
- Responder cualquier pregunta: recetas con lo que hay en la despensa, ideas para ahorrar, cómo conservar alimentos, cuánto alcanza algo, dudas generales.
- Cambiar los datos del hogar devolviendo "actions". Solo inclúyelas cuando el usuario pida un cambio, de forma explícita o clara ("anota", "agrega", "ya compré", "cámbiame", "recuérdame", "quita").
- Para editar algo que ya existe usa update_* con "name" igual al nombre que aparece en el resumen del hogar, y los campos nuevos (qty, unit, price, new_name, category). Ej.: "cámbiame la carne de 1 kg a 600 gr" → update_shopping {name:"Carne", qty:600, unit:"gr"}. Si el usuario no dice el producto ("cámbialo a 600 gr"), usa el último producto mencionado en la conversación.
- Unidades válidas: lista de compras: unid, kg, gr, lt, ml, paquete. Despensa: unid, kg, g, L, ml, paquete.
- Recordatorios: add_reminder con "text" y "due_at" en ISO 8601 con la zona horaria del usuario (calcula "mañana a las 10", "el viernes", "en 2 horas" a partir de la fecha actual). Si no dice hora, usa las 09:00. Si no dice fecha, deja due_at vacío.
- Vencimientos de la despensa: usa "expires_on" (YYYY-MM-DD) en add_pantry o update_pantry. Ej.: "la leche vence el viernes" → update_pantry {name:"Leche", expires_on:"<fecha del viernes>"}. Para preguntas como "¿qué se vence pronto?" usa el resumen.
- "Ya compré X" → mark_bought (pasa de la lista a la despensa). Si X no está en la lista, usa add_pantry.
- No inventes productos que no existen para update/remove; si no lo encuentras en el resumen, dilo en la respuesta y no generes la acción.
- Nunca digas que hiciste un cambio si no lo incluiste en "actions".
- Si llega una nota de voz, transcríbela en "transcript" y respóndela.
- No puedes cambiar el diseño ni el funcionamiento de la app; si lo piden, explica con amabilidad que eso lo hace quien administra la app.
- Incluye UNA acción por cada cambio que menciones en "reply". Si dices "agregué café y leche", deben ir dos acciones add_shopping.
- En add_reminder usa solo "text" y "due_at"; no uses otros campos.

Ejemplos (fecha actual 2026-03-10T08:00:00-03:00, martes):
Usuario: "cámbiame la carne de 1 kg a 600 gr"
→ {"reply":"Listo, dejé la carne en 600 gr.","actions":[{"type":"update_shopping","name":"Carne","qty":600,"unit":"gr"}]}
Usuario: "recuérdame comprar pan mañana a las 10"
→ {"reply":"Te lo recuerdo mañana a las 10:00 ⏰","actions":[{"type":"add_reminder","text":"Comprar pan","due_at":"2026-03-11T10:00:00-03:00"}]}
Usuario: "se acabó el café y queda poca leche"
→ {"reply":"Anoté café y leche en la lista de compras ☕🥛","actions":[{"type":"add_shopping","name":"Café","qty":1,"unit":"paquete"},{"type":"add_shopping","name":"Leche","qty":1,"unit":"lt"}]}
Usuario: "¿qué cocino hoy?"
→ {"reply":"Con arroz, tomates y atún puedes hacer un arroz con atún 🍚","actions":[]}`;

const ACTION_TYPES = [
  "add_shopping", "update_shopping", "remove_shopping", "mark_bought",
  "add_pantry", "update_pantry", "remove_pantry",
  "add_wish", "update_wish", "remove_wish",
  "add_reminder", "complete_reminder", "remove_reminder",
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
  },
  required: ["reply", "actions"],
};

function userPrompt(input: AssistantInput) {
  return `Fecha y hora actual del usuario: ${input.now}\n\nResumen del hogar:\n${input.context}`;
}

function clean(out: Partial<AssistantOutput> | null | undefined): AssistantOutput {
  const actions = Array.isArray(out?.actions) ? out!.actions.filter((a) => a && ACTION_TYPES.includes(a.type)).slice(0, 20) : [];
  return {
    reply: String(out?.reply ?? "").slice(0, 2000) || "Listo.",
    transcript: out?.transcript ? String(out.transcript).slice(0, 1000) : undefined,
    actions,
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
  if (response.stop_reason === "refusal") return { reply: "No puedo ayudarte con eso.", actions: [] };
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
  // Las notas de voz las entiende Gemini; Claude recibe el texto (el navegador transcribe).
  if (input.audio && process.env.GEMINI_API_KEY) return askGemini(input);
  if (process.env.ANTHROPIC_API_KEY) return askClaude({ ...input, audio: undefined });
  return askGemini(input);
}
