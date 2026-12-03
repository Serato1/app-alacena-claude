import { askAssistant, providerAvailable, type AssistantInput } from "../server/assistant.js";
import { json, readJson } from "../server/stores.js";
import { guard } from "../server/auth.js";

// GET  /api/asistente → { ai: boolean }  (¿hay IA configurada?)
// POST /api/asistente { messages, context, now, audio? } → { reply, transcript?, actions }
export async function GET(req: Request): Promise<Response> {
  const allowed = await guard(req, "asistente-estado", 30, 2000);
  if (typeof allowed !== "string") return allowed;
  return json({ ai: providerAvailable(), voice: Boolean(process.env.GEMINI_API_KEY) });
}

export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "asistente", 15, 300);
  if (typeof allowed !== "string") return allowed;
  if (!providerAvailable()) return json({ error: "sin_ia" }, 501);
  const body = await readJson<Partial<AssistantInput>>(req, 6_000_000);
  const messages = Array.isArray(body?.messages)
    ? body!.messages
        .filter((m) => m && (m.role === "user" || m.role === "assistant"))
        .map((m) => ({ role: m.role, text: String(m.text ?? "").slice(0, 2000) }))
        .slice(-12)
    : [];
  if (!messages.length) return json({ error: "Mensaje vacío" }, 400);
  const audio =
    body?.audio && typeof body.audio.data === "string" && /^audio\/[a-z0-9.+-]+(;.*)?$/i.test(String(body.audio.mimeType))
      ? { mimeType: String(body.audio.mimeType).split(";")[0], data: body.audio.data }
      : undefined;
  try {
    const out = await askAssistant({
      messages,
      context: String(body?.context ?? "").slice(0, 30_000),
      now: String(body?.now ?? new Date().toISOString()).slice(0, 60),
      audio,
      country: typeof body?.country === "string" ? body.country.slice(0, 60) : undefined,
      image:
        body?.image && typeof body.image.data === "string" && /^image\/(jpeg|png|webp)$/i.test(String(body.image.mimeType)) && body.image.data.length < 4_000_000
          ? { mimeType: String(body.image.mimeType).toLowerCase(), data: body.image.data }
          : undefined,
      lookupResults: typeof body?.lookupResults === "string" && body.lookupResults.trim() ? body.lookupResults.slice(0, 8000) : undefined,
    });
    return json(out);
  } catch (e) {
    const rate = (e as { code?: string }).code === "rate";
    console.log("asistente error:", String(e).slice(0, 300));
    return json({ error: rate ? "limite" : "fallo" }, rate ? 429 : 502);
  }
}
