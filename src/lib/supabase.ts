import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const SUPABASE_URL = (url || "https://example.supabase.co").replace(/\/$/, "");

export const supabaseConfigured = Boolean(url && key) && !String(key).startsWith("sb_secret_");

export const supabase = createClient(url || "https://example.supabase.co", key || "missing-key", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // "implicit" (igual que la app original): el enlace del correo funciona aunque
    // se abra en otro dispositivo o navegador distinto al que lo pidió.
    flowType: "implicit",
  },
});
