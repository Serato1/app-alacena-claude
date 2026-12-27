// Cuentas y tarjetas de "Mi plata", conexión con el correo del banco y subida de cartolas.
import { useMemo, useState } from "react";
import { C, money } from "../lib/alacena";
import { authHeaders } from "../lib/api";
import { DEFAULT_BUCKETS, KINDS, PURPOSES, type AccountKind, type AccountPurpose, type MoveKind, type PersonalAccount, type PersonalActions, type PersonalData, type MonthSummary } from "../lib/personal";
import { AmountInput, Chip, Sheet, parseAmount } from "./MiPlata";

const purposeOf = (p: AccountPurpose) => PURPOSES.find((x) => x.key === p) ?? PURPOSES[0];
export const accountLabel = (a: PersonalAccount) => `${purposeOf(a.purpose).emoji} ${a.name}${a.last4 ? ` •${a.last4}` : ""}`;

// ------------------------------------------------------------ Cuenta / tarjeta
function AccountSheet({ account, actions, onClose }: { account?: PersonalAccount; actions: PersonalActions; onClose: () => void }) {
  const [name, setName] = useState(account?.name ?? "");
  const [bank, setBank] = useState(account?.bank ?? "");
  const [last4, setLast4] = useState(account?.last4 ?? "");
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? "debito");
  const [purpose, setPurpose] = useState<AccountPurpose>(account?.purpose ?? "personal");
  const [balance, setBalance] = useState(account?.balance != null ? String(account.balance) : "");
  const [monthly, setMonthly] = useState(account?.monthly != null ? String(account.monthly) : "");
  const fieldLabel = { fontSize: 12.5, fontWeight: 700, color: C.textMuted, display: "block", marginTop: 12, marginBottom: 4 } as const;
  return (
    <Sheet title={account ? "Editar cuenta" : "Nueva cuenta o tarjeta"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void actions.saveAccount({
            id: account?.id,
            name: name.trim(),
            bank: bank.trim() || null,
            last4: last4.replace(/\D/g, "").slice(-4) || null,
            kind,
            purpose,
            balance: balance.trim() ? parseAmount(balance) * (balance.trim().startsWith("-") ? -1 : 1) : null,
            monthly: monthly.trim() ? parseAmount(monthly) : null,
          });
          onClose();
        }}
      >
        <div style={{ display: "flex", gap: 6 }}>
          <input className="ala-input" autoFocus placeholder="Nombre (ej: Santander)" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} style={{ flex: 1.4, width: 0 }} />
          <input className="ala-input" inputMode="numeric" placeholder="Últimos 4" value={last4} maxLength={4} onChange={(e) => setLast4(e.target.value)} style={{ flex: 0.8, width: 0 }} aria-label="Últimos 4 dígitos" />
        </div>
        <input className="ala-input" placeholder="Banco o billetera (ej: Banco Falabella, Mercado Pago)" value={bank} maxLength={40} onChange={(e) => setBank(e.target.value)} style={{ width: "100%", boxSizing: "border-box", marginTop: 8 }} />
        <span style={fieldLabel}>¿Para qué la usas?</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {PURPOSES.map((p) => (
            <Chip key={p.key} on={purpose === p.key} onClick={() => setPurpose(p.key)}>
              {p.emoji} {p.label}
            </Chip>
          ))}
        </div>
        {purpose === "casa" && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 6 }}>Lo que pagues con esta cuenta no se descuenta de tu plata personal.</div>}
        <span style={fieldLabel}>Tipo</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {KINDS.map((k) => (
            <Chip key={k.key} on={kind === k.key} onClick={() => setKind(k.key)}>
              {k.label}
            </Chip>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <label style={{ flex: 1 }}>
            <span style={fieldLabel}>{kind === "credito" ? "Deuda actual" : "Saldo actual"} (opcional)</span>
            <AmountInput value={balance} onChange={setBalance} placeholder="$" />
          </label>
          <label style={{ flex: 1 }}>
            <span style={fieldLabel}>Le pones al mes (opcional)</span>
            <AmountInput value={monthly} onChange={setMonthly} placeholder="$" />
          </label>
        </div>
        <button className="ala-btn-primary ala-press" type="submit" disabled={!name.trim()} style={{ width: "100%", padding: 13, marginTop: 16 }}>
          Guardar
        </button>
        {account && (
          <button
            type="button"
            className="ala-btn-secondary"
            onClick={() => {
              if (!window.confirm(`¿Quitar ${account.name}? Sus movimientos se mantienen.`)) return;
              void actions.removeAccount(account.id);
              onClose();
            }}
            style={{ width: "100%", padding: 11, marginTop: 8, color: C.red }}
          >
            Quitar cuenta
          </button>
        )}
      </form>
    </Sheet>
  );
}

export function CuentasSection({ data, actions, s }: { data: PersonalData; actions: PersonalActions; s: MonthSummary }) {
  const [editing, setEditing] = useState<PersonalAccount | "new" | null>(null);
  const accounts = data.accounts ?? [];
  const spentBy = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of s.allMoves) if (x.kind === "gasto" && x.accountId) m.set(x.accountId, (m.get(x.accountId) ?? 0) + x.amount);
    return m;
  }, [s.allMoves]);
  const totalBalance = accounts.filter((a) => a.balance != null && a.kind !== "credito").reduce((t, a) => t + (a.balance ?? 0), 0);
  return (
    <div className="ala-card" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted }}>Cuentas y tarjetas</div>
        {totalBalance !== 0 && <span style={{ fontSize: 12.5, color: C.textMuted }}>Saldo {money(totalBalance)}</span>}
      </div>
      {accounts.length === 0 && <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 6, lineHeight: 1.4 }}>Anota en qué tarjeta tienes cada plata y para qué la usas (personal, casa, ahorro…). Así cada gasto queda con su tarjeta.</div>}
      {accounts.map((a) => {
        const p = purposeOf(a.purpose);
        const spent = spentBy.get(a.id) ?? 0;
        return (
          <button
            key={a.id}
            onClick={() => setEditing(a)}
            style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, padding: "9px 0", border: "none", borderTop: `1px solid ${C.border}`, background: "transparent", color: C.text, textAlign: "left", cursor: "pointer" }}
          >
            <span style={{ fontSize: 22, width: 28, textAlign: "center" }}>{p.emoji}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 14 }}>
                {a.name}
                {a.last4 ? <span style={{ color: C.textMuted, fontWeight: 500 }}> •{a.last4}</span> : null}
              </span>
              <span style={{ display: "block", fontSize: 11.5, color: C.textMuted }}>
                {p.label} · {KINDS.find((k) => k.key === a.kind)?.label}
                {a.monthly ? ` · ${money(a.monthly)}/mes` : ""}
                {spent ? ` · gastado ${money(spent)}` : ""}
              </span>
            </span>
            {a.balance != null && (
              <span style={{ fontWeight: 800, whiteSpace: "nowrap", color: a.kind === "credito" && a.balance > 0 ? C.red : C.text }}>
                {a.kind === "credito" && a.balance > 0 ? `−${money(a.balance)}` : money(a.balance)}
              </span>
            )}
          </button>
        );
      })}
      <button className="ala-link" onClick={() => setEditing("new")} style={{ marginTop: 8, fontSize: 13.5 }}>
        + Agregar cuenta o tarjeta
      </button>
      {s.casaSpent > 0 && <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 8 }}>🏠 Este mes pagaste {money(s.casaSpent)} con cuentas de la casa (no se descuenta de tu plata).</div>}
      {editing && <AccountSheet account={editing === "new" ? undefined : editing} actions={actions} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ------------------------------------------------------------ Correo del banco (Google Apps Script en el Gmail del usuario)
// Bancos y billeteras de Chile (avisos de compra, comprobantes de transferencia y cartolas).
const BANK_SENDERS = [
  "santander.cl", "bancochile.cl", "bancoedwards.cl", "bancoestado.cl", "bancofalabella.cl", "cmrfalabella.com", "bci.cl", "bcinova.cl",
  "scotiabank.cl", "itau.cl", "bancoripley.cl", "bancosecurity.cl", "bice.cl", "bancointernacional.cl", "bancoconsorcio.cl", "coopeuch.cl",
  "tarjetacencosud.cl", "lapolar.cl", "hites.cl", "tenpo.cl", "machbank.cl", "mercadopago.com", "mercadopago.cl", "global66.com", "prexcard.cl",
  "chek.cl", "fpay.cl", "copec.cl", "khipu.com", "webpay.cl", "transbank.cl",
];

const ago = (t: number) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60000));
  return m < 60 ? `hace ${m} min` : m < 48 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
};
/** ¿El programa de Gmail está corriendo? Revisa cada 10 minutos y avisa aunque no haya correos nuevos. */
export function ingestHealth(ing: PersonalData["ingest"]): { state: "off" | "never" | "stale" | "ok"; text: string } {
  if (!ing?.connected) return { state: "off", text: "Gastos automáticos" };
  const seen = Math.max(ing.lastSeenAt ?? 0, ing.lastUsedAt ?? 0);
  if (!seen) return { state: "never", text: "⚠️ Falta un paso" };
  if (Date.now() - seen > 3 * 3600_000) return { state: "stale", text: `⚠️ Sin revisar ${ago(seen)}` };
  return { state: "ok", text: `✓ Revisado ${ago(seen)}` };
}

