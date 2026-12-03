// Tarea programada: copia de seguridad semanal de los datos de todos los hogares.
// Se guarda en Netlify Blobs (almacenamiento privado del sitio, gratis) y se conservan las últimas 8 semanas.
// Para restaurar: descargar el respaldo desde Netlify (Blobs → "respaldos") y reimportar las tablas en Supabase.
import type { Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../../server/config.ts";

const KEEP = 8;

export default async () => {
  const token = process.env.PRICE_SWEEP_TOKEN;
  if (!token) {
    console.log("Respaldo: falta PRICE_SWEEP_TOKEN");
    return;
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/export_backup`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ p_token: token }),
  });
  if (!res.ok) {
    console.log("Respaldo: error al exportar", res.status, (await res.text()).slice(0, 200));
    return;
  }
  const text = await res.text();
  const store = getStore("respaldos");
  const key = `respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  await store.set(key, text, { metadata: { bytes: text.length } });
  // Borra los más antiguos.
  const { blobs } = await store.list();
  const old = blobs.map((b) => b.key).sort().slice(0, Math.max(0, blobs.length - KEEP));
  for (const k of old) await store.delete(k);
  console.log(`Respaldo: guardado ${key} (${Math.round(text.length / 1024)} KB); borrados ${old.length}`);
};

// Domingos a las 07:23 UTC (madrugada en Chile).
export const config: Config = { schedule: "23 7 * * 0" };
