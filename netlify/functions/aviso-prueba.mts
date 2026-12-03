// Envoltura para Netlify del aviso de prueba (api/aviso-prueba.ts).
import type { Config } from "@netlify/functions";
import { POST } from "../../api/aviso-prueba.ts";

export default async (req: Request) => (req.method === "POST" ? POST(req) : new Response(null, { status: 405 }));

export const config: Config = { path: "/api/aviso-prueba" };
