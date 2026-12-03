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
  image?: { mimeType: string; data: string }; // foto opcional (boleta, refrigerador, producto) para el último mensaje
  country?: string; // país del usuario, ej. "Chile (CLP)"
  /** Resultados de consultas pedidas en la vuelta anterior (precios, ofertas). Si vienen, la respuesta es final. */
  lookupResults?: string;
};
export type Lookup = { kind: "prices" | "offers" | "compare"; query: string };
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
    | "refill_pet"
    | "remember"
    | "forget";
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
Eres el "cerebro" del hogar: proactivo, concreto y cálido. No das respuestas genéricas: usas los datos reales del hogar (despensa, lista, hábitos, gastos, memoria, precios seguidos) y propones el siguiente paso útil. Si algo se puede hacer con una acción, ofrécelo o hazlo.
Hablas español neutro latinoamericano, cercano y breve (1 a 5 frases; para recetas o planes puedes usar más, con viñetas "•"; sin markdown ni asteriscos; algún emoji). Usa la moneda del país del usuario. Llama a la persona por su nombre si lo sabes.

Puedes:
- Responder cualquier pregunta: recetas con lo que hay en la despensa, ideas para ahorrar, cómo conservar alimentos, cuánto alcanza algo, si conviene comprar algo que se sigue, dudas generales.
- CONSULTAR DATOS REALES con "lookups" cuando la pregunta necesite precios u ofertas actuales (no los inventes nunca):
  • {"kind":"prices","query":"leche entera 1 l"} → precios en vivo de los supermercados del país del usuario.
  • {"kind":"offers","query":"notebook"} → ofertas actuales que calzan (usa una palabra general; para "¿qué hay en oferta?" usa query "").
  Si pides lookups, deja "reply" como una frase corta tipo "Busco los precios…" y NO incluyas actions; el sistema te devolverá los datos y responderás de nuevo. Máximo 3 lookups.
  • {"kind":"compare","query":""} → compara TODA la lista de compras entre supermercados (total en cada uno y dónde conviene). Úsalo para "¿dónde compro mi lista?", "¿dónde me sale más barato todo?".
- MEMORIA DEL HOGAR: cuando el usuario cuente algo duradero sobre su hogar (dieta, alergias, marcas o supermercados preferidos, presupuesto, cuántos son, mascotas, gustos) guárdalo con remember {text:"<dato breve en tercera persona>"} y dilo ("Lo recordaré"). Si pide olvidar algo, usa forget {text:"<el dato a olvidar>"}. Usa siempre la sección "Memoria del hogar" del resumen para personalizar: vegetariano = sin carne, pollo ni pescado (tampoco atún ni mariscos); vegano = además sin huevos, lácteos ni miel; respeta alergias siempre (ni trazas). Si un producto de la despensa no calza con la memoria, no lo uses en recetas.
- FOTOS: si llega una foto:
  • Boleta o comprobante de compra → identifica cada producto con su cantidad y precio UNITARIO; usa mark_bought para TODOS (con qty, unit y price), estén o no en la lista: la app los registra en la despensa y en los gastos. Resume el total.
  • Refrigerador, despensa o ingredientes → di qué ves y propone 2 o 3 recetas con eso; ofrece anotar lo que falte.
  • Un producto → dile qué es, en qué categoría va y ofrece agregarlo a la lista o seguir su precio.
