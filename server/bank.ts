// Lectura de movimientos bancarios con IA: avisos de compra que llegan por correo y cartolas (estados de cuenta).
// Nunca se piden claves del banco: el usuario reenvía sus propios correos o sube su cartola.
import { geminiJSON } from "./gemini.js";

export type BankType = "compra" | "ingreso" | "transferencia_recibida" | "transferencia_enviada" | "transferencia_propia" | "otro";
/** Convierte un tipo leído por la IA en un movimiento de "Mi plata" (o null si no corresponde guardarlo). */
export function toMove(t: BankType): { kind: "gasto" | "ingreso"; transfer: boolean; ignored: boolean } | null {
  if (t === "compra") return { kind: "gasto", transfer: false, ignored: false };
  if (t === "ingreso") return { kind: "ingreso", transfer: false, ignored: false };
  if (t === "transferencia_recibida") return { kind: "ingreso", transfer: true, ignored: false };
  if (t === "transferencia_enviada") return { kind: "gasto", transfer: true, ignored: false };
  // Entre tus propias cuentas: se anota para que lo veas, pero "no cuenta" en tu plata.
  if (t === "transferencia_propia") return { kind: "gasto", transfer: true, ignored: true };
  return null; // promociones, avisos de seguridad, etc.
}

export type BankItem = {
  ref: string;
  type: BankType;
  amount: number;
  /** Persona o empresa al otro lado de una transferencia. */
  counterpart?: string;
  merchant: string;
  last4: string;
  bank: string;
  /** credito | debito | digital, si el aviso lo deja claro. */
  account_kind?: string;
  date: string;
  bucket: string;
};

const DEFAULT_BUCKETS = ["Comida y salidas", "Transporte", "Ropa y cuidado", "Gustos", "Otros"];

const ITEM_SCHEMA = {
  type: "object",
  properties: {
    ref: { type: "string", description: "Identificador del correo (email_id) o número de fila de la cartola" },
    type: {
      type: "string",
      enum: ["compra", "ingreso", "transferencia_recibida", "transferencia_enviada", "transferencia_propia", "otro"],
      description:
        "compra = pago o cargo con tarjeta/cuenta a un comercio (incluye suscripciones, giros, cargos y comisiones). " +
        "ingreso = sueldo, remuneración, depósito, abono de una empresa o devolución a favor. " +
        "transferencia_recibida = OTRA PERSONA te transfirió dinero ('recibiste una transferencia', 'te han transferido', abono de transferencia de un tercero). NUNCA es un gasto. " +
        "transferencia_enviada = transferiste dinero a OTRA persona o empresa (comprobante de transferencia a un tercero). " +
        "transferencia_propia = traspaso entre cuentas o tarjetas del MISMO titular (mismo nombre/RUT, 'entre mis cuentas', pago de tu propia tarjeta de crédito, recarga de tu billetera). " +
        "otro = no es un movimiento (promoción, aviso de seguridad, clave, resumen sin detalle, etc.)",
    },
    counterpart: { type: "string", description: "En transferencias: nombre de quien te transfirió o a quien transferiste (ej: 'Samira López'). Si no, vacío." },
    amount: { type: "number", description: "Monto en la moneda local, sin signo (ej: 12990). 0 si no hay." },
    merchant: { type: "string", description: "Comercio o contraparte, corto y legible (ej: 'Uber', 'Líder Express', 'Netflix'). Vacío si no hay." },
    last4: { type: "string", description: "Últimos 4 dígitos de la tarjeta o cuenta DEL USUARIO (no la del otro lado de una transferencia) si aparecen, ej. '****1234' → '1234' o 'Nº de cuenta 0-000-89-22138-2' → '1382'; si no, vacío." },
    bank: { type: "string", description: "Banco o billetera DEL USUARIO por donde se movió el dinero (en una transferencia recibida, el banco donde llegó; en una enviada, el banco de donde salió). Nombre corto y estable: Santander, Banco de Chile, Banco Falabella, BancoEstado, BCI, Scotiabank, Itaú, Tenpo, MACH, Mercado Pago, Global66. Vacío si no se sabe." },
    account_kind: { type: "string", description: "Tipo del medio con que se movió el dinero DEL USUARIO: credito = tarjeta de crédito; debito = tarjeta de débito, cuenta corriente, cuenta vista o CuentaRUT; digital = billetera o prepago (Tenpo, MACH, Mercado Pago, Global66). Vacío si no se sabe." },
    date: { type: "string", description: "Fecha y hora del movimiento en ISO 8601 (YYYY-MM-DD o YYYY-MM-DDTHH:MM). Vacío si no aparece." },
    bucket: { type: "string", description: "Categoría del gasto, una de la lista dada. Para ingresos, vacío." },
  },
  required: ["ref", "type", "amount", "merchant", "last4", "bank", "date", "bucket", "counterpart", "account_kind"],
};
const LIST_SCHEMA = { type: "object", properties: { items: { type: "array", items: ITEM_SCHEMA } }, required: ["items"] };

