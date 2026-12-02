// TEMPORAL: prueba del lector de ofertas (sin datos de usuarios). Se borrará tras la prueba.
import type { Config } from "@netlify/functions";
import { getOffers } from "../../server/ofertas.ts";
export default async (req: Request) => {
  if (new URL(req.url).searchParams.get("k") !== "prueba-ofertas-91c2") return new Response(null, { status: 404 });
  return Response.json(await getOffers());
};
export const config: Config = { path: "/api/prueba-temp" };
