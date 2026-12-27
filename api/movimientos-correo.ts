import { json, readJson } from "../server/stores.js";
import { rateLimited } from "../server/auth.js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../server/config.js";
import { bankFromSender, readBankEmails, readBankPdf, toMove, type BankEmail, type BankItem } from "../server/bank.js";

// POST /api/movimientos-correo   cabecera x-kasa-key: llave personal de "Mi plata"
// { emails: [{ id, from, subject, date, body }], pdfs?: [{ id, name, data(base64) }] } -> { added, read }
// Los PDF (cartolas y comprobantes adjuntos) solo se leen si el usuario lo autorizó al activar la conexión.
// Lo llama el script que el usuario instala en SU Gmail para enviar los avisos de compra de su banco.
// No usa sesión de la app: la llave personal identifica al usuario (se guarda solo su huella en la base de datos).

async function rpc<T>(fn: string, body: unknown): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Object.assign(new Error(`${fn} ${res.status}`), { status: res.status });
  return (await res.json()) as T;
}

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (t: string) => norm(t).split(/[^a-z]+/).filter((w) => w.length >= 3);
/** Nombre del titular según el saludo del correo ("Estimado(a): Juan Pérez" o la primera línea). */
function holderOf(body: string): string {
  const m = body.match(/estimad[oa](?:\(a\))?\s*:?\s*\*?\s*([A-Za-zÁÉÍÓÚÑáéíóúñ ]{5,70})/i);
  if (m) return m[1];
  return body.split("\n").map((l) => l.trim()).find((l) => /^[A-Za-zÁÉÍÓÚÑáéíóúñ ]{5,70}$/.test(l)) ?? "";
}
/** ¿La "otra persona" de la transferencia es el mismo titular? (nombre corto o largo, con o sin tildes) */
function isSelf(counterpart: string, holder: string): boolean {
  const a = words(counterpart), b = new Set(words(holder));
  if (a.length < 2 || b.size < 2) return false;
  const shared = a.filter((w) => b.has(w)).length;
  return shared === a.length || shared >= 3;
}

