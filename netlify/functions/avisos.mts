// Tarea programada: envía recordatorios vencidos y avisos de productos por vencer cada 10 minutos.
import type { Config } from "@netlify/functions";
import { sendDueNotifications } from "../../server/push.ts";

export default async () => {
  const r = await sendDueNotifications();
  console.log("Avisos:", JSON.stringify(r));
};

export const config: Config = { schedule: "*/10 * * * *" };
