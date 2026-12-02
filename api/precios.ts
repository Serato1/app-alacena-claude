import { bestQuotes, foreignSearchUrl, json, readJson, resolveBarcode, searchAll, searchCountry, storeSearchUrl, type StoreName } from "../server/stores.js";
import { countryOf } from "../shared/countries.js";
import { readCached, saveQuotes } from "../server/db.js";
import { guard } from "../server/auth.js";

// POST /api/precios  { query: string, force?: boolean }
// Usa los precios guardados por el barrido (< 10 min); si no hay, consulta las tiendas y los guarda.
export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "precios", 40, 2000);
  if (typeof allowed !== "string") return allowed;
  const body = await readJson<{ query?: unknown; force?: unknown; country?: unknown }>(req, 2_000);
  const raw = typeof body?.query === "string" ? body.query.trim().slice(0, 120) : "";
  if (raw.length < 3) return json({ quotes: [], error: "Escribe al menos 3 letras." }, 400);
  const force = body?.force === true;
  const country = countryOf(typeof body?.country === "string" ? body.country : "CL").code;
  const chile = country === "CL";
  // Caché separada por país (en Chile se mantiene la clave de siempre).
  const cacheKey = (q: string) => (chile ? q : `${country.toLowerCase()}: ${q}`);

  const query = await resolveBarcode(raw);
  if (!force) {
    const cached = await readCached(cacheKey(query));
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

  if (!chile && !countryOf(country).stores.length) {
    return json({ quotes: [], updatedAt: Date.now(), failedStores: [], error: `Aún no hay supermercados en línea conectados para ${countryOf(country).name}.` });
  }
  const results = chile ? await searchAll(query, force, undefined, 10) : await searchCountry(country, query, force, 10);
  const quotes = bestQuotes(query, results);
  await saveQuotes(cacheKey(query), quotes).catch(() => undefined);

  return json({
    quotes,
    name: query !== raw ? query : undefined,
    updatedAt: Date.now(),
    failedStores: results.filter((r) => !r.ok).map((r) => ({ store: r.store, url: chile ? storeSearchUrl(r.store as StoreName, query) : foreignSearchUrl(country, r.store, query), reason: r.reason })),
    error: quotes.length ? undefined : "No encontramos precios en línea para este producto ahora.",
  });
}
