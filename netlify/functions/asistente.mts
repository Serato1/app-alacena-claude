// Envoltura para Netlify del asistente con IA (api/asistente.ts).
import type { Config } from "@netlify/functions";
import { GET, POST } from "../../api/asistente.ts";

export default async (req: Request) => (req.method === "POST" ? POST(req) : GET());

export const config: Config = { path: "/api/asistente" };
