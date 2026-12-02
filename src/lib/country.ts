// País activo del hogar: define la moneda, las tiendas y las ofertas que se muestran.
import { DEFAULT_COUNTRY, countryOf, detectCountry, formatMoney, type Country } from "../../shared/countries";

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

export function activeCountry(): Country {
  return countryOf(current);
}

export function formatActive(n: number): string {
  return formatMoney(n || 0, current);
}
