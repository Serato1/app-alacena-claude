// Tarea diaria: hace una consulta liviana a Supabase para que el plan gratuito
// no pause el proyecto por inactividad (se pausa tras 7 días sin uso).
import type { Config } from "@netlify/functions";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../../server/config.ts";

export default async () => {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` };
  const results: string[] = [];
  for (const path of ["/rest/v1/households?select=id&limit=1", "/auth/v1/health"]) {
    try {
      const res = await fetch(SUPABASE_URL + path, { headers });
      results.push(`${path} → ${res.status}`);
    } catch (e) {
      results.push(`${path} → error ${String(e)}`);
    }
  }
  console.log("Supabase keep-alive:", results.join(" | "));
};

export const config: Config = {
  schedule: "17 12 * * *", // todos los días 12:17 UTC (≈ 9:17 en Chile)
};