export function appsScript(key: string, readPdfs: boolean): string {
  const url = `${window.location.origin}/api/movimientos-correo`;
  return `// Kasa · Mi plata: envía a tu app los avisos de compra, comprobantes de transferencia${readPdfs ? " y cartolas" : ""} de tu banco.
// Corre en TU cuenta de Gmail. Solo busca correos de bancos y billeteras, y no borra ni envía nada más.
// Para dejarlo funcionando: elige la función "configurar" arriba y toca ▶ Ejecutar (una sola vez).
// Para apagarlo: en Kasa → Plata → Mía → Cuentas → Correo del banco → Desactivar (o borra este proyecto).

const KASA_KEY = "${key}";
const KASA_URL = "${url}";
const LEER_PDF = ${readPdfs ? "true" : "false"}; // cartolas y comprobantes adjuntos en PDF
const BUSQUEDA = "(from:(${BANK_SENDERS.join(" OR ")}) OR subject:(\\"comprobante de transferencia\\" OR \\"transferencia recibida\\" OR \\"te transfirieron\\"))";

function configurar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("enviarMovimientos").timeBased().everyMinutes(10).create();
  revisar(30); // la primera vez trae el último mes
}

function enviarMovimientos() { revisar(3); }

function enviar(lote) {
  var r = UrlFetchApp.fetch(KASA_URL, { method: "post", contentType: "application/json", headers: { "x-kasa-key": KASA_KEY }, payload: JSON.stringify(lote), muteHttpExceptions: true });
  console.log("Kasa: " + r.getResponseCode() + " " + r.getContentText());
  if (r.getResponseCode() === 401) { ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); }); } // desactivado en Kasa
  return r.getResponseCode() === 200;
}

function revisar(dias) {
  var etiqueta = GmailApp.getUserLabelByName("Kasa") || GmailApp.createLabel("Kasa");
  var hilos = GmailApp.search(BUSQUEDA + " newer_than:" + dias + "d -label:Kasa", 0, dias > 3 ? 60 : 30);
  if (!hilos.length) { enviar({ emails: [] }); return; } // avisa a Kasa que el programa está funcionando
  var correos = [], pdfs = [];
  hilos.forEach(function (h) {
    h.getMessages().forEach(function (m) {
      if (Date.now() - m.getDate().getTime() > dias * 864e5) return;
      correos.push({ id: m.getId(), from: m.getFrom(), subject: m.getSubject(), date: m.getDate().toISOString(), body: m.getPlainBody().slice(0, 3500) });
      if (!LEER_PDF) return;
      m.getAttachments({ includeInlineImages: false }).forEach(function (a, i) {
        var nombre = (a.getName() || "").toLowerCase();
        if (a.getContentType() === "application/pdf" && a.getSize() < 2500000 && /(cartola|estado|cuenta|comprobante|transfer|movimiento)/.test(nombre)) {
          pdfs.push({ id: m.getId() + "-" + i, name: a.getName(), data: Utilities.base64Encode(a.getBytes()) });
        }
      });
    });
  });
  var lotes = [];
  for (var i = 0; i < correos.length; i += 10) lotes.push({ emails: correos.slice(i, i + 10) });
  pdfs.forEach(function (p) { lotes.push({ emails: [], pdfs: [p] }); });
  if (!lotes.length) lotes.push({ emails: [] });
  for (var j = 0; j < lotes.length; j++) {
    if (!enviar(lotes[j])) return;
    if (j < lotes.length - 1) Utilities.sleep(1500);
  }
  hilos.forEach(function (h) { h.addLabel(etiqueta); });
}
`;
}

