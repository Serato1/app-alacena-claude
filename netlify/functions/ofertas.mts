// Envoltura para Netlify: reutiliza api/ofertas.ts.
import type { Config } from "@netlify/functions";
import { GET } from "../../api/ofertas.ts";

export default async (req: Request) => {
  if (req.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
  return GET(req);
};

export const config: Config = { path: "/api/ofertas" };
