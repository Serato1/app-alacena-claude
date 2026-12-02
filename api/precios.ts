import { bestQuotes, json, readJson, resolveBarcode, searchAll, storeSearchUrl } from "../server/stores.js";
import { readCached, saveQuotes } from "../server/db.js";
import { guard } from "../server/auth.js";

// POST /api/precios  { query: string, force?: boolean }
// Usa los precios guardados por el barrido (< 10 min); si no hay, consulta las tiendas y los guarda.
export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "precios", 40, 2000);
  if (typeof allowed !== "string") return allowed;
  const body = await readJson<{ query?: unknown; force?: unknown }>(req, 2_000);
  const raw = typeof body?.query === "string" ? body.query.trim().slice(0, 120) : "";
  if (raw.length < 3) return json({ quotes: [], error: "Escribe al menos 3 letras." }, 400);
  const force = body?.force === true;

  const query = await resolveBarcode(raw);
  if (!force) {
    const cached = await readCached(query);
    if (cached) {
      return json({
        quotes: cached.quotes,
        name: query !== raw ? query : undefined,
        updatedAt: cached.at,
        cached: true,
        failedStores: [],
        error: cached.quotes.length ? undefined : "No encontramos precios en línea para este producto ahora.",
      });
    }
  }

  const results = await searchAll(query, force, undefined, 10);
  const quotes = bestQuotes(query, results);
  await saveQuotes(query, quotes).catch(() => undefined);

  return json({
    quotes,
    name: query !== raw ? query : undefined,
    updatedAt: Date.now(),
    failedStores: results.filter((r) => !r.ok).map((r) => ({ store: r.store, url: storeSearchUrl(r.store, query), reason: r.reason })),
    error: quotes.length ? undefined : "No encontramos precios en línea para este producto ahora.",
  });
}
