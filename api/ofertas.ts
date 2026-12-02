import { json } from "../server/stores.js";
import { guard } from "../server/auth.js";
import { getOffers } from "../server/ofertas.js";

// GET /api/ofertas → { offers, updatedAt, failed }
export async function GET(req: Request): Promise<Response> {
  const allowed = await guard(req, "ofertas", 20, 1000);
  if (typeof allowed !== "string") return allowed;
  try {
    const r = await getOffers();
    return json({ offers: r.offers, updatedAt: r.at, failed: r.failed });
  } catch {
    return json({ offers: [], failed: ["Descuentos Rata", "Knasta"], error: "No pudimos cargar las ofertas ahora." }, 502);
  }
}
