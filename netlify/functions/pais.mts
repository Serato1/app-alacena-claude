// País del usuario según su conexión (geolocalización de Netlify por IP). No guarda nada.
import type { Config, Context } from "@netlify/functions";

export default async (_req: Request, context: Context) => {
  const code = context.geo?.country?.code ?? null;
  return new Response(JSON.stringify({ country: code }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" },
  });
};

export const config: Config = { path: "/api/pais" };
