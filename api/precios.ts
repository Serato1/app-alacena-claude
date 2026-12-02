import { json, readJson, relevance, resolveBarcode, searchAll, storeSearchUrl, type Product } from "../server/stores.js";

// POST /api/precios  { query: string, force?: boolean }
// -> { quotes: [{ store, productName, price, url }], name, updatedAt, failedStores, error? }
export async function POST(req: Request): Promise<Response> {
  const body = await readJson<{ query?: unknown; force?: unknown }>(req, 2_000);
  const raw = typeof body?.query === "string" ? body.query.trim().slice(0, 120) : "";
  if (raw.length < 3) return json({ quotes: [], error: "Escribe al menos 3 letras." }, 400);
  const force = body?.force === true;

  const query = await resolveBarcode(raw);
  const results = await searchAll(query, force, undefined, 6);

  // Solo los productos que mejor coinciden con lo buscado (todas las palabras si es posible).
  const scored = results.flatMap((r) => r.items.map((p) => ({ p, score: relevance(query, p.productName) })));
  const top = Math.max(0, ...scored.map((x) => x.score));
  const quotes: Product[] = [];
  if (top >= 0.5) {
    for (const r of results) {
      const best = scored.filter((x) => x.p.store === r.store && x.score >= top - 1e-9).map((x) => x.p);
      quotes.push(...best.slice(0, 2));
    }
  }
  quotes.sort((a, b) => a.price - b.price);

  const failedStores = results.filter((r) => !r.ok).map((r) => ({ store: r.store, url: storeSearchUrl(r.store, query) }));
  return json({
    quotes: quotes.slice(0, 8),
    name: query !== raw ? query : undefined,
    updatedAt: Date.now(),
    failedStores,
    error: quotes.length ? undefined : "No encontramos precios en línea para este producto ahora.",
  });
}
