import { json, readJson } from "../server/stores.js";
import { guard } from "../server/auth.js";
import { geminiAvailable } from "../server/gemini.js";
import { readStatement } from "../server/bank.js";

// POST /api/cartola { fileDataUrl?: "data:application/pdf;base64,...", text?: "csv...", buckets?: string[], accounts?: [...] }
// -> { items: [...] } para que el usuario los revise antes de guardarlos en "Mi plata".
export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "cartola", 4, 40);
  if (typeof allowed !== "string") return allowed;
  if (!geminiAvailable()) return json({ error: "La lectura de cartolas necesita la IA activada." });
  const body = await readJson<{ fileDataUrl?: unknown; text?: unknown; buckets?: unknown; accounts?: unknown }>(req, 5_800_000);
  const buckets = (Array.isArray(body?.buckets) ? body!.buckets : []).filter((b): b is string => typeof b === "string").map((b) => b.slice(0, 40)).slice(0, 20);
  const accounts = (Array.isArray(body?.accounts) ? body!.accounts : [])
    .slice(0, 20)
    .map((a) => a as Record<string, unknown>)
    .map((a) => ({ name: String(a.name ?? "").slice(0, 40), bank: String(a.bank ?? "").slice(0, 40), last4: String(a.last4 ?? "").slice(0, 4) }));
  let file: { mimeType: string; data: string } | { text: string } | null = null;
  if (typeof body?.fileDataUrl === "string") {
    const m = body.fileDataUrl.match(/^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (m) file = { mimeType: m[1], data: m[2] };
  } else if (typeof body?.text === "string" && body.text.trim()) {
    file = { text: body.text.slice(0, 60_000) };
  }
  if (!file) return json({ error: "Archivo inválido. Sube la cartola en PDF, foto o CSV." }, 400);
  try {
    const items = await readStatement(file, buckets, accounts);
    return json({ items: items.slice(0, 300) });
  } catch (e) {
    const code = (e as { code?: string }).code;
    return json({ error: code === "rate" ? "Se usó mucho la IA en poco rato. Intenta en un minuto." : "No pude leer la cartola (la IA gratuita está saturada o el archivo es muy largo). Intenta de nuevo." });
  }
}
