import { json, readJson } from "../server/stores.js";
import { guard } from "../server/auth.js";
import { geminiAvailable, geminiJSON } from "../server/gemini.js";

// POST /api/reconocer  { imageDataUrl: "data:image/jpeg;base64,..." } -> { name?, barcode?, error? }
// Reconoce un producto de supermercado en una foto con Google Gemini (plan gratuito).
const SCHEMA = {
  type: "object",
  properties: {
    is_product: { type: "boolean", description: "true si en la foto hay un producto de supermercado, alimento o artículo del hogar" },
    name: {
      type: "string",
      description:
        'Nombre corto para buscarlo en un supermercado: tipo de producto + marca + formato si se ven (ej: "Leche entera Colun 1 L", "Arroz grado 2 Tucapel 1 kg", "Plátanos"). Sin descripciones largas.',
    },
    generic: { type: "string", description: 'Nombre genérico sin marca (ej: "Leche entera", "Arroz", "Detergente líquido")' },
    barcode: { type: "string", description: "Dígitos del código de barras si se leen COMPLETOS (8 a 14 dígitos); si no, vacío." },
  },
  required: ["is_product", "name", "generic", "barcode"],
};

const PROMPT =
  "Eres un experto en productos de supermercado de Latinoamérica. Mira la foto e identifica el producto principal (el más grande o centrado). " +
  "Lee la marca y el formato del envase si se ven. Si es fruta, verdura u otro producto a granel, da su nombre común. " +
  "Si la foto está borrosa pero se distingue el tipo de producto, igual da el nombre genérico. Si no hay ningún producto, is_product=false.";

/** Reconoce el producto de una foto (base64). */
export async function recognize(mimeType: string, data: string): Promise<{ name?: string; generic?: string; barcode?: string; error?: string }> {
  const out = await geminiJSON<{ is_product?: boolean; name?: string; generic?: string; barcode?: string }>(
    [{ text: PROMPT }, { inlineData: { mimeType, data } }],
    SCHEMA,
    { smart: true, temperature: 0 },
  );
  const barcode = (out.barcode ?? "").replace(/\D/g, "");
  const name = (out.name || out.generic || "").trim().slice(0, 100);
  if (!out.is_product && !barcode) return { error: "No vimos un producto en la foto. Acércate y enfoca la etiqueta." };
  if (!name && !barcode) return { error: "No reconocimos el producto. Prueba con más luz, mostrando la etiqueta de frente." };
  return { name: name || undefined, generic: out.generic?.trim().slice(0, 60) || undefined, barcode: barcode.length >= 8 && barcode.length <= 14 ? barcode : undefined };
}

export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "reconocer", 10, 200);
  if (typeof allowed !== "string") return allowed;
  if (!geminiAvailable()) {
    return json({ error: "El reconocimiento por foto no está activado. Escanea el código de barras o escribe el nombre." });
  }
  const body = await readJson<{ imageDataUrl?: unknown }>(req, 4_000_000);
  const url = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
  const m = url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return json({ error: "Imagen inválida." }, 400);
  try {
    return json(await recognize(m[1], m[2]));
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "rate") return json({ error: "Se usaron muchas fotos en poco rato. Intenta en un minuto." });
    return json({ error: "El reconocimiento no respondió (la IA gratuita está saturada). Intenta de nuevo en unos segundos." });
  }
}
