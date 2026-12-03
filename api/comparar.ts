import { STORES, foreignSearchUrl, json, readJson, relevance, searchAll, searchCountry, storeSearchUrl, type StoreName } from "../server/stores.js";
import { countryOf } from "../shared/countries.js";
import { guard } from "../server/auth.js";

type Body = { items?: Array<{ name?: unknown; qty?: unknown }>; store?: unknown; force?: unknown; country?: unknown };

// POST /api/comparar  { items: [{name, qty}], store?: "Jumbo" | ..., force?: boolean }
export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "comparar", 6, 200);
  if (typeof allowed !== "string") return allowed;
  const body = await readJson<Body>(req, 20_000);
  const items = (body?.items ?? [])
    .map((i) => ({ name: typeof i.name === "string" ? i.name.trim().slice(0, 120) : "", qty: Math.max(0.01, Math.min(999, Number(i.qty) || 1)) }))
    .filter((i) => i.name.length >= 3)
    .slice(0, 30);
  if (!items.length) return json({ stores: [], items: [], recommended: null, savings: 0, error: "La lista está vacía." }, 400);
  const force = body?.force === true;
  const country = countryOf(typeof body?.country === "string" ? body.country : "CL");
  const chile = country.code === "CL";
  const storeList: string[] = chile ? STORES : country.stores.map((s) => s.name);
  if (!storeList.length) return json({ stores: [], items: [], recommended: null, savings: 0, error: `Aún no hay supermercados en línea conectados para ${country.name}.` });

  // Con sucursal elegida se compara igual entre cadenas, pero se recomienda la de la sucursal.
  const chosen = storeList.includes(body?.store as string) ? (body?.store as string) : null;

  const failed = new Set<string>();
  const perItem = await Promise.all(
    items.map(async (it) => {
      const results = chile ? await searchAll(it.name, force, STORES, 5) : await searchCountry(country.code, it.name, force, 5);
      const quotes: { store: string; price: number }[] = [];
      for (const r of results) {
        if (!r.ok) failed.add(r.store);
        let best: { price: number; score: number } | null = null;
        for (const p of r.items) {
          const score = relevance(it.name, p.productName);
          if (score >= 0.5 && (!best || score > best.score)) best = { price: p.price, score };
        }
        if (best) quotes.push({ store: r.store, price: best.price });
      }
      quotes.sort((a, b) => a.price - b.price);
      return {
        name: it.name,
        qty: it.qty,
        bestPrice: quotes[0]?.price ?? null,
        bestStore: quotes[0]?.store ?? null,
        quotes,
      };
    }),
  );

  const stores = storeList.map((store) => {
    let found = 0;
    let cheapestCount = 0;
    let total = 0;
    for (const it of perItem) {
      const q = it.quotes.find((x) => x.store === store);
      if (q) {
        found++;
        total += q.price * it.qty;
        if (it.bestStore === store) cheapestCount++;
      } else if (it.bestPrice != null) {
        total += it.bestPrice * it.qty; // faltante: se suma al mejor precio disponible
      }
    }
    return { store, found, cheapestCount, totalWithFallback: Math.round(total) };
  })
    .filter((s) => s.found > 0)
    .sort((a, b) => b.found - a.found || a.totalWithFallback - b.totalWithFallback);

  const complete = stores.filter((s) => s.found === Math.max(...stores.map((x) => x.found)));
  const cheapest = [...complete].sort((a, b) => a.totalWithFallback - b.totalWithFallback)[0];
  const recommended = chosen && stores.some((s) => s.store === chosen) ? chosen : (cheapest?.store ?? null);
  const totals = stores.map((s) => s.totalWithFallback);
  const savings = totals.length > 1 ? Math.max(...totals) - Math.min(...totals) : 0;

  return json({
    stores,
    items: perItem,
    recommended,
    savings,
    updatedAt: Date.now(),
    failedStores: [...failed].map((s) => ({ store: s, url: chile ? storeSearchUrl(s as StoreName, items[0].name) : foreignSearchUrl(country.code, s, items[0].name) })),
    error: stores.length ? undefined : "No encontramos precios en línea para esta lista ahora.",
  });
}
