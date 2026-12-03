// Países de Latinoamérica: moneda, formato y supermercados en línea con precios públicos.
// Chile usa sus propias fuentes (Líder, Tottus, Jumbo, Descuentos Rata, Knasta, SoloTodo...).
// El resto usa supermercados con catálogo público VTEX (verificados desde el servidor de la app).

export type CountryStore = { name: string; host: string };
export type Country = {
  code: string;
  name: string;
  flag: string;
  currency: string;
  locale: string;
  decimals: number;
  timezones: string[];
  stores: CountryStore[];
};

export const COUNTRIES: Country[] = [
  { code: "CL", name: "Chile", flag: "🇨🇱", currency: "CLP", locale: "es-CL", decimals: 0, timezones: ["America/Santiago", "America/Punta_Arenas", "Pacific/Easter"], stores: [] },
  {
    code: "AR",
    name: "Argentina",
    flag: "🇦🇷",
    currency: "ARS",
    locale: "es-AR",
    decimals: 0,
    timezones: ["America/Argentina/Buenos_Aires", "America/Buenos_Aires", "America/Cordoba", "America/Argentina/Cordoba", "America/Argentina/Mendoza", "America/Argentina/Salta", "America/Argentina/Tucuman", "America/Argentina/Ushuaia"],
    stores: [
      { name: "Carrefour", host: "www.carrefour.com.ar" },
      { name: "Jumbo AR", host: "www.jumbo.com.ar" },
      { name: "Disco", host: "www.disco.com.ar" },
      { name: "Vea", host: "www.vea.com.ar" },
      { name: "Día", host: "diaonline.supermercadosdia.com.ar" },
      { name: "ChangoMás", host: "www.masonline.com.ar" },
    ],
  },
  {
    code: "PE",
    name: "Perú",
    flag: "🇵🇪",
    currency: "PEN",
    locale: "es-PE",
    decimals: 2,
    timezones: ["America/Lima"],
    stores: [
      { name: "Plaza Vea", host: "www.plazavea.com.pe" },
      { name: "Wong", host: "www.wong.pe" },
      { name: "Metro", host: "www.metro.pe" },
      { name: "Makro", host: "www.makro.plazavea.com.pe" },
    ],
  },
  {
    code: "CO",
    name: "Colombia",
    flag: "🇨🇴",
    currency: "COP",
    locale: "es-CO",
    decimals: 0,
    timezones: ["America/Bogota"],
    stores: [
      { name: "Olímpica", host: "www.olimpica.com" },
      { name: "Carulla", host: "www.carulla.com" },
    ],
  },
  { code: "MX", name: "México", flag: "🇲🇽", currency: "MXN", locale: "es-MX", decimals: 2, timezones: ["America/Mexico_City", "America/Monterrey", "America/Tijuana", "America/Cancun", "America/Merida", "America/Chihuahua", "America/Hermosillo", "America/Mazatlan"], stores: [{ name: "Chedraui", host: "www.chedraui.com.mx" }] },
  { code: "BR", name: "Brasil", flag: "🇧🇷", currency: "BRL", locale: "pt-BR", decimals: 2, timezones: ["America/Sao_Paulo", "America/Bahia", "America/Fortaleza", "America/Recife", "America/Manaus", "America/Belem"], stores: [{ name: "Atacadão", host: "www.atacadao.com.br" }] },
  {
    code: "CR",
    name: "Costa Rica",
    flag: "🇨🇷",
    currency: "CRC",
    locale: "es-CR",
    decimals: 0,
    timezones: ["America/Costa_Rica"],
    stores: [
      { name: "Walmart CR", host: "www.walmart.co.cr" },
      { name: "Más x Menos", host: "www.masxmenos.cr" },
    ],
  },
  {
    code: "GT",
    name: "Guatemala",
    flag: "🇬🇹",
    currency: "GTQ",
    locale: "es-GT",
    decimals: 2,
    timezones: ["America/Guatemala"],
    stores: [
      { name: "Walmart GT", host: "www.walmart.com.gt" },
      { name: "Paiz", host: "www.paiz.com.gt" },
    ],
  },
  { code: "PA", name: "Panamá", flag: "🇵🇦", currency: "USD", locale: "es-PA", decimals: 2, timezones: ["America/Panama"], stores: [{ name: "Super Xtra", host: "www.superxtra.com" }] },
  { code: "SV", name: "El Salvador", flag: "🇸🇻", currency: "USD", locale: "es-SV", decimals: 2, timezones: ["America/El_Salvador"], stores: [{ name: "Walmart SV", host: "www.walmart.com.sv" }] },
  { code: "HN", name: "Honduras", flag: "🇭🇳", currency: "HNL", locale: "es-HN", decimals: 2, timezones: ["America/Tegucigalpa"], stores: [{ name: "Walmart HN", host: "www.walmart.com.hn" }] },
  { code: "NI", name: "Nicaragua", flag: "🇳🇮", currency: "NIO", locale: "es-NI", decimals: 2, timezones: ["America/Managua"], stores: [{ name: "Walmart NI", host: "www.walmart.com.ni" }] },
  { code: "DO", name: "República Dominicana", flag: "🇩🇴", currency: "DOP", locale: "es-DO", decimals: 2, timezones: ["America/Santo_Domingo"], stores: [{ name: "Sirena", host: "www.sirena.do" }] },
  // Sin supermercados conectados todavía (bloquean o no publican precios):
  { code: "VE", name: "Venezuela", flag: "🇻🇪", currency: "USD", locale: "es-VE", decimals: 2, timezones: ["America/Caracas"], stores: [] },
  { code: "UY", name: "Uruguay", flag: "🇺🇾", currency: "UYU", locale: "es-UY", decimals: 0, timezones: ["America/Montevideo"], stores: [] },
  { code: "EC", name: "Ecuador", flag: "🇪🇨", currency: "USD", locale: "es-EC", decimals: 2, timezones: ["America/Guayaquil", "Pacific/Galapagos"], stores: [] },
  { code: "BO", name: "Bolivia", flag: "🇧🇴", currency: "BOB", locale: "es-BO", decimals: 2, timezones: ["America/La_Paz"], stores: [] },
  { code: "PY", name: "Paraguay", flag: "🇵🇾", currency: "PYG", locale: "es-PY", decimals: 0, timezones: ["America/Asuncion"], stores: [] },
];

