// Envío de notificaciones push (recordatorios y productos por vencer), con la app cerrada.
import webpush from "web-push";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, VAPID_PUBLIC_KEY } from "./config.js";

type Row = { endpoint: string; p256dh: string; auth: string; title: string; body: string; tag: string };

const headers = () => ({ apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, "content-type": "application/json" });

async function rpc<T>(fn: string, body: unknown): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${fn} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Envía una lista de avisos ya preparados por la base de datos (filas con endpoint y texto). */
export async function sendRows(rows: Row[]): Promise<{ sent: number; failed: number; removed: number }> {
  const token = process.env.PRICE_SWEEP_TOKEN;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!token || !privateKey || !rows.length) return { sent: 0, failed: 0, removed: 0 };
  webpush.setVapidDetails("https://mi-alacena-app.netlify.app", VAPID_PUBLIC_KEY, privateKey);
  let sent = 0;
  let failed = 0;
  let removed = 0;
  await Promise.all(
    rows.map(async (r) => {
      try {
        await webpush.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          JSON.stringify({ title: r.title, body: r.body, tag: r.tag, url: "/" }),
          { TTL: 60 * 60 * 12 },
        );
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await rpc("remove_push_subscription", { p_token: token, p_endpoint: r.endpoint }).catch(() => undefined);
          removed++;
        } else failed++;
      }
    }),
  );
  return { sent, failed, removed };
}

export type PushRow = Row;

export async function sendDueNotifications(): Promise<{ sent: number; failed: number; removed: number }> {
  const token = process.env.PRICE_SWEEP_TOKEN;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!token || !privateKey) return { sent: 0, failed: 0, removed: 0 };
  webpush.setVapidDetails("https://mi-alacena-app.netlify.app", VAPID_PUBLIC_KEY, privateKey);

  // Los avisos de vencimiento solo entre 9:00 y 21:00 (hora de Chile), para no despertar a nadie.
  const hour = Number(new Intl.DateTimeFormat("es-CL", { hour: "numeric", hour12: false, timeZone: "America/Santiago" }).format(new Date()));
  const rows = (await rpc<Row[]>("due_notifications", { p_token: token, p_include_expiry: hour >= 9 && hour < 21 })) ?? [];

  let sent = 0;
  let failed = 0;
  let removed = 0;
  await Promise.all(
    rows.map(async (r) => {
      try {
        await webpush.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          JSON.stringify({ title: r.title, body: r.body, tag: r.tag, url: "/" }),
          { TTL: 60 * 60 * 12 },
        );
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await rpc("remove_push_subscription", { p_token: token, p_endpoint: r.endpoint }).catch(() => undefined);
          removed++;
        } else failed++;
      }
    }),
  );
  return { sent, failed, removed };
}

/** Envía un aviso de prueba a los dispositivos registrados del usuario (según su token de sesión). */
export async function sendTestNotification(userToken: string): Promise<{ sent: number; devices: number; errors: string[] }> {
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!privateKey) return { sent: 0, devices: 0, errors: ["falta VAPID_PRIVATE_KEY"] };
  webpush.setVapidDetails("https://mi-alacena-app.netlify.app", VAPID_PUBLIC_KEY, privateKey);
  // Lee solo las suscripciones del propio usuario (las reglas de la base lo garantizan).
  const res = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?select=endpoint,p256dh,auth`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${userToken}` },
  });
  if (!res.ok) return { sent: 0, devices: 0, errors: [`lectura ${res.status}`] };
  const subs = (await res.json()) as Array<{ endpoint: string; p256dh: string; auth: string }>;
  let sent = 0;
  const errors: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: "🔔 Mi Alacena", body: "¡Los avisos funcionan! Así te llegarán los recordatorios y vencimientos.", tag: "prueba", url: "/" }),
          { TTL: 600 },
        );
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        errors.push(status ? `envío ${status}` : "envío falló");
      }
    }),
  );
  return { sent, devices: subs.length, errors };
}
