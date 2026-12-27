// "Mi plata": la cuenta personal de cada usuario. Privada: solo la ve su dueño.
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { C, money } from "../lib/alacena";
import {
  DEFAULT_BUCKETS,
  freeOf,
  houseFor,
  monthKey,
  monthSummary,
  savingsByGoal,
  usePersonal,
  type Bucket,
  type MoveKind,
  type PersonalActions,
  type PersonalData,
  type PersonalFixed,
  type PersonalGoal,
  type PersonalMove,
} from "../lib/personal";
import { vibrate } from "../lib/sound";
import { Segmented } from "../components/ui";
import { AutoSection, CuentasSection, accountLabel } from "./MisCuentas";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const card: CSSProperties = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, marginBottom: 12 };
const label: CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted };
const GOAL_EMOJIS = ["🐷", "✈️", "🏠", "🚗", "💻", "🎓", "💍", "🎁", "🛟", "🎯"];

/** "200.000", "200000", "12,5" → número. */
export function parseAmount(s: string): number {
  const t = s.replace(/[^\d.,]/g, "");
  if (!t) return 0;
  // Con coma decimal (12,5) o puntos de miles (200.000).
  const n = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
  return Number(n) || 0;
}

const hint: CSSProperties = { fontSize: 13, color: C.textMuted, lineHeight: 1.45, margin: "0 4px 12px" };

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="ala-card" style={card}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <div style={label}>{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // Se dibuja sobre toda la app (sobre la barra inferior y el botón del asistente).
  return createPortal(
    <div className="ala-sheet-backdrop" onClick={onClose}>
      <div className="ala-sheet ala-sheet-small" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title} style={{ padding: "16px 16px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{title}</div>
          <button className="ala-icon-btn" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Monto de un gasto solo para un mes: “este mes llegó distinto”, sin cambiar el habitual. */
export function MonthAmount({ monthName, amount, usual, custom, label: title = "Monto", onSave }: { monthName: string; amount: number; usual: number; custom: boolean; label?: string; onSave: (n: number | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(String(amount));
  return (
    <div style={{ border: `1px solid ${custom ? C.gold : C.border}`, borderRadius: 12, padding: "10px 12px", marginBottom: 10 }}>
      {!editing ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, color: C.textMuted, fontWeight: 700 }}>
              {title} de {monthName}
            </div>
            <div style={{ fontWeight: 900, fontSize: 18 }}>{money(amount)}</div>
            <div style={{ fontSize: 12, color: custom ? C.gold : C.textMuted, fontWeight: custom ? 700 : 400 }}>
              {custom ? `Cambiado solo este mes · lo habitual es ${money(usual)}` : "Es lo habitual. Si este mes es distinto, cámbialo."}
            </div>
          </div>
          <button className="ala-chip" onClick={() => { setV(String(amount)); setEditing(true); }} style={{ padding: "6px 10px" }}>
            ✏️ Cambiar
          </button>
        </div>
      ) : (
        <>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>¿Cuánto es en {monthName}?</div>
          <AmountInput value={v} onChange={setV} autoFocus />
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button className="ala-btn-primary" disabled={!(parseAmount(v) >= 0) || !v.trim()} onClick={() => { const n = parseAmount(v); onSave(Math.round(n) === Math.round(usual) ? null : n); setEditing(false); }} style={{ flex: 1, padding: 10 }}>
              Guardar solo para {monthName}
            </button>
            <button className="ala-btn-secondary" onClick={() => setEditing(false)} style={{ padding: "0 12px" }}>
              Cancelar
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: C.textMuted, marginTop: 6 }}>Los demás meses siguen con {money(usual)}. Para cambiar lo habitual, usa “Editar”.</div>
        </>
      )}
      {custom && !editing && (
        <button className="ala-link" onClick={() => onSave(null)} style={{ fontSize: 12.5, marginTop: 6 }}>
          Volver a lo habitual ({money(usual)})
        </button>
      )}
    </div>
  );
}

export function AmountInput({ value, onChange, placeholder = "$0", autoFocus, big }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; big?: boolean }) {
  return (
    <input
      className="ala-input"
      inputMode="decimal"
      autoFocus={autoFocus}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: "100%", boxSizing: "border-box", ...(big ? { fontSize: 28, fontWeight: 900, textAlign: "center", padding: "14px 12px" } : {}) }}
    />
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: `1.5px solid ${on ? C.green : C.border}`,
        background: on ? C.greenSoft : C.card,
        color: C.text,
        borderRadius: 999,
        padding: "7px 12px",
        fontSize: 13,
        fontWeight: 700,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

// ------------------------------------------------------------ Configuración de lo libre del mes
function Check({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13.5, cursor: "pointer", lineHeight: 1.35 }}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1, accentColor: "var(--c-green)" }} />
      <span>{children}</span>
    </label>
  );
}

function BudgetForm({ data, actions, onDone, first }: { data: PersonalData; actions: PersonalActions; onDone: () => void; first?: boolean }) {
  const b = data.budget;
  const [free, setFree] = useState(b?.freeAmount != null ? String(b.freeAmount) : "");
  const [income, setIncome] = useState(b?.income != null ? String(b.income) : "");
  const [house, setHouse] = useState(b?.house != null ? String(b.house) : "");
  const [pct, setPct] = useState(b?.housePct != null ? String(b.housePct) : "");
  const [byPct, setByPct] = useState(b?.housePct != null);
  const [variable, setVariable] = useState(!!b?.variable);
  const [calc, setCalc] = useState(b ? b.freeAmount == null && b.income != null : true);
  const pctN = Math.min(100, parseAmount(pct));
  const houseN = byPct ? Math.round((parseAmount(income) * pctN) / 100) : parseAmount(house);
  const computed = Math.max(0, parseAmount(income) - houseN);
  const value = calc ? computed : parseAmount(free);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!(value > 0)) return;
        void actions.saveBudget({
          income: calc ? parseAmount(income) : null,
          house: calc && !byPct ? parseAmount(house) : null,
          housePct: calc && byPct ? pctN : null,
          variable,
          freeAmount: calc ? null : value,
          buckets: b?.buckets?.length ? b.buckets : DEFAULT_BUCKETS,
        });
        onDone();
      }}
    >
      <div style={{ fontSize: 14, lineHeight: 1.45, marginBottom: 12 }}>
        {first ? "Empecemos: " : ""}¿Cuánto te queda <b>libre al mes</b> después de aportar a la casa?
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        <Chip on={calc} onClick={() => setCalc(true)}>
          Calcularlo con mi sueldo
        </Chip>
        <Chip on={!calc} onClick={() => setCalc(false)}>
          Ya sé cuánto
        </Chip>
      </div>
      {!calc ? (
        <AmountInput value={free} onChange={setFree} placeholder="Ej: 200.000" autoFocus big />
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          <label style={{ fontSize: 12.5, fontWeight: 700, color: C.textMuted }}>
            {variable ? "Lo que ganas en un mes normal (aprox.)" : "Lo que ganas al mes"}
            <AmountInput value={income} onChange={setIncome} placeholder="Ej: 800.000" autoFocus />
          </label>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: C.textMuted, marginBottom: 4 }}>Lo que aportas a la casa</div>
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <Chip on={!byPct} onClick={() => setByPct(false)}>
                Monto fijo
              </Chip>
              <Chip on={byPct} onClick={() => setByPct(true)}>
                % de mi sueldo
              </Chip>
            </div>
            {byPct ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input className="ala-input" inputMode="decimal" placeholder="Ej: 70" value={pct} onChange={(e) => setPct(e.target.value)} style={{ width: 90 }} aria-label="Porcentaje del sueldo" />
                <span style={{ fontSize: 14 }}>% = {money(houseN)}</span>
              </div>
            ) : (
              <AmountInput value={house} onChange={setHouse} placeholder="Ej: 600.000" />
            )}
          </div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            Te quedan libres: <span style={{ fontWeight: 900 }}>{money(computed)}</span>
          </div>
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <Check on={variable} onChange={setVariable}>
          {calc ? "Mi sueldo cambia de un mes a otro" : "Lo que me queda cambia de un mes a otro"}
          <span style={{ display: "block", fontSize: 12, color: C.textMuted }}>Cada mes te pregunto cuánto fue, y mientras tanto uso este monto como estimado.</span>
        </Check>
      </div>
      <div style={{ fontSize: 12, color: C.textMuted, margin: "10px 0 14px", lineHeight: 1.4 }}>🔒 Solo tú ves esta sección. Nadie más del hogar puede verla.</div>
      <button className="ala-btn-primary ala-press" type="submit" disabled={!(value > 0)} style={{ width: "100%", padding: "13px" }}>
        {first ? "Empezar" : "Guardar"}
      </button>
    </form>
  );
}

