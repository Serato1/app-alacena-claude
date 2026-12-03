// País activo del hogar: define la moneda, las tiendas y las ofertas que se muestran.
import { COUNTRIES, DEFAULT_COUNTRY, countryOf, detectCountry, formatMoney, type Country } from "../../shared/countries";

let current = DEFAULT_COUNTRY;

/** País detectado por la zona horaria y el idioma del dispositivo. */
export function detectedCountry(): string {
  try {
    return detectCountry(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);
  } catch {
    return DEFAULT_COUNTRY;
  }
}

export function setActiveCountry(code: string | null | undefined) {
  current = countryOf(code || detectedCountry()).code;
}

const GEO_KEY = "kasa-pais-detectado";

/** País según la conexión (IP), guardado por un día en este dispositivo. Si no se puede, la zona horaria. */
export async function detectCountryOnline(): Promise<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(GEO_KEY) ?? "null") as { code: string; at: number } | null;
    if (saved && Date.now() - saved.at < 24 * 3600_000 && COUNTRIES.some((c) => c.code === saved.code)) return saved.code;
  } catch {
    /* sin almacenamiento */
  }
  try {
    const { authHeaders } = await import("./api");
    const r = await fetch("/api/pais", { cache: "no-store", headers: await authHeaders() });
    const j = (await r.json()) as { country?: string | null };
    const code = (j.country ?? "").toUpperCase();
    if (COUNTRIES.some((c) => c.code === code)) {
      try {
        localStorage.setItem(GEO_KEY, JSON.stringify({ code, at: Date.now() }));
      } catch {
        /* sin almacenamiento */
      }
      return code;
    }
  } catch {
    /* sin conexión: se usa la zona horaria */
  }
  return detectedCountry();
}

export function activeCountry(): Country {
  return countryOf(current);
}

export function formatActive(n: number): string {
  return formatMoney(n || 0, current);
}
