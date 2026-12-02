import { json, readJson } from "../server/stores.js";
import { guard } from "../server/auth.js";
import { searchKnasta } from "../server/knasta.js";
import { productHistory, searchSoloTodo } from "../server/solotodo.js";

// POST /api/productos { query } → productos de muchas tiendas (Knasta) y de tecnología (SoloTodo).
// POST /api/productos { solotodoId } → historial de 30 días de un producto de SoloTodo.
export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "productos", 30, 1000);
  if (typeof allowed !== "string") return allowed;
  const body = await readJson<{ query?: unknown; solotodoId?: unknown }>(req, 2_000);
  const id = Number(body?.solotodoId);
  if (Number.isInteger(id) && id > 0) {
    try {
      return json({ history: await productHistory(id) });
    } catch {
      return json({ error: "No pudimos consultar SoloTodo ahora." }, 502);
    }
  }
  const query = typeof body?.query === "string" ? body.query.trim().slice(0, 120) : "";
  if (query.length < 3) return json({ products: [], tech: [], error: "Escribe al menos 3 letras." }, 400);
  const [k, s] = await Promise.allSettled([searchKnasta(query), searchSoloTodo(query, 10)]);
  if (k.status === "rejected" && s.status === "rejected") return json({ products: [], tech: [], error: "No pudimos consultar las tiendas ahora." }, 502);
  return json({ products: k.status === "fulfilled" ? k.value : [], tech: s.status === "fulfilled" ? s.value : [] });
}