/** Lo de un mes puntual: sueldo distinto, aporte distinto o libre distinto. */
function MonthForm({ data, actions, start, onDone }: { data: PersonalData; actions: PersonalActions; start: number; onDone: () => void }) {
  const b = data.budget!;
  const key = monthKey(start);
  const name = MONTHS[new Date(start).getMonth()];
  const current = (data.months ?? []).find((m) => m.month === key);
  const calc = b.income != null || b.freeAmount == null;
  const [income, setIncome] = useState(String(current?.income ?? b.income ?? ""));
  const [houseTxt, setHouseTxt] = useState(current?.house != null ? String(current.house) : "");
  const [free, setFree] = useState(String(current?.freeAmount ?? b.freeAmount ?? ""));
  const incomeN = parseAmount(income);
  const autoHouse = houseFor(b, incomeN);
  const houseN = houseTxt.trim() ? parseAmount(houseTxt) : autoHouse;
  const result = calc ? incomeN - houseN : parseAmount(free);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void actions.saveMonth(
          calc
            ? { month: key, income: incomeN, house: houseTxt.trim() ? houseN : null, freeAmount: null }
            : { month: key, income: null, house: null, freeAmount: parseAmount(free) },
        );
        onDone();
      }}
    >
      {calc ? (
        <div style={{ display: "grid", gap: 10 }}>
          <label style={{ fontSize: 12.5, fontWeight: 700, color: C.textMuted }}>
            ¿Cuánto ganaste en {name}?
            <AmountInput value={income} onChange={setIncome} autoFocus big />
          </label>
          <label style={{ fontSize: 12.5, fontWeight: 700, color: C.textMuted }}>
            Aporte a la casa este mes
            <AmountInput value={houseTxt} onChange={setHouseTxt} placeholder={`${money(autoHouse)}${b.housePct != null ? ` (${b.housePct}% del sueldo)` : " (lo de siempre)"}`} />
          </label>
        </div>
      ) : (
        <label style={{ fontSize: 12.5, fontWeight: 700, color: C.textMuted }}>
          ¿Cuánto te quedó libre en {name}?
          <AmountInput value={free} onChange={setFree} autoFocus big />
        </label>
      )}
      <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 12, color: result < 0 ? C.red : C.text }}>
        {result < 0 ? `⚠️ No alcanza para el aporte a la casa: faltan ${money(-result)}` : `Te quedan libres: ${money(result)}`}
      </div>
      <button className="ala-btn-primary ala-press" type="submit" style={{ width: "100%", padding: "13px", marginTop: 14 }}>
        Guardar para {name}
      </button>
      {current && (
        <button
          type="button"
          className="ala-btn-secondary"
          onClick={() => {
            void actions.clearMonth(key);
            onDone();
          }}
          style={{ width: "100%", padding: 11, marginTop: 8 }}
        >
          Usar lo de siempre
        </button>
      )}
    </form>
  );
}

// ------------------------------------------------------------ Agregar gasto / ingreso / ahorro
function MoveSheet({ kind, data, actions, goalId, onClose }: { kind: MoveKind; data: PersonalData; actions: PersonalActions; goalId?: string | null; onClose: () => void }) {
  const buckets = data.budget?.buckets?.length ? data.budget.buckets : DEFAULT_BUCKETS;
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [bucket, setBucket] = useState<string>(buckets[0]?.name ?? "Otros");
  const [goal, setGoal] = useState<string | null>(goalId !== undefined ? goalId : (data.goals[0]?.id ?? null));
  const accounts = data.accounts ?? [];
  const [account, setAccount] = useState<string | null>(accounts.find((a) => a.purpose === (kind === "ahorro" || kind === "retiro" ? "ahorro" : "personal"))?.id ?? null);
  const title = kind === "gasto" ? "Anotar un gasto" : kind === "ingreso" ? "Entró plata extra" : kind === "ahorro" ? "Guardar en ahorro" : "Sacar del ahorro";
  const n = parseAmount(amount);
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!(n > 0)) return;
          vibrate(10);
          const goalId = kind === "ahorro" || kind === "retiro" ? goal : null;
          if (account === CASH) void actions.cashAccount().then((id) => actions.addMove({ kind, amount: n, note: note.trim(), bucket: kind === "gasto" ? bucket : null, fixedId: null, goalId, accountId: id }));
          else void actions.addMove({ kind, amount: n, note: note.trim(), bucket: kind === "gasto" ? bucket : null, fixedId: null, goalId, accountId: account });
          onClose();
        }}
      >
        <AmountInput value={amount} onChange={setAmount} autoFocus big />
        <input
          className="ala-input"
          placeholder={kind === "gasto" ? "¿En qué? (opcional)" : kind === "ingreso" ? "¿De dónde? (opcional)" : "Nota (opcional)"}
          value={note}
          maxLength={120}
          onChange={(e) => setNote(e.target.value)}
          style={{ width: "100%", boxSizing: "border-box", marginTop: 8 }}
        />
        {kind === "gasto" && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
            {buckets.map((b) => (
              <Chip key={b.name} on={bucket === b.name} onClick={() => setBucket(b.name)}>
                {b.emoji} {b.name}
              </Chip>
            ))}
          </div>
        )}
        {(accounts.length > 0 || kind === "gasto" || kind === "ingreso") && (
          <>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.textMuted, margin: "12px 0 6px" }}>{kind === "gasto" ? "¿Con qué pagaste?" : kind === "ingreso" ? "¿A qué cuenta llegó?" : "¿En qué cuenta?"}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {(kind === "gasto" || kind === "ingreso") && !accounts.some((a) => a.kind === "efectivo") && (
                <Chip on={account === CASH} onClick={() => setAccount(CASH)}>
                  💵 Efectivo
                </Chip>
              )}
              {accounts.map((a) => (
                <Chip key={a.id} on={account === a.id} onClick={() => setAccount(a.id)}>
                  {accountLabel(a)}
                </Chip>
              ))}
              <Chip on={account === null} onClick={() => setAccount(null)}>
                Sin indicar
              </Chip>
            </div>
          </>
        )}
        {(kind === "ahorro" || kind === "retiro") && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
            {data.goals.map((g) => (
              <Chip key={g.id} on={goal === g.id} onClick={() => setGoal(g.id)}>
                {g.emoji} {g.name}
              </Chip>
            ))}
            <Chip on={goal === null} onClick={() => setGoal(null)}>
              🐷 Ahorro general
            </Chip>
          </div>
        )}
        <button className="ala-btn-primary ala-press" type="submit" disabled={!(n > 0)} style={{ width: "100%", padding: "13px", marginTop: 16 }}>
          Guardar {n > 0 ? money(n) : ""}
        </button>
      </form>
    </Sheet>
  );
}

