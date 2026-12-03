import { json } from "../server/stores.js";

// GET /api/pais → { country } (en desarrollo local no hay geolocalización: la app usa la zona horaria).
export async function GET(): Promise<Response> {
  return json({ country: null });
}