/** Clave para recordar a una persona o comercio ("Jesús Linares H." → "jesus linares h"). */
export const whoKey = (t: string) => norm(t).replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(req: Request): Promise<Response> {
  const key = req.headers.get("x-kasa-key") ?? "";
  if (!/^kasa_[0-9a-f]{48}$/.test(key)) return json({ error: "llave inválida" }, 401);
  const fp = key.slice(-12);
  if (rateLimited(`correo:${fp}`, 30, 600)) return json({ error: "limite" }, 429);

  const body = await readJson<{ emails?: unknown; pdfs?: unknown; aviso?: unknown; avisos?: unknown }>(req, 4_500_000);
  const emails: BankEmail[] = (Array.isArray(body?.emails) ? body!.emails : [])
    .slice(0, 15)
    .map((e) => e as Record<string, unknown>)
    .map((e) => ({ id: str(e.id, 80), from: str(e.from, 160), subject: str(e.subject, 200), date: str(e.date, 40), body: str(e.body, 4000) }))
    .filter((e) => e.id);
  // Notificaciones del celular (MacroDroid en Android, Atajos en iPhone): { aviso: { app, title, text, at? } }
  const avisosIn = [...(Array.isArray(body?.avisos) ? body!.avisos : []), ...(body?.aviso ? [body.aviso] : [])].slice(0, 10).map((a) => (typeof a === "string" ? { text: a } : (a as Record<string, unknown>)));
  const avisos: BankEmail[] = [];
  for (const a of avisosIn) {
    const text = str(a?.text, 1500).trim();
    if (text.length < 6 || !/\d/.test(text)) continue;
    const app = str(a?.app, 80), title = str(a?.title, 200);
    const at = Date.parse(str(a?.at, 40)) || Date.now();
    // Mismo aviso repetido en el mismo minuto: mismo id.
    const raw = new TextEncoder().encode(`${app}|${title}|${text}|${Math.floor(at / 60_000)}`);
    const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", raw))).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
    avisos.push({ id: h, from: app || "Notificación del celular", subject: title, date: new Date(at).toISOString(), body: text });
  }
  const pdfs = (Array.isArray(body?.pdfs) ? body!.pdfs : [])
    .slice(0, 3)
    .map((p) => p as Record<string, unknown>)
    .map((p) => ({ id: str(p.id, 80), name: str(p.name, 120), data: typeof p.data === "string" && /^[A-Za-z0-9+/=]+$/.test(p.data) && p.data.length < 4_000_000 ? p.data : "" }))
    .filter((p) => p.id && p.data);
  if (!emails.length && !pdfs.length && !avisos.length) {
    // Señal de vida del programa de Gmail: la app muestra "revisado hace X min".
    try {
      await rpc("personal_ingest_ping", { p_key: key });
    } catch (e) {
      if ((e as { status?: number }).status === 400) return json({ error: "llave inválida" }, 401);
    }
    return json({ added: 0, read: 0 });
  }

  let ctx: { read_pdfs?: boolean; buckets: string[]; accounts: Array<{ name: string; bank: string | null; last4: string | null }>; known: string[] };
  try {
    ctx = await rpc("personal_ingest_context", { p_key: key });
  } catch (e) {
    return json({ error: (e as { status?: number }).status === 400 ? "llave inválida" : "no disponible" }, (e as { status?: number }).status === 400 ? 401 : 503);
  }
  const known = new Set(ctx.known ?? []);
  const fresh = [
    ...emails.filter((e) => !known.has(`gmail:${e.id}`)).map((e) => ({ ...e, ch: "gmail" as const })),
    ...avisos.filter((e) => !known.has(`aviso:${e.id}`)).map((e) => ({ ...e, ch: "aviso" as const })),
  ];
  const toRow = (it: BankItem, externalId: string, fallbackDate: string, source: "correo" | "cartola" | "aviso", self = false) => {
    const mv = toMove(self ? "transferencia_propia" : it.type);
    if (!mv || !(it.amount > 0)) return null;
    const who = (it.counterpart ?? "").trim();
    const note = mv.transfer ? (mv.kind === "ingreso" ? `Transferencia de ${who || "alguien"}` : `Transferencia a ${who || "alguien"}`) : it.merchant;
    const when = Date.parse(it.date.length <= 10 && it.date ? `${it.date}T12:00:00` : it.date) || Date.parse(fallbackDate) || Date.now();
    return {
      external_id: externalId,
      kind: mv.kind,
      transfer: mv.transfer,
      ignored: mv.ignored,
      who_key: whoKey(mv.transfer ? who : it.merchant),
      source,
      amount: Math.round(it.amount * 100) / 100,
      merchant: (mv.transfer ? who : it.merchant).slice(0, 80),
      note: note.slice(0, 120),
      bucket: mv.kind === "gasto" ? (mv.transfer ? "Otros" : it.bucket) : "",
      last4: /^\d{4}$/.test(it.last4) ? it.last4 : "",
      bank: it.bank.slice(0, 40),
      account_kind: ["credito", "debito", "digital"].includes(it.account_kind ?? "") ? it.account_kind : "",
      at: new Date(when).toISOString(),
    };
  };
  const rows: Array<NonNullable<ReturnType<typeof toRow>>> = [];

  if (fresh.length) {
    const items = await readBankEmails(fresh, ctx.buckets ?? [], ctx.accounts ?? []);
    const byId = new Map(fresh.map((e) => [e.id, e]));
    for (const it of items) {
      const e = byId.get(it.ref);
      if (!e) continue;
      // Transferencia "de/a" uno mismo (recarga de tu billetera, traspaso entre tus cuentas): queda anotada pero no cuenta.
      const self = (it.type === "transferencia_recibida" || it.type === "transferencia_enviada") && isSelf(it.counterpart ?? "", holderOf(e.body));
      const r = toRow({ ...it, bank: it.bank || bankFromSender(e.from) }, `${e.ch}:${it.ref}`, e.date, e.ch === "aviso" ? "aviso" : "correo", self);
      if (r) rows.push(r);
    }
  }
  // Cartolas y comprobantes en PDF: solo con autorización expresa.
  if (pdfs.length && ctx.read_pdfs) {
    for (const p of pdfs) {
      if (known.has(`pdf:${p.id}:1`)) continue;
      const items = await readBankPdf(p.data, ctx.buckets ?? [], ctx.accounts ?? []);
      items.slice(0, 100).forEach((it, i) => {
        const r = toRow(it, `pdf:${p.id}:${i + 1}`, "", "cartola");
        if (r) rows.push(r);
      });
    }
  }
  if (!rows.length) {
    await rpc("personal_ingest_ping", { p_key: key }).catch(() => null);
    return json({ added: 0, read: fresh.length });
  }
  try {
    const added = await rpc<number>("personal_ingest", { p_key: key, p_rows: rows.slice(0, 120) });
    return json({ added, read: fresh.length });
  } catch {
    return json({ error: "no se pudo guardar" }, 503);
  }
}
