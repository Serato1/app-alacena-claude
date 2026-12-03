// Envoltura para Netlify: reutiliza api/productos.ts.
import type { Config } from "@netlify/functions";
import { POST } from "../../api/productos.ts";

export default async (req: Request) => {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  return POST(req);
};

export const config: Config = { path: "/api/productos" };