// ------------------------------------------------------------ Categorías con tope
function BucketsSheet({ data, actions, onClose }: { data: PersonalData; actions: PersonalActions; onClose: () => void }) {
  const [list, setList] = useState<Array<Bucket & { text: string }>>(() =>
    (data.budget?.buckets?.length ? data.budget.buckets : DEFAULT_BUCKETS).map((b) => ({ ...b, text: b.limit ? String(b.limit) : "" })),
  );
  const [newName, setNewName] = useState("");
  return (
    <Sheet title="Categorías y topes" onClose={onClose}>
      <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 10, lineHeight: 1.4 }}>Ponle un tope al mes a cada categoría (opcional) y te avisamos cuando te acerques.</div>
      {list.map((b, i) => (
        <div key={b.name} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 20 }}>{b.emoji}</span>
          <span style={{ flex: 1, fontWeight: 700, fontSize: 14 }}>{b.name}</span>
          <input
            className="ala-input"
            inputMode="decimal"
            placeholder="Sin tope"
            value={b.text}
            onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
            style={{ width: 110 }}
            aria-label={`Tope de ${b.name}`}
          />
          <button type="button" className="ala-icon-btn" aria-label={`Quitar ${b.name}`} onClick={() => setList(list.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = newName.trim().slice(0, 30);
          if (!name || list.some((b) => b.name.toLowerCase() === name.toLowerCase())) return;
          setList([...list, { name, emoji: "🏷️", text: "" }]);
          setNewName("");
        }}
        style={{ display: "flex", gap: 6, marginTop: 4 }}
      >
        <input className="ala-input" placeholder="Nueva categoría" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ flex: 1 }} />
        <button className="ala-btn-secondary" type="submit" style={{ padding: "0 14px" }}>
          Agregar
        </button>
      </form>
      <button
        className="ala-btn-primary ala-press"
        onClick={() => {
          const buckets = list.slice(0, 20).map(({ name, emoji, text }) => ({ name, emoji, limit: parseAmount(text) || null }));
          if (data.budget) void actions.saveBudget({ ...data.budget, buckets: buckets.length ? buckets : DEFAULT_BUCKETS });
          onClose();
        }}
        style={{ width: "100%", padding: "13px", marginTop: 16 }}
      >
        Guardar
      </button>
    </Sheet>
  );
}

function GoalForm({ actions, onDone }: { actions: PersonalActions; onDone: () => void }) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [emoji, setEmoji] = useState("🐷");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        void actions.addGoal(name.trim(), emoji, parseAmount(target) || null);
        onDone();
      }}
      style={{ borderTop: `1px solid ${C.border}`, paddingTop: 10, marginTop: 6 }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
        {GOAL_EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => setEmoji(e)} aria-label={`Ícono ${e}`} style={{ fontSize: 20, border: `1.5px solid ${emoji === e ? C.green : "transparent"}`, background: "transparent", borderRadius: 10, padding: 3, cursor: "pointer" }}>
            {e}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <input className="ala-input" autoFocus placeholder="¿Para qué ahorras?" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} style={{ flex: 1.4 }} />
        <input className="ala-input" inputMode="decimal" placeholder="Meta $" value={target} onChange={(e) => setTarget(e.target.value)} style={{ flex: 1, width: 0 }} />
      </div>
      <button className="ala-btn-primary" type="submit" disabled={!name.trim()} style={{ width: "100%", padding: 11, marginTop: 8 }}>
        Crear meta
      </button>
    </form>
  );
}

const KIND_ICON: Record<MoveKind, string> = { gasto: "💸", ingreso: "💵", ahorro: "🐷", retiro: "↩️" };

const CASH = "__efectivo__";
type Choice = "gasto" | "fijo" | "ingreso" | "no_cuenta";
/** El usuario define qué es cada movimiento que Kasa detectó (o cambia lo que ya había elegido). */
export function ClassifySheet({ m, data, actions, onClose, onNext, left }: { m: PersonalMove; data: PersonalData; actions: PersonalActions; onClose: () => void; onNext?: () => void; left?: number }) {
  const init: Choice = m.ignored ? "no_cuenta" : m.fixedId ? "fijo" : m.kind === "ingreso" ? "ingreso" : "gasto";
  const [choice, setChoice] = useState<Choice>(init);
  const buckets = data.budget?.buckets?.length ? data.budget.buckets : DEFAULT_BUCKETS;
  const [bucket, setBucket] = useState(m.bucket && buckets.some((b) => b.name === m.bucket) ? m.bucket : (buckets[buckets.length - 1]?.name ?? "Otros"));
  const [fixedId, setFixedId] = useState<string | null>(m.fixedId ?? null);
  const who = (m.merchant || "").trim();
  const [remember, setRemember] = useState(false);
  const acc = m.accountId ? (data.accounts ?? []).find((a) => a.id === m.accountId) : null;
  const opt = (k: Choice, icon: string, title: string, desc: string) => (
    <button
      type="button"
      onClick={() => setChoice(k)}
      className="ala-press"
      style={{ display: "flex", gap: 10, alignItems: "center", width: "100%", textAlign: "left", padding: "10px 12px", marginBottom: 8, borderRadius: 14, cursor: "pointer", border: `1.5px solid ${choice === k ? C.green : C.border}`, background: choice === k ? C.greenSoft : C.card, color: C.text }}
    >
      <span style={{ fontSize: 22 }}>{icon}</span>
      <span>
        <b style={{ fontSize: 14 }}>{title}</b>
        <br />
        <span style={{ fontSize: 12, color: C.textMuted }}>{desc}</span>
      </span>
    </button>
  );
  const save = async () => {
    if (choice === "fijo" && !fixedId) return;
    vibrate(10);
    await actions.classifyMove(m, choice === "fijo" ? { action: "gasto", fixedId } : choice === "gasto" ? { action: "gasto", bucket } : { action: choice }, remember && choice !== "fijo" && !!m.whoKey);
    if (onNext) onNext();
    else onClose();
  };
  return (
    <Sheet title={m.review ? "🔎 ¿Qué es este movimiento?" : "✏️ Cambiar movimiento"} onClose={onClose}>
      <div style={{ textAlign: "center", marginBottom: 12 }}>
        <div style={{ fontSize: 28, fontWeight: 900 }}>{money(m.amount)}</div>
        <div style={{ fontWeight: 700, fontSize: 14.5 }}>{m.note || who || "Movimiento"}</div>
        <div style={{ fontSize: 12, color: C.textMuted }}>
          {[acc ? accountLabel(acc) : null, m.source === "aviso" ? "📱 notificación" : m.source === "correo" ? "📧 correo" : m.source === "cartola" ? "📄 cartola" : null, new Date(m.at).toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" })].filter(Boolean).join(" · ")}
        </div>
        {m.review ? <div style={{ fontSize: 12, color: C.textMuted, marginTop: 4 }}>Kasa cree que es {m.ignored ? "entre tus cuentas" : m.kind === "ingreso" ? "un ingreso" : "un gasto"}. Tú decides.</div> : null}
      </div>
      {opt("gasto", "💸", "Gasto mío", "Lo pagué yo: resta de mi plata.")}
      {choice === "gasto" && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "-2px 0 10px" }}>
          {buckets.map((b) => (
            <Chip key={b.name} on={bucket === b.name} onClick={() => setBucket(b.name)}>
              {b.emoji} {b.name}
            </Chip>
          ))}
        </div>
      )}
      {data.fixed.length > 0 && opt("fijo", "📌", "Pago de un gasto fijo", "Lo marca como pagado (teléfono, peluquería…).")}
      {choice === "fijo" && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "-2px 0 10px" }}>
          {data.fixed.map((f) => (
            <Chip key={f.id} on={fixedId === f.id} onClick={() => setFixedId(f.id)}>
              {f.emoji ?? "📌"} {f.name} · {money(f.amount)}
            </Chip>
          ))}
        </div>
      )}
      {opt("ingreso", "💵", "Ingreso", "Me pagaron, me regalaron o me devolvieron plata mía.")}
      {opt("no_cuenta", "🔁", "No cuenta", "Entre mis cuentas, o me pidieron pasarlo a otra cuenta. Ni gasto ni ingreso.")}
      {who && m.whoKey && choice !== "fijo" ? (
        <div style={{ margin: "6px 0 12px" }}>
          <Check on={remember} onChange={setRemember}>
            Hacer siempre esto con <b>{who}</b>
          </Check>
        </div>
      ) : null}
      <button className="ala-btn-primary ala-press" disabled={choice === "fijo" && !fixedId} onClick={() => void save()} style={{ width: "100%", padding: 13 }}>
        {onNext && left && left > 1 ? `Guardar y seguir (${left - 1} más)` : "Guardar"}
      </button>
    </Sheet>
  );
}

