import { json } from "../server/stores.js";
import { guard } from "../server/auth.js";
import { getOffers, type Offer } from "../server/ofertas.js";
import { categoryDeals } from "../server/solotodo.js";
import { INTERESTS } from "../shared/interests.js";
import { countryOf } from "../shared/countries.js";
import { countryDeals } from "../server/latam.js";

const ALLOWED = new Set(INTERESTS.flatMap((i) => i.solotodo ?? []));
const interestOfCategory = (id: number) => INTERESTS.filter((i) => i.solotodo?.includes(id)).map((i) => i.key);

// GET /api/ofertas?st=1,6,11 → { offers, updatedAt, failed }
// st: categorías de SoloTodo según los intereses del hogar (tecnología, electro).
export async function GET(req: Request): Promise<Response> {
  const allowed = await guard(req, "ofertas", 20, 1000);
  if (typeof allowed !== "string") return allowed;
  const params = new URL(req.url).searchParams;
  const country = countryOf(params.get("country") ?? "CL");
  if (country.code !== "CL") {
    // Fuera de Chile: ofertas de los supermercados del país (Descuentos Rata, Knasta y SoloTodo son de Chile).
    if (!country.stores.length) return json({ offers: [], updatedAt: Date.now(), failed: [], error: `Aún no hay tiendas conectadas para ${country.name}.` });
    const r = await countryDeals(country.code);
    return json({ offers: r.offers, updatedAt: r.at, failed: r.failed });
  }
  const cats = (params.get("st") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => ALLOWED.has(n))
    .slice(0, 14);
  try {
    const [base, deals] = await Promise.all([
      getOffers(),
      Promise.allSettled(cats.map((c) => categoryDeals(c))),
    ]);
    const failed = [...base.failed];
    const solo: Offer[] = [];
    deals.forEach((d) => {
      if (d.status === "rejected") return;
      for (const x of d.value) {
        solo.push({
          id: `solotodo:${x.id}`,
          source: "SoloTodo",
          title: x.name,
          store: x.store,
          price: x.price,
          oldPrice: x.pct >= 4 ? x.avg30 : undefined,
          pct: x.pct >= 4 ? x.pct : undefined,
          image: x.image,
          url: x.url,
          sourceUrl: x.page,
          postedAt: Date.now() - 30 * 60 * 1000,
          solotodo: { id: x.id, avg30: x.avg30, min30: x.min30, atMin: x.atMin, page: x.page },
          interests: interestOfCategory(x.categoryId),
        });
      }
    });
    if (cats.length && deals.every((d) => d.status === "rejected")) failed.push("SoloTodo");
    const seen = new Set<string>();
    const unique = solo.filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true))).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
    return json({ offers: [...unique, ...base.offers], updatedAt: base.at, failed });
  } catch {
    return json({ offers: [], failed: ["Descuentos Rata", "Knasta"], error: "No pudimos cargar las ofertas ahora." }, 502);
  }
}
