import { json, readJson } from "../server/stores.js";
import { guard } from "../server/auth.js";
import { searchKnasta } from "../server/knasta.js";

// POST /api/productos { query } → productos de muchas tiendas (vía Knasta), con pistas de historial de precio.
export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "productos", 30, 1000);
  if (typeof allowed !== "string") return allowed;
  const body = await readJson<{ query?: unknown }>(req, 2_000);
  const query = typeof body?.query === "string" ? body.query.trim().slice(0, 120) : "";
  if (query.length < 3) return json({ products: [], error: "Escribe al menos 3 letras." }, 400);
  try {
    return json({ products: await searchKnasta(query) });
  } catch {
    return json({ products: [], error: "No pudimos consultar las tiendas ahora." }, 502);
  }
}
