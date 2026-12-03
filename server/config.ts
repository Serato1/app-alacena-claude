// Valores públicos del proyecto de Supabase (los mismos que usa el navegador).
export const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "https://kxsrsevkepovzyfjakzb.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_pzkgv9fefzbeIPYdwXo0-g_iCn7Yyt2";
// Clave pública VAPID para notificaciones push (la privada está en VAPID_PRIVATE_KEY, en Netlify).
export const VAPID_PUBLIC_KEY = "BLHN4Ue8iC_17MrbRuItXjRekD9khtxE5Svw8URn-yhnxRlckK31k_cB7C4JKEuPMk8nCMQrk0MZ7u4hiNbjR6o";
