// País del usuario según su conexión (geolocalización de Netlify por IP). Requiere sesión. No guarda nada.
import type { Config, Context } from "@netlify/functions";
import { guard } from "../../server/auth.ts";

export default async (req: Request, context: Context) => {
  if (req.method !== "GET") return new Response(null, { status: 405 });
  const allowed = await guard(req, "pais", 20, 500);
  if (typeof allowed !== "string") return allowed;
  const code = context.geo?.country?.code ?? null;
  return new Response(JSON.stringify({ country: code }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" },
  });
};

export const config: Config = { path: "/api/pais" };
