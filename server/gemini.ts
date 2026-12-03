// Llamadas a Google Gemini (plan gratuito) que devuelven JSON con un esquema.
// Prueba modelos de respaldo si uno está saturado y recuerda por un rato los que fallan.

const SMART = ["gemini-3.8-flash"];
const FAST = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
const skipUntil = new Map<string, number>();

export const geminiAvailable = () => Boolean(process.env.GEMINI_API_KEY);

export async function geminiJSON<T>(parts: Array<Record<string, unknown>>, schema: object, opts: { smart?: boolean; budgetMs?: number; temperature?: number; attemptMs?: number } = {}): Promise<T> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error("sin_ia"), { code: "sin_ia" });
  const models = [...(opts.smart ? SMART : []), ...FAST, FAST[0]]; // el último reintenta el rápido
  const started = Date.now();
  const budget = opts.budgetMs ?? 20_000;
  let lastError: unknown = null;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const isRetry = i === models.length - 1;
    if (!isRetry && (skipUntil.get(model) ?? 0) > Date.now()) continue;
    const remaining = budget - (Date.now() - started);
    if (remaining < 2500) break;
    if (isRetry) await new Promise((r) => setTimeout(r, 700));
    const smart = SMART.includes(model);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        signal: AbortSignal.timeout(Math.min(opts.attemptMs ?? (smart ? 8000 : 12_000), remaining)),
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: { temperature: opts.temperature ?? 0.2, responseMimeType: "application/json", responseSchema: schema },
        }),
      });
      if (!res.ok) {
        if (smart) skipUntil.set(model, Date.now() + 10 * 60 * 1000);
        lastError = Object.assign(new Error(`Gemini ${model} ${res.status}`), { code: res.status === 429 ? "rate" : undefined });
        continue;
      }
      const j = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
      const text = j.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
      if (!text) {
        lastError = new Error("vacío");
        continue;
      }
      return JSON.parse(text) as T;
    } catch (e) {
      if (smart) skipUntil.set(model, Date.now() + 10 * 60 * 1000);
      lastError = e;
    }
  }
  throw lastError ?? new Error("Gemini sin respuesta");
}
