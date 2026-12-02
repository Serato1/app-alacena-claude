import { guard } from "../server/auth.js";
import { sendTestNotification } from "../server/push.js";
import { json } from "../server/stores.js";

// POST /api/aviso-prueba → envía una notificación de prueba a los dispositivos del usuario.
export async function POST(req: Request): Promise<Response> {
  const allowed = await guard(req, "aviso-prueba", 3, 30);
  if (typeof allowed !== "string") return allowed;
  const token = (req.headers.get("authorization") ?? "").slice(7).trim();
  return json(await sendTestNotification(token));
}
