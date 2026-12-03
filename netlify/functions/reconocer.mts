// Envoltura para Netlify: reutiliza la misma función que usa Vercel (api/reconocer.ts).
import type { Config } from "@netlify/functions";
import { POST } from "../../api/reconocer.ts";

export default async (req: Request) => {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  return POST(req);
};

export const config: Config = { path: "/api/reconocer" };
