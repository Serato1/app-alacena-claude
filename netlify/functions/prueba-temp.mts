// TEMPORAL: verificación de búsqueda en todas las tiendas (sin datos de usuarios). Se borrará tras la prueba.
import type { Config } from "@netlify/functions";
import { bestQuotes, searchAll } from "../../server/stores.ts";
export default async (req: Request) => {
  const u = new URL(req.url);
  if (u.searchParams.get("k") !== "prueba-ofertas-91c2") return new Response(null, { status: 404 });
  const q = u.searchParams.get("q") || "papel higienico";
  const results = await searchAll(q, true, undefined, 10);
  return Response.json({
    stores: results.map((r) => ({ store: r.store, ok: r.ok, reason: r.reason, n: r.items.length })),
    best: bestQuotes(q, results),
  });
};
export const config: Config = { path: "/api/prueba-temp" };