/** Aviso en el resumen: movimientos detectados que esperan que el usuario diga qué son. */
function ReviewCard({ data, actions }: { data: PersonalData; actions: PersonalActions }) {
  const pending = data.moves.filter((m) => m.review).sort((a, b) => b.at - a.at);
  const [i, setI] = useState<number | null>(null);
  if (!pending.length) return null;
  const cur = i != null ? pending[Math.min(i, pending.length - 1)] : null;
  return (
    <>
      <button className="ala-press" onClick={() => setI(0)} style={{ ...card, width: "100%", display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer", border: `1.5px solid ${C.gold}`, background: C.goldSoft, color: C.text }}>
        <span style={{ fontSize: 26 }}>🔎</span>
        <span style={{ flex: 1 }}>
          <b style={{ fontSize: 15 }}>
            {pending.length} {pending.length === 1 ? "movimiento detectado" : "movimientos detectados"} por revisar
          </b>
          <br />
          <span style={{ fontSize: 12.5, color: C.textMuted }}>Dime si es gasto, ingreso o no cuenta. Ya se suman como Kasa cree, hasta que lo confirmes.</span>
        </span>
        <span style={{ fontWeight: 800 }}>›</span>
      </button>
      {cur && <ClassifySheet key={cur.id} m={cur} data={data} actions={actions} left={pending.length} onClose={() => setI(null)} onNext={() => (pending.length > 1 ? setI(0) : setI(null))} />}
    </>
  );
}

function MoveRow({ m, data, onRemove, onOpen }: { m: PersonalMove; data: PersonalData; onRemove: () => void; onOpen?: () => void }) {
  const goal = m.goalId ? data.goals.find((g) => g.id === m.goalId) : null;
  const fixed = m.fixedId ? data.fixed.find((f) => f.id === m.fixedId) : null;
  const bucket = data.budget?.buckets.find((b) => b.name === m.bucket);
  const acc = m.accountId ? (data.accounts ?? []).find((a) => a.id === m.accountId) : null;
  const title =
    m.note ||
    (m.kind === "gasto" ? (fixed ? fixed.name : (m.bucket ?? "Gasto")) : m.kind === "ingreso" ? "Ingreso extra" : m.kind === "ahorro" ? `Ahorro${goal ? ` · ${goal.name}` : ""}` : `Saqué del ahorro${goal ? ` · ${goal.name}` : ""}`);
  const sub = [m.review ? "🔎 por revisar" : null, m.ignored ? "🔁 no cuenta" : null, m.kind === "gasto" ? (fixed ? "Gasto fijo" : bucket ? `${bucket.emoji} ${bucket.name}` : m.bucket) : null, (m.kind === "ahorro" || m.kind === "retiro") && goal && m.note ? `${goal.emoji} ${goal.name}` : null, acc ? accountLabel(acc) : null, m.source === "correo" ? "📧 auto" : m.source === "aviso" ? "📱 auto" : m.source === "cartola" ? "📄 cartola" : null, new Date(m.at).toLocaleDateString("es-CL", { day: "numeric", month: "short" })]
    .filter(Boolean)
    .join(" · ");
  const sign = m.kind === "ingreso" || m.kind === "retiro" ? "+" : "−";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.border}`, opacity: m.ignored ? 0.6 : 1 }}>
      <span style={{ fontSize: 18, width: 24, textAlign: "center" }} aria-hidden>
        {m.review ? "🔎" : m.isTransfer || m.ignored ? "🔁" : KIND_ICON[m.kind]}
      </span>
      <div style={{ flex: 1, minWidth: 0, cursor: onOpen && (m.kind === "gasto" || m.kind === "ingreso") ? "pointer" : undefined }} onClick={onOpen && (m.kind === "gasto" || m.kind === "ingreso") ? onOpen : undefined} title={onOpen ? "Toca para decir qué es" : undefined}>
        <div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
        <div style={{ fontSize: 11.5, color: C.textMuted }}>{sub}</div>
      </div>
      <span style={{ fontWeight: 800, whiteSpace: "nowrap", textDecoration: m.ignored ? "line-through" : undefined }}>
        {sign}
        {money(m.amount)}
      </span>
      <button
        aria-label="Borrar movimiento"
        onClick={() => window.confirm("¿Borrar este movimiento?") && onRemove()}
        style={{ border: "none", background: "transparent", color: C.textMuted, fontSize: 14, cursor: "pointer", padding: 4 }}
      >
        ✕
      </button>
    </div>
  );
}

// ------------------------------------------------------------ Pantalla
const FIXED_EMOJIS = ["📌", "📱", "💇", "💅", "🏋️", "📺", "🎵", "☁️", "🚌", "⛽", "🎓", "💊", "🐶", "💳", "🏦", "🎮"];

function FixedForm({ f, data, actions, onClose }: { f: PersonalFixed | null; data: PersonalData; actions: PersonalActions; onClose: () => void }) {
  const [name, setName] = useState(f?.name ?? "");
  const [emoji, setEmoji] = useState(f?.emoji ?? "📌");
  const [amount, setAmount] = useState(f ? String(f.amount) : "");
  const [dueDay, setDueDay] = useState(f?.dueDay ? String(f.dueDay) : "");
  const [detail, setDetail] = useState(f?.detail ?? "");
  const [accountId, setAccountId] = useState<string | null>(f?.accountId ?? null);
  const [busy, setBusy] = useState(false);
  const d = Number(dueDay);
  return (
    <Sheet title={f ? "Editar gasto fijo" : "Nuevo gasto fijo"} onClose={onClose}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
        {FIXED_EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => setEmoji(e)} aria-label={e} style={{ fontSize: 20, width: 36, height: 36, borderRadius: 10, border: `2px solid ${emoji === e ? C.green : "transparent"}`, background: C.segBg, cursor: "pointer" }}>
            {e}
          </button>
        ))}
      </div>
      <input className="ala-input" placeholder="Ej: Teléfono, Peluquería, Netflix" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} style={{ width: "100%", boxSizing: "border-box", marginBottom: 8 }} />
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        <div style={{ flex: 1.3 }}>
          <AmountInput value={amount} onChange={setAmount} placeholder="$ habitual al mes" />
        </div>
        <input className="ala-input" inputMode="numeric" placeholder="Vence el día…" value={dueDay} onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))} style={{ flex: 1, width: 0 }} />
      </div>
      <textarea className="ala-input" placeholder="Detalle (opcional): plan, n° de cliente, dónde se paga…" value={detail} maxLength={300} rows={2} onChange={(e) => setDetail(e.target.value)} style={{ width: "100%", boxSizing: "border-box", marginBottom: 8, resize: "vertical", fontFamily: "inherit" }} />
      {(data.accounts?.length ?? 0) > 0 && (
        <>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: C.textMuted, marginBottom: 6 }}>¿Con qué lo pagas?</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
            {data.accounts!.map((a) => (
              <Chip key={a.id} on={accountId === a.id} onClick={() => setAccountId(accountId === a.id ? null : a.id)}>
                {accountLabel(a)}
              </Chip>
            ))}
          </div>
        </>
      )}
      <button
        className="ala-btn-primary ala-press"
        disabled={busy || !name.trim() || !(parseAmount(amount) > 0)}
        onClick={async () => {
          setBusy(true);
          const ok = await actions.saveFixed({ id: f?.id, name, amount: parseAmount(amount), emoji, dueDay: d >= 1 && d <= 31 ? d : null, detail: detail || null, accountId });
          setBusy(false);
          if (ok) onClose();
        }}
        style={{ width: "100%", padding: 13 }}
      >
        Guardar
      </button>
    </Sheet>
  );
}

function FixedDetailSheet(p: {
  f: PersonalFixed;
  got: number;
  paid: boolean;
  due: string | null;
  pays: PersonalMove[];
  canPay: boolean;
  accountName: string | null;
  onPay: (n: number) => void;
  onRemovePay: (id: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
  usual: number;
  monthName: string;
  onMonthAmount: (n: number | null) => void;
}) {
  const [other, setOther] = useState("");
  const left = Math.max(0, p.f.amount - p.got);
  const box = { background: C.segBg, borderRadius: 12, padding: "8px 10px" } as const;
  return (
    <Sheet title={`${p.f.emoji ?? "📌"} ${p.f.name}`} onClose={p.onClose}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
        <div style={box}>
          <div style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>Pagado</div>
          <div style={{ fontWeight: 900, fontSize: 16 }}>{money(p.got)}</div>
        </div>
        <div style={box}>
          <div style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>{p.paid ? "Estado" : "Falta pagar"}</div>
          <div style={{ fontWeight: 900, fontSize: 16 }}>{p.paid ? "✓ Pagado" : money(left)}</div>
        </div>
      </div>
      <MonthAmount monthName={p.monthName} amount={p.f.amount} usual={p.usual} custom={p.f.amount !== p.usual} onSave={p.onMonthAmount} />
      <div style={{ fontSize: 12.5, color: C.textMuted, marginBottom: 10 }}>
        {[p.f.dueDay ? `Vence el día ${p.f.dueDay} de cada mes` : "Sin fecha de vencimiento", p.accountName ? `Se paga con ${p.accountName}` : null, !p.paid && p.due ? p.due : null].filter(Boolean).join(" · ")}
      </div>
      {p.f.detail && <div style={{ fontSize: 13.5, background: C.segBg, borderRadius: 10, padding: "8px 10px", marginBottom: 12, whiteSpace: "pre-wrap", lineHeight: 1.45 }}>{p.f.detail}</div>}
      {!p.paid && p.canPay && (
        <>
          <button className="ala-btn-primary ala-press" onClick={() => p.onPay(Math.max(1, left))} style={{ width: "100%", padding: 12, marginBottom: 8 }}>
            ✓ Marcar pagado ({money(left)})
          </button>
          <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
            <div style={{ flex: 1 }}>
              <AmountInput value={other} onChange={setOther} placeholder="Pagué otro monto…" />
            </div>
            <button className="ala-btn-secondary" disabled={!(parseAmount(other) > 0)} onClick={() => p.onPay(parseAmount(other))} style={{ padding: "0 14px" }}>
              Anotar
            </button>
          </div>
        </>
      )}
      {p.pays.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ ...label, marginBottom: 4 }}>Pagos de este mes</div>
          {p.pays.map((m) => (
            <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderTop: `1px solid ${C.border}`, fontSize: 13.5 }}>
              <span style={{ flex: 1 }}>{new Date(m.at).toLocaleDateString("es-CL", { day: "numeric", month: "long" })}</span>
              <b>{money(m.amount)}</b>
              <button aria-label="Borrar pago" onClick={() => window.confirm("¿Borrar este pago?") && p.onRemovePay(m.id)} style={{ border: "none", background: "transparent", color: C.textMuted, cursor: "pointer" }}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <button className="ala-link" onClick={p.onEdit} style={{ fontSize: 13.5 }}>
          ✏️ Editar
        </button>
        <button className="ala-link" onClick={p.onDelete} style={{ fontSize: 13.5, color: C.red }}>
          Quitar
        </button>
      </div>
    </Sheet>
  );
}

export function MiPlata({ userId }: { userId: string }) {
  const { data, loaded, error, actions } = usePersonal(userId);
  const [offset, setOffset] = useState(0);
  const [sheet, setSheet] = useState<null | { kind: MoveKind; goalId?: string | null } | "budget" | "buckets" | "month">(null);
  const [addingGoal, setAddingGoal] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [fixedSheet, setFixedSheet] = useState<null | { edit: PersonalFixed | null } | { detail: PersonalFixed }>(null);
  const [view, setView] = useState<"resumen" | "movimientos" | "cuentas" | "ahorros">("resumen");
  const [editMove, setEditMove] = useState<PersonalMove | null>(null);

  const s = useMemo(() => monthSummary(data, offset), [data, offset]);
  const prev = useMemo(() => monthSummary(data, offset + 1), [data, offset]);
  const savings = useMemo(() => savingsByGoal(data), [data]);
  const totalSaved = [...savings.values()].reduce((a, v) => a + v, 0);
  const free = freeOf(data.budget);
  const month = new Date(s.start);
  const prevName = MONTHS[new Date(prev.start).getMonth()];
  const prevLeftoverNote = `Sobró en ${prevName}`;
  const prevHandled = data.moves.some((m) => m.kind === "ahorro" && m.note === prevLeftoverNote && m.at >= prev.start && m.at < prev.end);
  const showLeftover = offset === 0 && free != null && prev.moves.length > 0 && prev.left > 0 && !prevHandled;

  if (!loaded) return <div style={{ padding: 30, textAlign: "center", color: C.textMuted }}>Cargando…</div>;
  if (free == null)
    return (
      <div className="ala-card" style={card}>
        <BudgetForm data={data} actions={actions} onDone={() => undefined} first />
      </div>
    );

  const fixedPaidAmount = s.spent - s.variable;
  const fijos = fixedPaidAmount + s.fixedPending;
  const ahorroNeto = Math.max(0, s.saved - s.withdrawn);
  const base = s.free + s.extra + Math.max(0, s.withdrawn - s.saved);
  const segs = [
    { key: "fijos", name: "Gastos fijos", value: fijos, color: C.blue },
    { key: "gastos", name: "Gastado", value: s.variable, color: C.clay },
    { key: "ahorro", name: "Ahorrado", value: ahorroNeto, color: C.green },
    { key: "queda", name: "Te queda", value: Math.max(0, s.left), color: C.segBg },
  ].filter((x) => x.value > 0);
  const segTotal = Math.max(1, segs.reduce((a, x) => a + x.value, 0));
  const buckets = data.budget?.buckets?.length ? data.budget.buckets : DEFAULT_BUCKETS;
  const bucketRows = [...buckets.map((b) => ({ ...b, spent: s.byBucket.get(b.name) ?? 0 })), ...[...s.byBucket.entries()].filter(([k]) => !buckets.some((b) => b.name === k)).map(([name, spent]) => ({ name, emoji: "🏷️", limit: null, spent }))].filter(
    (b) => b.spent > 0 || b.limit,
  );
  const bucketMax = Math.max(1, ...bucketRows.map((b) => Math.max(b.spent, b.limit ?? 0)));
  const list = showAll ? s.shown : s.shown.slice(0, 8);
  const today = new Date().getDate();
  const dueOf = (f: PersonalFixed) => {
    if (!s.isCurrent || !f.dueDay) return null;
    const diff = f.dueDay - today;
    return diff < 0 ? { text: `Venció el ${f.dueDay}`, tone: "red" as const } : diff === 0 ? { text: "Vence hoy", tone: "red" as const } : diff <= 3 ? { text: `Vence en ${diff} ${diff === 1 ? "día" : "días"}`, tone: "gold" as const } : { text: `Vence el ${f.dueDay}`, tone: "muted" as const };
  };
  const fixedLate = data.fixed.filter((f) => !s.fixedPaid.has(f.id) && dueOf(f)?.tone === "red");
  const payFixed = (f: PersonalFixed, amount: number) =>
    void actions.addMove({ kind: "gasto", amount, note: f.name, bucket: null, fixedId: f.id, goalId: null, accountId: f.accountId ?? null, at: s.isCurrent ? Date.now() : s.end - 60_000 });
  const toggleFixed = (f: PersonalFixed) => {
    vibrate(10);
    const mine = s.allMoves.filter((m) => m.fixedId === f.id && m.kind === "gasto");
    if (s.fixedPaid.has(f.id)) {
      if (window.confirm(`¿Desmarcar ${f.name} como pagado?`)) mine.forEach((m) => void actions.removeMove(m.id));
    } else payFixed(f, Math.max(1, f.amount - (s.fixedPaidAmt.get(f.id) ?? 0)));
  };

  return (
    <div>
      {error && (
        <div onClick={actions.clearError} style={{ fontSize: 13, background: C.redSoft, color: C.text, borderRadius: 12, padding: "8px 12px", marginBottom: 10 }}>
          {error}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <button className="ala-icon-btn" disabled={offset >= 11} onClick={() => setOffset(offset + 1)} aria-label="Mes anterior">
          ‹
        </button>
        <div style={{ fontWeight: 800, fontSize: 17, textTransform: "capitalize" }}>
          {MONTHS[month.getMonth()]} {month.getFullYear()}
        </div>
        <button className="ala-icon-btn" disabled={offset === 0} onClick={() => setOffset(offset - 1)} aria-label="Mes siguiente">
          ›
        </button>
      </div>

      {offset === 0 && <ReviewCard data={data} actions={actions} />}
      {/* ---------- Lo que queda ---------- */}
      <div className="ala-card" style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div style={label}>{s.isCurrent ? "Te queda" : "Te sobró"}</div>
          <button className="ala-link" onClick={() => setSheet("budget")} style={{ fontSize: 12.5 }}>
            Ajustar
          </button>
        </div>
        <div style={{ fontSize: 36, fontWeight: 900, letterSpacing: -0.8, marginTop: 2, color: s.left < 0 ? C.red : C.text }}>{s.left < 0 ? `−${money(-s.left)}` : money(s.left)}</div>
        <div style={{ fontSize: 13, color: C.textMuted }}>
          de {money(base)} libres{s.extra > 0 ? ` (incluye ${money(s.extra)} extra)` : ""}
          {s.info?.estimated ? " · estimado" : ""}
        </div>
        {s.info && (s.info.income != null || data.budget?.variable || s.info.custom) && (
          <button
            onClick={() => setSheet("month")}
            style={{ display: "flex", width: "100%", alignItems: "center", gap: 8, marginTop: 8, padding: "7px 10px", borderRadius: 10, border: `1px solid ${C.border}`, background: "transparent", color: C.text, fontSize: 12.5, cursor: "pointer", textAlign: "left" }}
          >
            <span style={{ flex: 1 }}>
              {s.info.income != null ? (
                <>
                  Sueldo {MONTHS[month.getMonth()]}: <b>{money(s.info.income)}</b>
                  {s.info.estimated ? " (estimado)" : ""} · Casa: <b>{money(s.info.house ?? 0)}</b>
                </>
              ) : (
                <>Libre de {MONTHS[month.getMonth()]}: <b>{money(s.info.free)}</b>{s.info.estimated ? " (estimado)" : ""}</>
              )}
            </span>
            <span style={{ color: C.green, fontWeight: 800 }}>Cambiar</span>
          </button>
        )}
        {s.info && s.info.short > 0 && (
          <div style={{ fontSize: 12.5, marginTop: 8, color: C.red, fontWeight: 700 }}>
            ⚠️ Este mes lo que ganaste no alcanza para tu aporte a la casa: faltan {money(s.info.short)}.
          </div>
        )}
        <div style={{ display: "flex", gap: 2, height: 14, marginTop: 12 }} role="img" aria-label={segs.map((x) => `${x.name} ${money(x.value)}`).join(", ")}>
          {segs.map((x, i) => (
            <div
              key={x.key}
              title={`${x.name}: ${money(x.value)}`}
              className="ala-bar"
              style={{
                flex: x.value,
                minWidth: 4,
                background: x.color,
                border: x.key === "queda" ? `1px solid ${C.border}` : "none",
                borderRadius: `${i === 0 ? 4 : 0}px ${i === segs.length - 1 ? 4 : 0}px ${i === segs.length - 1 ? 4 : 0}px ${i === 0 ? 4 : 0}px`,
              }}
            />
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", marginTop: 10 }}>
          {segs.map((x) => (
            <div key={x.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: x.color, border: x.key === "queda" ? `1px solid ${C.textMuted}` : "none", flexShrink: 0 }} />
              <span style={{ color: C.textMuted, flex: 1 }}>{x.name}</span>
              <span style={{ fontWeight: 800 }}>{Math.round((x.value / segTotal) * 100)}%</span>
            </div>
          ))}
        </div>
        {s.isCurrent && (
          <div style={{ fontSize: 13, marginTop: 12, padding: "8px 10px", borderRadius: 12, background: s.left < 0 ? C.redSoft : C.greenSoft, color: C.text, lineHeight: 1.4 }}>
            {s.left < 0
              ? `⚠️ Te pasaste por ${money(-s.left)}. Puedes sacar del ahorro o recortar gastos.`
              : `Puedes gastar ≈ ${money(Math.floor(s.perDay))} por día hasta fin de mes (${s.daysLeft} ${s.daysLeft === 1 ? "día" : "días"}).${s.fixedPending > 0 ? ` Ya reservé ${money(s.fixedPending)} para tus fijos.` : ""}`}
          </div>
        )}
      </div>

      {s.isCurrent && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 12 }}>
          {(
            [
              ["gasto", "💸", "Gasto"],
              ["ahorro", "🐷", "Ahorrar"],
              ["ingreso", "💵", "Ingreso"],
            ] as Array<[MoveKind, string, string]>
          ).map(([k, icon, text]) => (
            <button key={k} className="ala-card ala-press" onClick={() => setSheet({ kind: k })} style={{ ...card, marginBottom: 0, padding: "12px 6px", cursor: "pointer", display: "grid", justifyItems: "center", gap: 2, color: C.text }}>
              <span style={{ fontSize: 22 }}>{icon}</span>
              <span style={{ fontWeight: 800, fontSize: 13.5 }}>{text}</span>
            </button>
          ))}
        </div>
      )}

      {s.isCurrent && s.info?.estimated && (
        <div className="ala-card" style={{ ...card, background: C.blueSoft }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>💼 ¿Cuánto {s.info.income != null ? "ganaste" : "te quedó libre"} en {MONTHS[month.getMonth()]}?</div>
          <div style={{ fontSize: 13, color: C.textMuted, margin: "4px 0 10px", lineHeight: 1.4 }}>
            Tu {s.info.income != null ? "sueldo" : "monto libre"} cambia de un mes a otro. Mientras no me digas, calculo con {money(s.info.income ?? s.info.free)}.
          </div>
          <button className="ala-btn-primary ala-press" onClick={() => setSheet("month")} style={{ padding: "10px 16px" }}>
            Anotar el de este mes
          </button>
        </div>
      )}

      {showLeftover && (
        <div className="ala-card" style={{ ...card, background: C.goldSoft }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>🎉 En {prevName} te sobraron {money(prev.left)}</div>
          <div style={{ fontSize: 13, color: C.textMuted, margin: "4px 0 10px" }}>¿Lo guardas para que no se pierda en gastos?</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {[...data.goals.map((g) => ({ id: g.id as string | null, text: `${g.emoji} ${g.name}` })), { id: null, text: "🐷 Ahorro general" }].map((g) => (
              <Chip
                key={g.id ?? "general"}
                on={false}
                onClick={() => void actions.addMove({ kind: "ahorro", amount: Math.round(prev.left), note: prevLeftoverNote, bucket: null, fixedId: null, goalId: g.id, at: prev.end - 60_000 })}
              >
                {g.text}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <Segmented
        value={view}
        onChange={setView}
        options={[
          { id: "resumen", label: "📊 Resumen" },
          { id: "movimientos", label: "🧾 Movim." },
          { id: "cuentas", label: "💳 Cuentas" },
          { id: "ahorros", label: "🐷 Ahorros" },
        ]}
      />

      {view === "cuentas" && (
        <div className="ala-view">
          <div style={hint}>Tus tarjetas y cuentas: cuánto tiene cada una y para qué la usas. También puedes hacer que tus movimientos se anoten solos.</div>
          {s.isCurrent && <AutoSection data={data} actions={actions} />}
          <CuentasSection data={data} actions={actions} s={s} />
        </div>
      )}

      {view === "resumen" && (
      <div className="ala-view">

      {/* ---------- Gastos fijos ---------- */}
      <Section
        title="📌 Mis gastos fijos"
        right={
          <button className="ala-link" onClick={() => setFixedSheet({ edit: null })} style={{ fontSize: 12.5 }}>
            + Agregar
          </button>
        }
      >
        {data.fixed.length === 0 ? (
          <div style={{ fontSize: 13, color: C.textMuted }}>Teléfono, peluquería, gimnasio, suscripciones… lo que pagas todos los meses. Agrégalos con su monto y el día que vencen.</div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
              <div style={{ background: C.segBg, borderRadius: 12, padding: "8px 10px" }}>
                <div style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>✓ Pagado ({s.fixedPaid.size}/{data.fixed.length})</div>
                <div style={{ fontWeight: 900, fontSize: 16 }}>{money(s.fixedTotal - s.fixedPending)}</div>
              </div>
              <div style={{ background: fixedLate.length ? C.redSoft : C.segBg, borderRadius: 12, padding: "8px 10px" }}>
                <div style={{ fontSize: 11.5, color: C.textMuted, fontWeight: 700 }}>⏳ Falta pagar</div>
                <div style={{ fontWeight: 900, fontSize: 16 }}>{money(s.fixedPending)}</div>
              </div>
            </div>
            <div style={{ height: 8, background: C.segBg, borderRadius: 4, overflow: "hidden" }}>
              <div className="ala-bar" style={{ width: `${s.fixedTotal ? ((s.fixedTotal - s.fixedPending) / s.fixedTotal) * 100 : 0}%`, height: "100%", background: C.green, borderRadius: "0 4px 4px 0" }} />
            </div>
            {[
              ["Falta pagar", data.fixed.filter((f) => !s.fixedPaid.has(f.id)).sort((x, y) => (x.dueDay ?? 99) - (y.dueDay ?? 99))],
              ["Pagados", data.fixed.filter((f) => s.fixedPaid.has(f.id))],
            ].map(([title, list]) =>
              (list as PersonalFixed[]).length ? (
                <div key={title as string}>
                  <div style={{ ...label, fontSize: 11, margin: "12px 0 2px" }}>{title as string}</div>
                  {(list as PersonalFixed[]).map((f0) => {
                    const f = { ...f0, amount: s.fixedAmount.get(f0.id) ?? f0.amount };
                    const custom = f.amount !== f0.amount;
                    const paid = s.fixedPaid.has(f.id);
                    const got = s.fixedPaidAmt.get(f.id) ?? 0;
                    const due = paid ? null : dueOf(f);
                    const last = s.allMoves.find((m) => m.fixedId === f.id && m.kind === "gasto");
                    const acc = data.accounts?.find((x) => x.id === f.accountId);
                    return (
                      <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
                        <button
                          aria-label={paid ? `Marcar ${f.name} como no pagado` : `Marcar ${f.name} como pagado`}
                          disabled={!s.isCurrent && !paid}
                          onClick={() => toggleFixed(f)}
                          style={{ width: 28, height: 28, borderRadius: 99, border: `2px solid ${paid ? C.green : due?.tone === "red" ? C.red : C.border}`, background: paid ? C.green : "transparent", color: "#fff", fontWeight: 900, cursor: "pointer", flexShrink: 0 }}
                        >
                          {paid ? "✓" : ""}
                        </button>
                        <button onClick={() => setFixedSheet({ detail: f })} style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", padding: 0, textAlign: "left", color: C.text, cursor: "pointer" }}>
                          <div style={{ fontWeight: 700, fontSize: 14.5, color: paid ? C.textMuted : C.text }}>
                            {f.emoji ?? "📌"} {f.name}
                          </div>
                          <div style={{ fontSize: 12, color: paid || !due ? C.textMuted : due.tone === "red" ? C.red : due.tone === "gold" ? C.gold : C.textMuted, fontWeight: due && due.tone !== "muted" ? 700 : 400 }}>
                            {paid && last
                              ? `✓ Pagado el ${new Date(last.at).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}${acc ? ` · ${accountLabel(acc)}` : ""}`
                              : [got > 0 ? `Pagaste ${money(got)}, faltan ${money(f.amount - got)}` : null, due?.text ?? "Sin fecha de vencimiento", acc ? accountLabel(acc) : null].filter(Boolean).join(" · ")}
                          </div>
                          {f.detail && <div style={{ fontSize: 11.5, color: C.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.detail}</div>}
                        </button>
                        <span style={{ display: "grid", justifyItems: "end" }}>
                          <span style={{ fontWeight: 800, color: paid ? C.textMuted : C.text }}>{money(f.amount)}</span>
                          {custom && <span style={{ fontSize: 11, color: C.gold, fontWeight: 700, whiteSpace: "nowrap" }}>habitual {money(f0.amount)}</span>}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null,
            )}
            <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 8 }}>Toca el círculo cuando lo pagues. Toca el nombre para cambiar el monto de este mes (si llegó más o menos), ver el detalle o editarlo.</div>
          </>
        )}
      </Section>

      {/* ---------- En qué gasto ---------- */}
      <Section
        title="En qué gasto"
        right={
          <button className="ala-link" onClick={() => setSheet("buckets")} style={{ fontSize: 12.5 }}>
            Topes
          </button>
        }
      >
        {bucketRows.length === 0 ? (
          <div style={{ fontSize: 13, color: C.textMuted }}>Aún no anotas gastos este mes. Usa “💸 Gasto” y elige la categoría.</div>
        ) : (
          bucketRows.map((b) => {
            const over = b.limit ? b.spent > b.limit : false;
            const near = b.limit ? b.spent >= b.limit * 0.8 : false;
            return (
              <div key={b.name} style={{ marginBottom: 10 }} title={`${b.name}: ${money(b.spent)}${b.limit ? ` de ${money(b.limit)}` : ""}`}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, fontWeight: 600, gap: 8 }}>
                  <span>
                    {b.emoji} {b.name}
                  </span>
                  <span style={{ whiteSpace: "nowrap" }}>
                    {money(b.spent)}
                    {b.limit ? <span style={{ color: C.textMuted, fontWeight: 500 }}> / {money(b.limit)}</span> : null}
                  </span>
                </div>
                <div style={{ height: 8, marginTop: 4, position: "relative", background: b.limit ? C.segBg : "transparent", borderRadius: 4, width: b.limit ? `${(b.limit / bucketMax) * 100}%` : "100%" }}>
                  <div
                    className="ala-bar"
                    style={{ width: b.limit ? `${Math.min(100, (b.spent / b.limit) * 100)}%` : `${Math.max(2, (b.spent / bucketMax) * 100)}%`, height: "100%", background: over ? C.red : C.clay, borderRadius: "0 4px 4px 0" }}
                  />
                </div>
                {b.limit && (over || near) ? (
                  <div style={{ fontSize: 11.5, marginTop: 3, color: over ? C.red : C.textMuted, fontWeight: 700 }}>
                    {over ? `Te pasaste por ${money(b.spent - b.limit)}` : `Te quedan ${money(b.limit - b.spent)}`}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </Section>

      <Section title="Últimos movimientos" right={s.shown.length > 4 ? <button className="ala-link" onClick={() => setView("movimientos")} style={{ fontSize: 12.5 }}>Ver todos</button> : undefined}>
        {s.shown.length === 0 ? (
          <div style={{ fontSize: 13, color: C.textMuted }}>Sin movimientos todavía. Usa los botones de arriba para anotar.</div>
        ) : (
          s.shown.slice(0, 4).map((m) => <MoveRow key={m.id} m={m} data={data} onRemove={() => void actions.removeMove(m.id)} onOpen={() => setEditMove(m)} />)
        )}
      </Section>
      </div>
      )}

      {view === "ahorros" && (
      <div className="ala-view">
      <div style={hint}>Separa plata para tus metas. Lo que guardas aquí ya no cuenta como “libre”.</div>
      {/* ---------- Ahorros ---------- */}
      <Section title="Mis ahorros" right={<span style={{ fontWeight: 900, fontSize: 15 }}>{money(totalSaved)}</span>}>
        {data.goals.length === 0 && !savings.get("") && !addingGoal && (
          <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 6 }}>Crea una meta (viaje, emergencias, algo que quieres) y ve guardando de lo que te sobra.</div>
        )}
        {[...data.goals, ...(savings.get("") ? [{ id: "", name: "Ahorro general", emoji: "🐷", target: null } as PersonalGoal] : [])].map((g) => {
          const saved = savings.get(g.id) ?? 0;
          const pct = g.target ? Math.min(100, (saved / g.target) * 100) : null;
          return (
            <div key={g.id || "general"} style={{ padding: "9px 0", borderTop: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 20 }}>{g.emoji}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{g.name}</div>
                  <div style={{ fontSize: 12, color: C.textMuted }}>
                    {money(saved)}
                    {g.target ? ` de ${money(g.target)} · ${Math.round(pct!)}%` : ""}
                    {g.target && saved < g.target ? ` · faltan ${money(g.target - saved)}` : g.target ? " · ¡meta cumplida! 🎉" : ""}
                  </div>
                </div>
                {s.isCurrent && (
                  <>
                    <button className="ala-chip" onClick={() => setSheet({ kind: "ahorro", goalId: g.id || null })} style={{ padding: "5px 10px" }}>
                      + Guardar
                    </button>
                    {saved > 0 && (
                      <button className="ala-link" onClick={() => setSheet({ kind: "retiro", goalId: g.id || null })} style={{ fontSize: 12.5 }}>
                        Sacar
                      </button>
                    )}
                  </>
                )}
                {g.id && (
                  <button
                    aria-label={`Borrar meta ${g.name}`}
                    onClick={() => window.confirm(`¿Borrar la meta ${g.name}? Lo ahorrado pasa a “Ahorro general”.`) && void actions.removeGoal(g.id)}
                    style={{ border: "none", background: "transparent", color: C.textMuted, cursor: "pointer", padding: 4 }}
                  >
                    ✕
                  </button>
                )}
              </div>
              {pct !== null && (
                <div style={{ height: 8, background: C.segBg, borderRadius: 4, marginTop: 6, overflow: "hidden" }}>
                  <div className="ala-bar" style={{ width: `${Math.max(pct, saved > 0 ? 2 : 0)}%`, height: "100%", background: C.green, borderRadius: "0 4px 4px 0" }} />
                </div>
              )}
            </div>
          );
        })}
        {addingGoal ? (
          <GoalForm actions={actions} onDone={() => setAddingGoal(false)} />
        ) : (
          <button className="ala-link" onClick={() => setAddingGoal(true)} style={{ marginTop: 8, fontSize: 13.5 }}>
            + Nueva meta de ahorro
          </button>
        )}
        {s.saved > 0 && <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 8 }}>Este mes guardaste {money(s.saved)}{s.withdrawn ? ` y sacaste ${money(s.withdrawn)}` : ""}.</div>}
      </Section>
      </div>
      )}

      {view === "movimientos" && (
      <div className="ala-view">
      {/* ---------- Movimientos ---------- */}
      <Section title="Movimientos del mes">
        {s.shown.length === 0 ? (
          <div style={{ fontSize: 13, color: C.textMuted }}>Sin movimientos todavía.</div>
        ) : (
          <>
            {list.map((m) => (
              <MoveRow key={m.id} m={m} data={data} onRemove={() => void actions.removeMove(m.id)} onOpen={() => setEditMove(m)} />
            ))}
            {s.shown.length > 8 && (
              <button className="ala-btn-secondary" onClick={() => setShowAll(!showAll)} style={{ width: "100%", padding: 10, marginTop: 8 }}>
                {showAll ? "Ver menos" : `Ver los ${s.shown.length} movimientos`}
              </button>
            )}
          </>
        )}
      </Section>
      <div style={{ fontSize: 12, color: C.textMuted, margin: "-4px 4px 12px", lineHeight: 1.5 }}>💸 gasto · 💵 ingreso · 🐷 ahorro · 🔁 transferencia · 📧 anotado solo desde tu correo · 📄 desde una cartola</div>
      </div>
      )}

      <div style={{ fontSize: 12, color: C.textMuted, textAlign: "center", padding: "4px 12px 16px", lineHeight: 1.5 }}>🔒 Solo tú ves esta parte. Nadie más del hogar puede verla.</div>

      {sheet === "budget" && (
        <Sheet title="Lo libre del mes" onClose={() => setSheet(null)}>
          <BudgetForm data={data} actions={actions} onDone={() => setSheet(null)} />
        </Sheet>
      )}
      {sheet === "month" && (
        <Sheet title={`Plata de ${MONTHS[month.getMonth()]}`} onClose={() => setSheet(null)}>
          <MonthForm data={data} actions={actions} start={s.start} onDone={() => setSheet(null)} />
        </Sheet>
      )}
      {fixedSheet && "edit" in fixedSheet && <FixedForm f={fixedSheet.edit} data={data} actions={actions} onClose={() => setFixedSheet(null)} />}
      {fixedSheet && "detail" in fixedSheet && (() => {
        const base = data.fixed.find((x) => x.id === fixedSheet.detail.id) ?? fixedSheet.detail;
        const f = { ...base, amount: s.fixedAmount.get(base.id) ?? base.amount };
        const got = s.fixedPaidAmt.get(f.id) ?? 0;
        const paid = s.fixedPaid.has(f.id);
        const pays = s.allMoves.filter((m) => m.fixedId === f.id && m.kind === "gasto");
        return (
          <FixedDetailSheet
            f={f}
            got={got}
            paid={paid}
            due={dueOf(f)?.text ?? null}
            pays={pays}
            canPay={s.isCurrent}
            accountName={(() => { const a = data.accounts?.find((x) => x.id === f.accountId); return a ? accountLabel(a) : null; })()}
            onPay={(n) => { payFixed(f, n); setFixedSheet(null); }}
            onRemovePay={(id) => void actions.removeMove(id)}
            usual={base.amount}
            monthName={MONTHS[month.getMonth()]}
            onMonthAmount={(n) => void actions.setFixedMonth(base.id, monthKey(s.start), n)}
            onEdit={() => setFixedSheet({ edit: base })}
            onDelete={() => { if (window.confirm(`¿Quitar ${f.name} de tus gastos fijos?`)) { void actions.removeFixed(f.id); setFixedSheet(null); } }}
            onClose={() => setFixedSheet(null)}
          />
        );
      })()}
      {editMove && <ClassifySheet key={editMove.id} m={editMove} data={data} actions={actions} onClose={() => setEditMove(null)} />}
      {sheet === "buckets" && <BucketsSheet data={data} actions={actions} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === "object" && <MoveSheet kind={sheet.kind} goalId={sheet.goalId} data={data} actions={actions} onClose={() => setSheet(null)} />}
    </div>
  );
}
