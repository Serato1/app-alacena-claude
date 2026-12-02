import Anthropic from "@anthropic-ai/sdk";
import { json, readJson } from "../server/stores.js";
import { guard } from "../server/auth.js";

// POST /api/reconocer  { imageDataUrl: "data:image/jpeg;base64,..." } -> { name?, barcode?, error? }
// Usa ANTHROPIC_API_KEY: en Netlify la inyecta AI Gateway automáticamente; en Vercel se agrega a mano.
const SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Nombre corto del producto en español de Chile, con marca y formato si se ven. Vacío si no es un producto." },
    barcode: { type: "string", description: "Dígitos del código de barras si se leen completos; si no, vacío." },
  },
  required: ["name", "barcode"],
  additionalProperties: false,
} as const;

export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "reconocer", 10, 200);
  if (typeof allowed !== "string") return allowed;
  if (!process.env.ANTHROPIC_API_KEY) {
    return json({ error: "El reconocimiento por foto no está configurado. Escanea el código de barras o escribe el nombre." });
  }
  const body = await readJson<{ imageDataUrl?: unknown }>(req, 4_000_000);
  const url = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
  const m = url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return json({ error: "Imagen inválida." }, 400);

  try {
    const client = new Anthropic();
    const mediaType = m[1] as "image/jpeg" | "image/png" | "image/webp";
    const prompt =
      'Identifica el producto de supermercado de esta foto para agregarlo a una lista de compras. Responde con su nombre corto (ej: "Leche entera Colun 1 L") y el código de barras si se lee completo.';
    const content = () => [
      { type: "image" as const, source: { type: "base64" as const, media_type: mediaType, data: m[2] } },
      { type: "text" as const, text: prompt },
    ];
    const outputConfig = { effort: "low" as const, format: { type: "json_schema" as const, schema: SCHEMA } };
    // En Netlify AI Gateway (ANTHROPIC_BASE_URL inyectada) no pasan cabeceras beta: se usa la llamada estándar.
    // Con una clave propia de Anthropic se activa además el respaldo automático ante rechazos.
    const response = process.env.ANTHROPIC_BASE_URL
      ? await client.messages.create({ model: "claude-opus-5-5", max_tokens: 2000, output_config: outputConfig, messages: [{ role: "user", content: content() }] })
      : await client.beta.messages.create({
          model: "claude-opus-5-5",
          max_tokens: 2000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: outputConfig,
          messages: [{ role: "user", content: content() }],
        });
    if (response.stop_reason === "refusal") return json({ error: "No pudimos reconocer esta foto." });
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return json({ error: "No reconocimos el producto, intenta otra foto" });
    const parsed = JSON.parse(text.text) as { name?: string; barcode?: string };
    const name = (parsed.name ?? "").trim().slice(0, 100);
    const barcode = (parsed.barcode ?? "").replace(/\D/g, "");
    if (!name && !barcode) return json({ error: "No reconocimos el producto, intenta otra foto" });
    return json({ name: name || undefined, barcode: barcode.length >= 8 ? barcode : undefined });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Hay muchas fotos en proceso. Intenta en un minuto." });
    if (e instanceof Anthropic.APIError) return json({ error: "El servicio de reconocimiento no respondió. Intenta de nuevo." });
    return json({ error: "No pudimos procesar la foto." });
  }
}
