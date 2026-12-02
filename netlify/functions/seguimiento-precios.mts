// Tarea programada: revisa los precios de los productos que siguen los hogares y avisa si bajan.
// Cada producto se revisa aproximadamente una vez por hora.
import type { Config } from "@netlify/functions";
import { sweepTracked } from "../../server/tracking.ts";

export default async () => {
  const r = await sweepTracked(24_000);
  console.log("Seguimiento:", JSON.stringify(r));
};

export const config: Config = { schedule: "*/20 * * * *" };
