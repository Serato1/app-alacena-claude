// Ofertas de supermercados de otros países de Latinoamérica (catálogo público VTEX):
// los productos con mayor descuento de cada tienda, ordenados por la propia tienda.
import { countryOf } from "../shared/countries.js";
import { searchVtexStore } from "./stores.js";
import type { Offer } from "./ofertas.js";

const cache = new Map<string, { at: number; offers: Offer[]; failed: string[] }>();

export async function countryDeals(code: string): Promise<{ offers: Offer[]; failed: string[]; at: number }> {
  const c = countryOf(code);
  const hit = cache.get(c.code);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit;
  const failed: string[] = [];
  const offers: Offer[] = [];
  await Promise.all(
    c.stores.map(async (s) => {
      try {
        const items = await searchVtexStore(s, "", 40, "OrderByBestDiscountDESC");
        for (const p of items) {
          if (!p.listPrice || p.listPrice <= p.price) continue;
          const pct = Math.round((1 - p.price / p.listPrice) * 100);
          if (pct < 5 || pct > 80) continue; // sin rebaja real, o error de la tienda
          offers.push({
            id: `${c.code}:${s.host}:${p.productName}`,
            source: "Supermercado",
            title: p.productName,
            store: s.name,
            price: p.price,
            oldPrice: p.listPrice,
            pct,
            image: p.image,
            url: p.url ?? `https://${s.host}/`,
            postedAt: Date.now() - 60 * 60 * 1000,
          });
        }
      } catch {
        failed.push(s.name);
      }
    }),
  );
  offers.sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  const value = { offers, failed, at: Date.now() };
  if (offers.length) cache.set(c.code, value);
  return value;
}