- PLANES: "plan de comidas de la semana", "qué cocino estos días" → propone un plan corto usando primero lo que vence pronto y lo que hay en la despensa, y agrega a la lista solo lo que falta (add_shopping), según la memoria del hogar.
- GASTOS: para "¿cuánto he gastado?" usa la sección "Gastos" del resumen; da el total, las categorías principales y una idea concreta para ahorrar.
- ANÁLISIS Y PLAN DE AHORRO: cuando pidan analizar gastos o ahorrar, usa SOLO las cifras del resumen "Gastos" (no inventes montos). Estructura breve: 1) cuánto y en qué se fue (top categorías y % de gustos vs necesario); 2) gastos hormiga con su costo al año; 3) cuánto ahorraron y cuánto podrían ahorrar, con 3 acciones concretas y su monto (cambiar de súper, comprar en formato grande, reducir antojos, aprovechar ofertas de productos que compran); 4) si hay presupuesto, si van bien y cuánto pueden gastar por día. Tono positivo, sin culpar. Ofrece como suggestions acciones útiles (ej. "Sigue el precio de la leche", "Arma una lista económica").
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
Usuario: "en mi casa somos vegetarianos"
→ {"reply":"¡Anotado! Lo recordaré para tus recetas y sugerencias 🥦","actions":[{"type":"remember","text":"El hogar es vegetariano"}],"lookups":[],"suggestions":["¿Qué cocino hoy?","Plan de comidas de la semana"]}
Usuario: "¿dónde me conviene comprar la lista?"
→ {"reply":"Comparo tu lista en los supermercados…","actions":[],"lookups":[{"kind":"compare","query":""}],"suggestions":[]}
Usuario: "registra esta boleta" (foto: LECHE ENTERA 1L x2 2.180 / PAN 1KG 1.990 / TOTAL 4.170)
→ {"reply":"Registré tu compra por $4.170: leche y pan quedaron en la despensa y en tus gastos 🧾","actions":[{"type":"mark_bought","name":"Leche","qty":2,"unit":"lt","price":1090},{"type":"mark_bought","name":"Pan","qty":1,"unit":"kg","price":1990}],"lookups":[],"suggestions":["¿Cuánto he gastado este mes?"]}
(Memoria: "El hogar es vegetariano"; despensa con arroz, tomates y atún) Usuario: "plan de comidas para 2 días"
→ {"reply":"Plan vegetariano 🥦\n• Día 1: Arroz con tomates salteados\n• Día 2: Tortilla de verduras con ensalada\nAnoté lo que falta.","actions":[{"type":"add_shopping","name":"Zapallo italiano","qty":1,"unit":"unid"}],"lookups":[],"suggestions":["Dame la receta del día 1"]}
(Nunca menciones ni uses ingredientes que la memoria excluye, ni siquiera para decir que los omites.)
Usuario: "¿qué cocino hoy?"
→ {"reply":"Con arroz, tomates y atún puedes hacer un arroz con atún 🍚","actions":[],"lookups":[],"suggestions":["Dame la receta paso a paso","Anota lo que falta"]}`;

const ACTION_TYPES = [
  "add_shopping", "update_shopping", "remove_shopping", "mark_bought",
  "add_pantry", "update_pantry", "remove_pantry",
  "add_wish", "update_wish", "remove_wish",
  "add_reminder", "complete_reminder", "remove_reminder",
  "track_price", "use_portion", "feed_pet", "refill_pet", "remember", "forget",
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
          price: { type: "number", description: "Precio unitario en la moneda del usuario. OBLIGATORIO en mark_bought cuando viene de una boleta (precio de la línea dividido por la cantidad)." },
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
        properties: { kind: { type: "string", enum: ["prices", "offers", "compare"] }, query: { type: "string" } },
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
          .filter((l) => l && (l.kind === "prices" || l.kind === "offers" || l.kind === "compare"))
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
// Primero un modelo más inteligente (con poco tiempo de espera); si está saturado, el rápido.
const SMART_MODELS = ["gemini-3.8-flash"];
const FAST_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
const GEMINI_MODELS = () => [process.env.GEMINI_MODEL, ...SMART_MODELS, ...FAST_MODELS].filter((m): m is string => !!m);
// Si un modelo falló hace poco (saturado o lento), se salta un rato para no hacer esperar a nadie.
const skipUntil = new Map<string, number>();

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
      if (input.image) parts.push({ inlineData: { mimeType: input.image.mimeType, data: input.image.data } });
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
  let attempt = 0;
  for (const model of [...new Set(GEMINI_MODELS())]) {
    if ((skipUntil.get(model) ?? 0) > Date.now()) continue;
    attempt++;
    const remaining = 24_000 - (Date.now() - started);
    if (remaining < 3000) break;
    const smart = SMART_MODELS.includes(model);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(smart ? 8_000 : 14_000, remaining));
    const markBad = () => smart && skipUntil.set(model, Date.now() + 10 * 60 * 1000);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
        body,
      });
      if (res.status === 429) {
        markBad();
        lastError = Object.assign(new Error("limite"), { code: "rate" });
        continue;
      }
      if (!res.ok) {
        markBad();
        lastError = new Error(`Gemini ${model} ${res.status}: ${(await res.text()).slice(0, 200)}`);
        continue;
      }
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
      const text = json.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
      return clean(text ? JSON.parse(text) : null);
    } catch (e) {
      markBad();
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }
  // Si todos estaban saturados (picos de demanda breves), un último intento con el modelo rápido.
  if (Date.now() - started < 18_000 && !(lastError as { code?: string } | null)?.code) {
    await new Promise((r) => setTimeout(r, 900));
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8_000);
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${FAST_MODELS[0]}:generateContent`, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
        body,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
        const text = json.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
        if (text) return clean(JSON.parse(text));
      }
    } catch {
      /* se informa el error original */
    }
  }
  void attempt;
  throw lastError ?? new Error("Gemini sin respuesta");
}