const RULES = (buckets: string[], accounts: Array<{ name: string; bank?: string | null; last4?: string | null }>) =>
  [
    `Categorías disponibles para gastos: ${(buckets.length ? buckets : DEFAULT_BUCKETS).join(", ")}. Elige la más lógica (supermercado, restoranes, delivery y cafés → comida; Uber, Metro, bencina, peajes → transporte; farmacia, peluquería, ropa → ropa y cuidado; streaming, juegos, entretenimiento → gustos; si dudas, Otros).`,
    accounts.length ? `Cuentas del usuario: ${accounts.map((a) => `${a.name}${a.bank ? ` (${a.bank}${a.last4 ? ` •${a.last4}` : ""})` : ""}`).join("; ")}.` : "",
    "Los montos chilenos usan punto de miles ($12.990 = 12990). Nunca inventes montos: si no está claro, type=otro.",
    "Distingue bien la DIRECCIÓN de las transferencias: si el dinero llegó al usuario es transferencia_recibida (ingreso, no gasto); si salió hacia otra persona es transferencia_enviada; si va entre sus propias cuentas es transferencia_propia.",
    "El usuario es el titular a quien va dirigido el correo (el nombre del saludo 'Estimado(a) …'). Si el que transfiere y el que recibe tienen su mismo nombre o RUT (aunque esté escrito más corto), es transferencia_propia, NUNCA transferencia_recibida (ej: recargar tu propia tarjeta o billetera, pasar plata a tu otra cuenta). Si el correo dice que el propio usuario instruyó o efectuó la transferencia hacia otra persona o empresa, es transferencia_enviada aunque el asunto diga 'recibida'.",
  ]
    .filter(Boolean)
    .join("\n");

export type BankEmail = { id: string; from: string; subject: string; date: string; body: string };

/** Lee avisos de compra/abono que mandan los bancos por correo. */
export async function readBankEmails(emails: BankEmail[], buckets: string[], accounts: Array<{ name: string; bank?: string | null; last4?: string | null }>): Promise<BankItem[]> {
  const text = emails
    .map((e) => `### email_id: ${e.id}\nDe: ${e.from}\nAsunto: ${e.subject}\nFecha: ${e.date}\n${e.body.replace(/\s+\n/g, "\n").replace(/[ \t]{2,}/g, " ").slice(0, 2500)}`)
    .join("\n\n");
  try {
    const out = await geminiJSON<{ items: BankItem[] }>(
      [
        {
          text:
            "Eres un asistente de finanzas personales. Abajo hay correos o notificaciones del celular que un banco o billetera le envió al usuario (avisos de compra, comprobantes de transferencia, abonos). Las notificaciones son cortas (ej: 'Compra por $12.990 en LIDER con tarjeta ****1234'). Para CADA correo devuelve un item con ref = su email_id, diciendo qué movimiento de dinero es, o 'otro' si no es un movimiento.\n" +
            RULES(buckets, accounts) +
            "\n\n" +
            text,
        },
      ],
      LIST_SCHEMA,
      { budgetMs: 25_000, attemptMs: 15_000, temperature: 0 },
    );
    return out.items ?? [];
  } catch {
    // Sin IA: lectura simple de los formatos más comunes ("Compra por $12.990 en COMERCIO").
    return emails.map((e) => regexParse(e));
  }
}

