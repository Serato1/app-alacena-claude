// Barrido automático cada 10 minutos: actualiza los precios de los productos
// que están en las listas de compras y los guarda en Supabase (price_quotes).
// La app los recibe al instante por tiempo real.
import type { Config } from "@netlify/functions";
import { bestQuotes, searchAll } from "../../server/stores.ts";
import { canWrite, saveQuotes, watchedQueries } from "../../server/db.ts";

const BUDGET_MS = 24_000; // las tareas programadas tienen 30 s como máximo
const CONCURRENCY = 5;

export default async () => {
  if (!canWrite()) {
    console.log("Barrido: falta PRICE_SWEEP_TOKEN");
    return;
  }
  const start = Date.now();
  const queue = await watchedQueries(40);
  let done = 0;
  const failures: Record<string, number> = {};
  const worker = async () => {
    while (queue.length && Date.now() - start < BUDGET_MS) {
      const q = queue.shift()!;
      const results = await searchAll(q, true, undefined, 10);
      for (const r of results) if (!r.ok) failures[`${r.store}: ${r.reason}`] = (failures[`${r.store}: ${r.reason}`] ?? 0) + 1;
      await saveQuotes(q, bestQuotes(q, results)).catch((e) => console.log("guardar", q, String(e)));
      done++;
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`Barrido: ${done} productos en ${Date.now() - start} ms; pendientes ${queue.length}; fallos`, JSON.stringify(failures));
};

export const config: Config = { schedule: "*/10 * * * *" };