function ConnectEmailSheet({ data, actions, onClose }: { data: PersonalData; actions: PersonalActions; onClose: () => void }) {
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [readPdfs, setReadPdfs] = useState(data.ingest?.readPdfs ?? false);
  const [setup, setSetup] = useState(!data.ingest?.connected);
  const script = key ? appsScript(key, readPdfs) : "";
  const ing = data.ingest;
  const step = { display: "flex", gap: 10, fontSize: 14, lineHeight: 1.45, marginBottom: 10 } as const;
  const num = { width: 24, height: 24, borderRadius: 99, background: C.greenSoft, color: C.text, fontWeight: 800, fontSize: 13, display: "grid", placeItems: "center", flexShrink: 0 } as const;
  const check = { display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13.5, lineHeight: 1.4, cursor: "pointer", marginBottom: 10 } as const;
  return (
    <Sheet title="📧 Movimientos automáticos" onClose={onClose}>
      {key ? (
        <>
          <div style={step}>
            <span style={num}>1</span>
            <span>
              Desde un computador (o el navegador del celular en modo escritorio), abre <b>script.google.com</b> con la cuenta de Gmail donde te llegan los correos del banco y toca <b>“Nuevo proyecto”</b>.
            </span>
          </div>
          <div style={step}>
            <span style={num}>2</span>
            <span>Borra lo que aparece y pega este programa:</span>
          </div>
          <button
            className="ala-btn-primary ala-press"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(script);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
            style={{ width: "100%", padding: 12, marginBottom: 8 }}
          >
            {copied ? "✓ Copiado" : "📋 Copiar programa"}
          </button>
          <textarea readOnly value={script} onFocus={(e) => e.currentTarget.select()} style={{ width: "100%", boxSizing: "border-box", height: 100, fontSize: 11, fontFamily: "ui-monospace, monospace", borderRadius: 10, border: `1px solid ${C.border}`, background: C.segBg, color: C.text, padding: 8, marginBottom: 12 }} />
          <div style={step}>
            <span style={num}>3</span>
            <span>
              Arriba elige la función <b>configurar</b> y toca <b>▶ Ejecutar</b>. Google te pedirá permiso (“Revisar permisos” → tu cuenta → “Configuración avanzada” → “Ir a proyecto”). Es tu propio programa, no el de otra persona.
            </span>
          </div>
          <div style={step}>
            <span style={num}>4</span>
            <span>¡Listo! Tus compras, transferencias e ingresos aparecen solos en Plata → Mía con 📧. Tus correos quedan con la etiqueta “Kasa”.</span>
          </div>
          <div style={{ fontSize: 12, color: C.textMuted, lineHeight: 1.45 }}>🔒 El programa tiene una llave que es solo tuya: no la compartas. Si la pierdes o te arrepientes, desactívalo desde aquí.</div>
        </>
      ) : !setup && ing?.connected ? (
        <>
          {ingestHealth(ing).state === "never" || ingestHealth(ing).state === "stale" ? (
            <div style={{ fontSize: 13.5, background: C.goldSoft, borderRadius: 12, padding: "10px 12px", marginBottom: 12, lineHeight: 1.45 }}>
              <b>{ingestHealth(ing).state === "never" ? "⚠️ El programa todavía no corre en tu Gmail" : `⚠️ Tu Gmail no avisa a Kasa ${ago(Math.max(ing.lastSeenAt ?? 0, ing.lastUsedAt ?? 0))}`}</b>
              <br />
              Por eso aún no aparecen tus movimientos. Toca <b>“Cambiar opciones o reinstalar”</b>, copia el programa nuevo, pégalo en script.google.com y ejecuta <b>configurar</b> (paso 3). Apenas corra, aquí dirá “Revisado hace 1 min” y se traerá el último mes.
            </div>
          ) : null}
          <div style={{ fontSize: 13.5, background: C.greenSoft, borderRadius: 12, padding: "10px 12px", marginBottom: 12, lineHeight: 1.45 }}>
            ✓ <b>Activado</b>
            {ing.consentedAt ? ` el ${new Date(ing.consentedAt).toLocaleDateString("es-CL", { day: "numeric", month: "long" })}` : ""}
            {ingestHealth(ing).state === "ok" ? ` · ${ingestHealth(ing).text.replace("✓ ", "").toLowerCase()}` : ""}
            {ing.lastUsedAt ? ` · último movimiento recibido ${new Date(ing.lastUsedAt).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
            <br />
            Lee: avisos de compra y transferencias{ing.readPdfs ? ", cartolas y comprobantes PDF" : ""}.
          </div>
          <button className="ala-btn-secondary" onClick={() => setSetup(true)} style={{ width: "100%", padding: 11 }}>
            Cambiar opciones o reinstalar
          </button>
          <button
            className="ala-btn-secondary"
            onClick={() => {
              if (!window.confirm("¿Desactivar la lectura automática? Kasa dejará de recibir tus correos de inmediato (los movimientos ya guardados se mantienen).")) return;
              void actions.revokeIngestKey();
              onClose();
            }}
            style={{ width: "100%", padding: 11, marginTop: 8, color: C.red }}
          >
            Desactivar
          </button>
        </>
      ) : (
        <>
          <div style={{ fontSize: 13.5, color: C.textMuted, lineHeight: 1.5, marginBottom: 12 }}>
            Tu banco te manda un correo con cada compra, transferencia o abono. Si lo activas, un pequeño programa en <b>tu propio Gmail</b> se los envía a Kasa cada 10 minutos y la IA los anota solos, con su categoría y tarjeta. Las transferencias que <b>te hacen</b> quedan como ingreso, no como gasto.
          </div>
          <div style={{ background: C.segBg, borderRadius: 12, padding: "10px 12px", fontSize: 12.5, lineHeight: 1.5, marginBottom: 12 }}>
            <b>Qué se lee:</b> solo correos de bancos y billeteras (y comprobantes de transferencia).
            <br />
            <b>Qué se guarda:</b> monto, fecha, comercio o persona, y tarjeta. El texto del correo no se guarda.
            <br />
            <b>Quién lo ve:</b> solo tú. Nadie más del hogar.
            <br />
            <b>Cómo se procesa:</b> el texto se envía a Kasa y a Google Gemini (IA) solo para leerlo.
            <br />
            <b>Tu clave del banco:</b> nunca se pide ni se usa.
            <br />
            Puedes desactivarlo cuando quieras.
          </div>
          <label style={check}>
            <input type="checkbox" checked={readPdfs} onChange={(e) => setReadPdfs(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1, accentColor: "var(--c-green)" }} />
            <span>
              También leer <b>cartolas y comprobantes en PDF</b> adjuntos (opcional).
              <span style={{ display: "block", fontSize: 12, color: C.textMuted }}>Los PDF con clave no se pueden leer: para esos, saca una captura de pantalla y súbela en “Subir cartola”.</span>
            </span>
          </label>
          <label style={check}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1, accentColor: "var(--c-green)" }} />
            <span>
              <b>Autorizo</b> a Kasa a leer los correos de mis bancos para anotar mis movimientos, como se explica arriba.
            </span>
          </label>
          <button
            className="ala-btn-primary ala-press"
            disabled={busy || !agree}
            onClick={async () => {
              setBusy(true);
              const k = await actions.newIngestKey(readPdfs);
              setBusy(false);
              if (k) setKey(k);
            }}
            style={{ width: "100%", padding: 13 }}
          >
            Activar
          </button>
          {ing?.connected && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 8 }}>Activarlo de nuevo crea un programa nuevo y desactiva el anterior.</div>}
        </>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------ Cartola
type BankType = "compra" | "ingreso" | "transferencia_recibida" | "transferencia_enviada" | "transferencia_propia" | "otro";
type Row = { ref: string; type: BankType; counterpart?: string; amount: number; merchant: string; last4: string; bank: string; date: string; bucket: string; on: boolean };

async function fileToPayload(f: File): Promise<{ fileDataUrl?: string; text?: string }> {
  if (/\.(csv|txt|tsv)$/i.test(f.name) || f.type.startsWith("text/")) return { text: (await f.text()).slice(0, 60_000) };
  const dataUrl = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
  return { fileDataUrl: dataUrl.replace(/^data:image\/jpg;/, "data:image/jpeg;") };
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

function StatementSheet({ data, actions, onClose }: { data: PersonalData; actions: PersonalActions; onClose: () => void }) {
  const accounts = data.accounts ?? [];
  const buckets = data.budget?.buckets?.length ? data.budget.buckets : DEFAULT_BUCKETS;
  const [account, setAccount] = useState<string | null>(accounts[0]?.id ?? null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");

  const upload = async (f: File) => {
    setErr(null);
    if (f.size > 4_000_000) {
      setErr("El archivo es muy grande (máximo 4 MB). Si es un PDF largo, descarga un mes a la vez.");
      return;
    }
    setBusy(true);
    setFileName(f.name);
    try {
      const payload = await fileToPayload(f);
      const res = await fetch("/api/cartola", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ ...payload, buckets: buckets.map((b) => b.name), accounts: accounts.map((a) => ({ name: a.name, bank: a.bank, last4: a.last4 })) }),
      });
      const j = (await res.json().catch(() => ({}))) as { items?: Omit<Row, "on">[]; error?: string };
      if (j.error || !j.items) setErr(j.error === "limite" ? "Subiste muchas cartolas seguidas. Espera un minuto." : (j.error ?? "No pude leer la cartola."));
      else if (!j.items.length) setErr("No encontré movimientos en ese archivo.");
      else setRows(j.items.map((x) => ({ ...x, on: x.type !== "transferencia_propia" && x.type !== "otro" })));
    } catch {
      setErr("No hay conexión. Intenta de nuevo.");
    }
    setBusy(false);
  };

  const chosen = rows?.filter((r) => r.on) ?? [];
  const isOut = (r: Row) => r.type === "compra" || r.type === "transferencia_enviada";
  const totalOut = chosen.filter(isOut).reduce((a, r) => a + r.amount, 0);
  const totalIn = chosen.filter((r) => r.type === "ingreso" || r.type === "transferencia_recibida").reduce((a, r) => a + r.amount, 0);

  return (
    <Sheet title="📄 Subir cartola" onClose={onClose}>
      {!rows ? (
        <>
          <div style={{ fontSize: 13.5, color: C.textMuted, lineHeight: 1.45, marginBottom: 12 }}>
            Descarga la cartola o estado de cuenta desde la app o web de tu banco (PDF, foto o CSV). La IA lee todos los movimientos y tú eliges cuáles guardar. Los repetidos no se duplican.
          </div>
          {accounts.length > 0 && (
            <>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: C.textMuted, marginBottom: 6 }}>¿De qué cuenta o tarjeta es?</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
                {accounts.map((a) => (
                  <Chip key={a.id} on={account === a.id} onClick={() => setAccount(a.id)}>
                    {accountLabel(a)}
                  </Chip>
                ))}
                <Chip on={account === null} onClick={() => setAccount(null)}>
                  Otra
                </Chip>
              </div>
            </>
          )}
          <label className="ala-btn-primary ala-press" style={{ display: "block", textAlign: "center", padding: 13, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.7 : 1 }}>
            {busy ? `Leyendo ${fileName}… (puede tardar hasta 1 minuto)` : "Elegir archivo"}
            <input
              type="file"
              accept="application/pdf,image/*,.csv,.txt,text/csv"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
              style={{ display: "none" }}
            />
          </label>
          {err && <div style={{ fontSize: 13, color: C.red, marginTop: 10 }}>{err}</div>}
        </>
      ) : (
        <>
          <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 8 }}>
            Encontré {rows.length} movimientos. Revisa y desmarca lo que no quieras guardar (las transferencias entre tus cuentas vienen desmarcadas).
          </div>
          <div style={{ maxHeight: "48dvh", overflowY: "auto", margin: "0 -4px", padding: "0 4px" }}>
            {rows.map((r, i) => (
              <div key={r.ref + i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderTop: `1px solid ${C.border}`, opacity: r.on ? 1 : 0.5 }}>
                <input type="checkbox" checked={r.on} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} style={{ width: 18, height: 18, accentColor: "var(--c-green)" }} aria-label={`Guardar ${r.merchant}`} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.merchant || (r.type === "compra" ? "Compra" : "Movimiento")}</div>
                  <div style={{ fontSize: 11.5, color: C.textMuted, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <span>{r.date ? new Date(r.date.length <= 10 ? `${r.date}T12:00` : r.date).toLocaleDateString("es-CL", { day: "numeric", month: "short" }) : ""}</span>
                    {r.type === "compra" ? (
                      <select
                        value={buckets.some((b) => b.name === r.bucket) ? r.bucket : "Otros"}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, bucket: e.target.value } : x)))}
                        style={{ fontSize: 11.5, border: `1px solid ${C.border}`, borderRadius: 8, background: C.card, color: C.text, padding: "1px 4px" }}
                        aria-label="Categoría"
                      >
                        {buckets.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.emoji} {b.name}
                          </option>
                        ))}
                        {!buckets.some((b) => b.name === "Otros") && <option value="Otros">📦 Otros</option>}
                      </select>
                    ) : (
                      <span>{r.type === "ingreso" ? "💵 ingreso" : r.type === "transferencia_recibida" ? `🔁 te transfirieron${r.counterpart ? ` · ${r.counterpart}` : ""}` : r.type === "transferencia_enviada" ? `🔁 transferiste${r.counterpart ? ` a ${r.counterpart}` : ""}` : "🔁 entre tus cuentas"}</span>
                    )}
                  </div>
                </div>
                <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>
                  {isOut(r) ? "−" : r.type === "transferencia_propia" ? "" : "+"}
                  {money(r.amount)}
                </span>
              </div>
            ))}
          </div>
          <button
            className="ala-btn-primary ala-press"
            disabled={!chosen.length || busy}
            onClick={async () => {
              setBusy(true);
              const ok = await actions.importMoves(
                chosen.map((r) => {
                  const kind: MoveKind = isOut(r) ? "gasto" : "ingreso";
                  const transfer = r.type.startsWith("transferencia");
                  const who = r.counterpart || r.merchant;
                  const note = r.type === "transferencia_recibida" ? `Transferencia de ${who}` : r.type === "transferencia_enviada" ? `Transferencia a ${who}` : r.merchant;
                  const at = Date.parse(r.date.length <= 10 ? `${r.date}T12:00` : r.date) || Date.now();
                  return {
                    kind,
                    amount: Math.round(r.amount * 100) / 100,
                    note,
                    merchant: r.merchant,
                    transfer,
                    bucket: kind === "gasto" && !transfer ? r.bucket || "Otros" : kind === "gasto" ? "Otros" : null,
                    accountId: account,
                    at,
                    externalId: `cartola:${account ?? "x"}:${hash(`${new Date(at).toISOString().slice(0, 10)}|${r.amount}|${r.merchant.toLowerCase()}|${r.ref}`)}`,
                  };
                }),
              );
              setBusy(false);
              if (ok) onClose();
            }}
            style={{ width: "100%", padding: 13, marginTop: 12 }}
          >
            Guardar {chosen.length} {chosen.length === 1 ? "movimiento" : "movimientos"}
            {totalOut ? ` · −${money(totalOut)}` : ""}
            {totalIn ? ` · +${money(totalIn)}` : ""}
          </button>
          <div style={{ fontSize: 12, color: C.textMuted, marginTop: 8, lineHeight: 1.4 }}>Si un movimiento ya llegó por correo, puede quedar dos veces: revísalo en “Movimientos del mes”.</div>
        </>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------ Sección "Automático"
export function AutoSection({ data, actions }: { data: PersonalData; actions: PersonalActions }) {
  const [open, setOpen] = useState<null | "correo" | "cartola">(null);
  const ing = data.ingest;
  const fromEmail = data.moves.filter((m) => m.source === "correo" && Date.now() - m.at < 7 * 864e5).length;
  const tile = { display: "grid", gap: 2, padding: "12px", borderRadius: 14, border: `1px solid ${C.border}`, background: C.card, color: C.text, textAlign: "left", cursor: "pointer" } as const;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
      <button className="ala-press" style={tile} onClick={() => setOpen("correo")}>
        <span style={{ fontSize: 20 }}>📧</span>
        <span style={{ fontWeight: 800, fontSize: 13.5 }}>Correo del banco</span>
        <span style={{ fontSize: 11.5, color: ingestHealth(ing).state === "ok" ? C.green : ingestHealth(ing).state === "off" ? C.textMuted : C.red, fontWeight: 700 }}>
          {ingestHealth(ing).text}
          {ingestHealth(ing).state === "ok" && fromEmail ? ` · ${fromEmail} esta semana` : ""}
        </span>
      </button>
      <button className="ala-press" style={tile} onClick={() => setOpen("cartola")}>
        <span style={{ fontSize: 20 }}>📄</span>
        <span style={{ fontWeight: 800, fontSize: 13.5 }}>Subir cartola</span>
        <span style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>PDF, foto o CSV</span>
      </button>
      {open === "correo" && <ConnectEmailSheet data={data} actions={actions} onClose={() => setOpen(null)} />}
      {open === "cartola" && <StatementSheet data={data} actions={actions} onClose={() => setOpen(null)} />}
    </div>
  );
}