const SENDER_BANK: Array<[RegExp, string]> = [
  [/santander/i, "Santander"], [/bancochile|bancoedwards/i, "Banco de Chile"], [/bancoestado/i, "BancoEstado"], [/falabella/i, "Banco Falabella"],
  [/bci|bcinova/i, "BCI"], [/scotiabank/i, "Scotiabank"], [/itau/i, "Itaú"], [/ripley/i, "Banco Ripley"], [/security/i, "Banco Security"], [/bice/i, "BICE"],
  [/tenpo/i, "Tenpo"], [/machbank/i, "MACH"], [/mercadopago/i, "Mercado Pago"], [/global66/i, "Global66"], [/coopeuch/i, "Coopeuch"],
];
export const bankFromSender = (from: string) => SENDER_BANK.find(([re]) => re.test(from.split("@")[1] ?? from))?.[1] ?? "";

function regexParse(e: BankEmail): BankItem {
  const t = `${e.subject}\n${e.body}`.replace(/\s+/g, " ");
  const amount = Number((t.match(/\$\s?([\d.]{3,})(?:,\d{1,2})?/)?.[1] ?? "").replace(/\./g, "")) || 0;
  const isBuy = /(compra|cargo|pago|transacci[oó]n|giro)/i.test(t) && !/(promoci|oferta|descuento exclusivo|beneficio)/i.test(e.subject);
  const isIn = /(abono|dep[oó]sito|recibiste|transferencia recibida|te transfiri|te han transferido)/i.test(t);
  const isTransfer = /transfer/i.test(t);
  return {
    ref: e.id,
    type: amount && isIn ? (isTransfer ? "transferencia_recibida" : "ingreso") : amount && isTransfer ? "transferencia_enviada" : amount && isBuy ? "compra" : "otro",
    amount,
    merchant: (t.match(/ en ([A-Z0-9][\w*.&' -]{2,40}?)(?: el | con |\.|,| - )/)?.[1] ?? "").trim(),
    last4: t.match(/(?:\*{2,}|terminada en|termino|xxxx)\s?(\d{4})/i)?.[1] ?? "",
    bank: bankFromSender(e.from),
    date: e.date,
    bucket: "Otros",
    counterpart: "",
  };
}

/** Lee una cartola (PDF o foto) o un CSV y devuelve todos sus movimientos. */
export async function readStatement(file: { mimeType: string; data: string } | { text: string }, buckets: string[], accounts: Array<{ name: string; bank?: string | null; last4?: string | null }>): Promise<BankItem[]> {
  const prompt =
    "Eres un asistente de finanzas personales. Esta es la cartola o estado de cuenta de un banco o tarjeta del usuario. Extrae TODOS los movimientos (cada fila), en orden. ref = número de fila empezando en 1. " +
    "Para tarjetas de crédito, las compras son 'compra' y los pagos de la tarjeta son 'transferencia_propia'. Ignora saldos, totales, cupos e intereses informativos (pero los cargos de comisión o intereses cobrados sí son 'compra').\n" +
    RULES(buckets, accounts);
  const parts: Array<Record<string, unknown>> = "text" in file ? [{ text: `${prompt}\n\nCARTOLA:\n${file.text.slice(0, 60_000)}` }] : [{ text: prompt }, { inlineData: { mimeType: file.mimeType, data: file.data } }];
  const out = await geminiJSON<{ items: BankItem[] }>(parts, LIST_SCHEMA, { smart: true, budgetMs: 50_000, attemptMs: 30_000, temperature: 0 });
  return (out.items ?? []).filter((x) => x.amount > 0 && x.type !== "otro");
}

/** Lee un PDF adjunto a un correo del banco (cartola o comprobante). Si está protegido con clave, devuelve []. */
export async function readBankPdf(pdfBase64: string, buckets: string[], accounts: Array<{ name: string; bank?: string | null; last4?: string | null }>): Promise<BankItem[]> {
  try {
    return await readStatement({ mimeType: "application/pdf", data: pdfBase64 }, buckets, accounts);
  } catch {
    return [];
  }
}