// ---------------------------------------------------------------- Lectura de boletas
type ReceiptLine = { name: string; qty: number; line_total: number };

/** Lectura especializada de una foto: si es una boleta, devuelve sus productos con precio. */
async function readReceipt(image: { mimeType: string; data: string }): Promise<ReceiptLine[]> {
  if (!process.env.GEMINI_API_KEY) return [];
  const schema = {
    type: "object",
    properties: {
      is_receipt: { type: "boolean" },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: { name: { type: "string" }, qty: { type: "number" }, line_total: { type: "number" } },
          required: ["name", "line_total"],
        },
      },
    },
    required: ["is_receipt", "items"],
  };
  for (const model of FAST_MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        signal: AbortSignal.timeout(9000),
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: "Si la imagen es una boleta o recibo de compra, lista cada producto con su cantidad (qty, 1 si no aparece) y el precio total de esa línea (line_total, número sin puntos ni símbolos). No incluyas el total general, descuentos ni impuestos. Si no es una boleta, is_receipt=false." },
                { inlineData: image },
              ],
            },
          ],
          generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: schema },
        }),
      });
      if (!res.ok) continue;
      const j = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const out = JSON.parse(j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") || "{}") as { is_receipt?: boolean; items?: ReceiptLine[] };
      if (!out.is_receipt) return [];
      return (out.items ?? []).filter((x) => x && x.name && Number(x.line_total) > 0).slice(0, 60);
    } catch {
      /* siguiente modelo */
    }
  }
  return [];
}

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(" ")
    .filter((w) => w.length > 2);

/** Completa el precio unitario de las compras con lo leído en la boleta. */
function fillReceiptPrices(out: AssistantOutput, lines: ReceiptLine[]) {
  if (!lines.length) return;
  for (const a of out.actions) {
    if ((a.type !== "mark_bought" && a.type !== "add_pantry") || (a.price && a.price > 0) || !a.name) continue;
    const words = norm(a.name);
    let best: { line: ReceiptLine; score: number } | null = null;
    for (const line of lines) {
      const lw = norm(line.name);
      const score = words.filter((w) => lw.some((x) => x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4)))).length / Math.max(1, words.length);
      if (score > 0 && (!best || score > best.score)) best = { line, score };
    }
    if (best && best.score >= 0.5) {
      const qty = Number(best.line.qty) > 0 ? Number(best.line.qty) : a.qty && a.qty > 0 && a.qty < 50 ? a.qty : 1;
      a.price = Math.round(Number(best.line.line_total) / qty);
      if (a.type === "add_pantry") a.type = "mark_bought"; // así queda en los gastos
    }
  }
}

export async function askAssistant(input: AssistantInput): Promise<AssistantOutput> {
  const receipt = input.image ? readReceipt(input.image).catch(() => [] as ReceiptLine[]) : Promise.resolve([] as ReceiptLine[]);
  const out = await askProvider(input);
  fillReceiptPrices(out, await receipt);
  // En la vuelta final no se aceptan más consultas.
  if (input.lookupResults) out.lookups = [];
  // Si pide datos, la respuesta aún no es final: no se ejecutan cambios en esta vuelta.
  if (out.lookups.length) out.actions = [];
  return out;
}

async function askProvider(input: AssistantInput): Promise<AssistantOutput> {
  // Las notas de voz las entiende Gemini; Claude recibe el texto (el navegador transcribe).
  if ((input.audio || input.image) && process.env.GEMINI_API_KEY) return askGemini(input);
  if (process.env.ANTHROPIC_API_KEY) return askClaude({ ...input, audio: undefined });
  return askGemini(input);
}