export const DEFAULT_COUNTRY = "CL";

export function countryOf(code: string | null | undefined): Country {
  return COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];
}

/** Tienda (de otro país) por su nombre, para el seguimiento de precios. */
export function foreignStore(name: string): { country: Country; store: CountryStore } | null {
  for (const c of COUNTRIES) {
    const s = c.stores.find((x) => x.name === name);
    if (s) return { country: c, store: s };
  }
  return null;
}

/** País probable según la zona horaria del dispositivo (y si no, el idioma). */
export function detectCountry(timeZone?: string, language?: string): string {
  const tz = timeZone ?? "";
  const byTz = COUNTRIES.find((c) => c.timezones.includes(tz));
  if (byTz) return byTz.code;
  const region = (language ?? "").split("-")[1]?.toUpperCase();
  if (region && COUNTRIES.some((c) => c.code === region)) return region;
  return DEFAULT_COUNTRY;
}

/** Formato de dinero del país: Chile "$1.990", Perú "S/ 11,99", Argentina "$ 3.999"... */
export function formatMoney(n: number, code: string): string {
  const c = countryOf(code);
  try {
    return new Intl.NumberFormat(c.locale, { style: "currency", currency: c.currency, minimumFractionDigits: Number.isInteger(n) ? 0 : c.decimals, maximumFractionDigits: c.decimals }).format(n);
  } catch {
    return `$${Math.round(n).toLocaleString("es-CL")}`;
  }
}

/** Enlace de búsqueda en la web de una tienda VTEX. */
export function vtexSearchUrl(host: string, query: string): string {
  const q = encodeURIComponent(query);
  return `https://${host}/${q}?_q=${q}&map=ft`;
}
