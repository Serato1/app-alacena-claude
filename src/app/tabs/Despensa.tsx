import { useState } from "react";
import {
  C,
  CATEGORY_COLORS,
  MEAT_CUTS,
  PANTRY_CATEGORIES,
  PANTRY_UNITS,
  grams,
  pantryHint,
  type AlacenaData,
} from "../../lib/alacena";
import type { Actions } from "../../lib/useAlacena";
import { QuickAdd } from "../../components/QuickAdd";
import { findByName } from "../../lib/assistant";
import { daysUntil, expiryText, guessCategory } from "../../lib/alacena";
import {
  Chip,
  DeleteButton,
  Empty,
  Field,
  FormCard,
  HintBox,
  LinkButton,
  PrimaryButton,
  Row,
  Segmented,
  Select,
  SmallButton,
  rowCard,
} from "../../components/ui";

type Props = { data: AlacenaData; actions: Actions };

export function Despensa({ data, actions }: Props) {
  const [view, setView] = useState<"alacena" | "carniceria">("alacena");
  return (
    <div>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { id: "alacena", label: "🥫 Productos" },
          { id: "carniceria", label: "🥩 Carnes por porción" },
        ]}
      />
      <div className="ala-view" key={view}>
        {view === "alacena" ? <Alacena data={data} actions={actions} /> : <Carniceria data={data} actions={actions} />}
      </div>
    </div>
  );
}

function Alacena({ data, actions }: Props) {
  const [form, setForm] = useState({ name: "", qty: "", unit: "unid", cat: "Otros", expires: "" });
  const [dateFor, setDateFor] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string | null>(null);

  function add() {
    const qty = parseFloat(form.qty);
    if (!form.name.trim() || !qty || qty <= 0) return;
    void actions.addPantry(form.name.trim(), qty, form.unit, form.cat, form.expires || null);
    setForm({ name: "", qty: "", unit: form.unit, cat: form.cat, expires: "" });
  }

  const term = search.trim().toLowerCase();
  const filtered = data.pantry.filter((p) => (!catFilter || p.cat === catFilter) && (!term || p.name.toLowerCase().includes(term)));
  const extraCats = [...new Set(data.pantry.map((p) => p.cat))].filter((c) => !PANTRY_CATEGORIES.includes(c));
  const allCats = [...PANTRY_CATEGORIES, ...extraCats];
  const usedCats = allCats.filter((c) => data.pantry.some((p) => p.cat === c));
  const byExpiry = (a: { expiresOn: string | null }, b: { expiresOn: string | null }) =>
    (daysUntil(a.expiresOn) ?? 99999) - (daysUntil(b.expiresOn) ?? 99999);
  const groups = allCats
    .map((cat) => ({ cat, items: filtered.filter((p) => p.cat === cat).sort(byExpiry) }))
    .filter((g) => g.items.length);
  const filtering = term !== "" || catFilter !== null;

  return (
    <div>
      <QuickAdd
        placeholder="Agregar… ej: 2 kg de arroz"
        color={C.green}
        onAdd={(items) => {
          for (const it of items) {
            const unit = ({ gr: "g", lt: "L" } as Record<string, string>)[it.unit] ?? it.unit;
            const existing = findByName(data.pantry, it.name);
            if (existing) void actions.changePantryQty(existing, it.qty);
            else void actions.addPantry(it.name, it.qty, unit, guessCategory(it.name).pantry);
          }
        }}
      >
        <Row>
          <Field placeholder="Ej: Arroz" label="Producto" value={form.name} onChange={(v) => setForm({ ...form, name: v, cat: guessCategory(v).pantry })} flex={2} />
          <Field placeholder="Cant." label="Cantidad" value={form.qty} onChange={(v) => setForm({ ...form, qty: v })} type="number" flex={1} />
        </Row>
        <Row>
          <Select label="Unidad" value={form.unit} onChange={(v) => setForm({ ...form, unit: v })} options={PANTRY_UNITS} flex={1} />
          <Select label="Categoría" value={form.cat} onChange={(v) => setForm({ ...form, cat: v })} options={PANTRY_CATEGORIES} flex={1.4} />
        </Row>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
          📅 Vence el
          <input className="ala-input" type="date" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} style={{ flex: 1 }} />
        </label>
        <PrimaryButton onClick={add} label="Agregar con estos detalles" color={C.green} />
      </QuickAdd>

      {data.pantry.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ position: "relative" }}>
            <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 14, opacity: 0.5 }}>🔍</span>
            <input
              className="ala-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar en la despensa"
              aria-label="Buscar en la despensa"
              style={{ width: "100%", padding: "10px 34px", borderRadius: 14 }}
            />
            {search !== "" && (
              <button
                onClick={() => setSearch("")}
                aria-label="Borrar búsqueda"
                style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "transparent", color: C.textMuted, fontSize: 16, cursor: "pointer", padding: 4 }}
              >
                ×
              </button>
            )}
          </div>
          {usedCats.length > 1 && (
            <div className="ala-scroll-x" style={{ display: "flex", gap: 6, overflowX: "auto", padding: "10px 0 2px" }}>
              <Chip text="Todo" active={catFilter === null} onClick={() => setCatFilter(null)} />
              {usedCats.map((c) => (
                <Chip
                  key={c}
                  text={c}
                  color={CATEGORY_COLORS[c] ?? C.green}
                  active={catFilter === c}
                  onClick={() => setCatFilter(catFilter === c ? null : c)}
                />
              ))}
            </div>
          )}
          {filtering && (
            <div style={{ fontSize: 12, color: C.textMuted, marginTop: 8 }}>
              {filtered.length} de {data.pantry.length} {data.pantry.length === 1 ? "producto" : "productos"}
            </div>
          )}
        </div>
      )}

      {data.pantry.length === 0 && <Empty text="Tu alacena está vacía. Agrega lo que tengas en casa." />}
      {data.pantry.length > 0 && filtered.length === 0 && <Empty text="Ningún producto coincide con la búsqueda." />}

      {groups.map((g) => (
        <div style={{ marginTop: 18 }} key={g.cat}>
          <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: 1, color: CATEGORY_COLORS[g.cat] ?? C.textMuted, marginBottom: 8 }}>
            {g.cat}
          </div>
          {g.items.map((p) => {
            const exp = expiryText(p.expiresOn);
            const expColor = !exp ? C.textMuted : exp.level === "ok" ? C.textMuted : exp.level === "soon" ? C.gold : C.red;
            const expBg = !exp || exp.level === "ok" ? "transparent" : exp.level === "soon" ? C.goldSoft : C.redSoft;
            return (
              <div key={p.id}>
                <div className="ala-card" style={rowCard}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{p.name}</div>
                    <div style={{ fontSize: 13, color: p.qty <= 0 ? C.red : C.textMuted }}>
                      {p.qty <= 0 ? "Sin stock" : `${p.qty} ${p.unit}`}
                      {p.addedBy ? ` · ${p.addedBy}` : ""}
                    </div>
                    {p.qty <= 0 && (
                      findByName(data.shopping, p.name) ? (
                        <span style={{ display: "inline-block", marginTop: 4, fontSize: 12, fontWeight: 700, color: C.green }}>✓ Ya está en la lista</span>
                      ) : (
                        <button className="ala-chip ala-press" onClick={() => void actions.addShopping(p.name, 1, p.unit === "g" || p.unit === "ml" ? "unid" : p.unit, 0, guessCategory(p.name).shopping)} style={{ marginTop: 6, padding: "4px 10px", fontSize: 12.5, fontWeight: 800 }}>
                          🛒 Agregar a la lista
                        </button>
                      )
                    )}
                    {exp && (
                      <span
                        style={{ display: "inline-block", marginTop: 4, fontSize: 11.5, fontWeight: 700, color: expColor, background: expBg, borderRadius: 8, padding: exp.level === "ok" ? 0 : "2px 7px" }}
                      >
                        {exp.level === "ok" ? "📅 " : "⚠️ "}
                        {exp.text}
                      </span>
                    )}
                  </div>
                  <button
                    className="ala-press"
                    aria-label={`Fecha de vencimiento de ${p.name}`}
                    title="Fecha de vencimiento"
                    onClick={() => setDateFor(dateFor === p.id ? null : p.id)}
                    style={{ width: 38, height: 38, borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, cursor: "pointer", fontSize: 14, flexShrink: 0, padding: 0, lineHeight: 1.1 }}
                  >
                    <span aria-hidden>📅</span>
                    <span style={{ display: "block", fontSize: 8.5, lineHeight: 1, color: C.textMuted, marginTop: 1 }}>vence</span>
                  </button>
                  <SmallButton onClick={() => void actions.changePantryQty(p, -1)} label="–" aria={`Quitar 1 a ${p.name}`} />
                  <SmallButton onClick={() => void actions.changePantryQty(p, 1)} label="+" aria={`Agregar 1 a ${p.name}`} />
                  <DeleteButton onClick={() => void actions.removePantry(p)} label={`Eliminar ${p.name}`} />
                </div>
                {dateFor === p.id && (
                  <div className="ala-view" style={{ display: "flex", gap: 8, alignItems: "center", margin: "-2px 0 10px", padding: "10px 12px", background: C.card, border: `1px solid ${C.border}`, borderRadius: 14 }}>
                    <span style={{ fontSize: 13, fontWeight: 700 }}>Vence el</span>
                    <input
                      className="ala-input"
                      type="date"
                      defaultValue={p.expiresOn ?? ""}
                      aria-label={`Vence el (${p.name})`}
                      onChange={(e) => {
                        if (e.target.value) {
                          void actions.updatePantry(p.id, { expiresOn: e.target.value });
                          setDateFor(null);
                        }
                      }}
                      style={{ flex: 1 }}
                    />
                    {p.expiresOn && (
                      <button
                        className="ala-link"
                        style={{ color: C.red }}
                        onClick={() => {
                          void actions.updatePantry(p.id, { expiresOn: null });
                          setDateFor(null);
                        }}
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const toGrams = (amount: string, unit: string) => {
  const n = parseFloat(amount);
  return n > 0 ? (unit === "kg" ? n * 1000 : n) : 0;
};

function Carniceria({ data, actions }: Props) {
  const [form, setForm] = useState({ name: "", corte: "Vacuno", amount: "", amountUnit: "kg", portionSize: "300" });
  const [editing, setEditing] = useState<Record<string, string | undefined>>({});

  const total = toGrams(form.amount, form.amountUnit);
  const portion = parseFloat(form.portionSize);
  const portions = portion > 0 ? Math.floor(total / portion) : 0;
  const leftover = portion > 0 ? total - portions * portion : 0;

  function add() {
    if (!form.name.trim() || !total || !portion || portion <= 0) return;
    void actions.addButcher(form.name.trim(), form.corte, total, portion);
    setForm({ ...form, name: "", amount: "" });
  }

  function savePortion(id: string, value: string | undefined) {
    const g = parseFloat(value ?? "");
    if (!g || g <= 0) return;
    void actions.updatePortionSize(id, g);
    setEditing((e) => ({ ...e, [id]: undefined }));
  }

  return (
    <div>
      <FormCard accent={C.clay}>
        <Row>
          <Field placeholder="Ej: Posta negra" label="Carne" value={form.name} onChange={(v) => setForm({ ...form, name: v })} flex={2} />
          <Select label="Tipo" value={form.corte} onChange={(v) => setForm({ ...form, corte: v })} options={MEAT_CUTS} flex={1.3} />
        </Row>
        <Row>
          <Field placeholder="Cantidad comprada" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} type="number" flex={1} />
          <Select label="Unidad" value={form.amountUnit} onChange={(v) => setForm({ ...form, amountUnit: v })} options={["kg", "g"]} flex={0.7} />
        </Row>
        <div style={{ fontSize: 12, color: C.clay, fontWeight: 700, marginBottom: 6 }}>Separar en porciones de:</div>
        <Row>
          {["150", "200", "300", "500"].map((g) => {
            const active = form.portionSize === g;
            return (
              <button
                key={g}
                className="ala-press"
                onClick={() => setForm({ ...form, portionSize: g })}
                aria-pressed={active}
                style={{
                  flex: 1,
                  padding: "8px 0",
                  borderRadius: 10,
                  border: active ? `1.5px solid ${C.clay}` : `1px solid ${C.border}`,
                  background: active ? C.clay : C.inputBg,
                  color: active ? "#fff" : C.text,
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {g}g
              </button>
            );
          })}
        </Row>
        <Row>
          <Field placeholder="o gramos por porción" value={form.portionSize} onChange={(v) => setForm({ ...form, portionSize: v })} type="number" flex={1} />
        </Row>
        {total > 0 && portion > 0 && (
          <div style={{ fontSize: 13, color: C.clay, marginBottom: 8 }}>
            = {portions} porciones de {form.portionSize} g{leftover > 0 ? ` (sobran ${leftover.toFixed(0)} g)` : ""}
          </div>
        )}
        <HintBox hint={pantryHint(form.name, data.pantry)} />
        <PrimaryButton onClick={add} label="Registrar compra" color={C.clay} />
      </FormCard>

      {data.butcher.length === 0 && <Empty text="Registra una compra de carne para dividirla en porciones del mes." />}

      <div style={{ marginTop: 18 }}>
        {data.butcher.map((b) => {
          const totalPortions = Math.floor(b.totalGrams / b.gramsPerPortion);
          const left = Math.floor(b.remainingGrams / b.gramsPerPortion);
          return (
            <div className="ala-card" style={{ ...rowCard, flexDirection: "column", alignItems: "stretch", gap: 10 }} key={b.id}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{b.name}</div>
                  <div style={{ fontSize: 12, color: C.textMuted }}>
                    {b.corte} · {grams(b.totalGrams)} totales{b.date ? ` · ${b.date}` : ""}
                    {b.addedBy ? ` · ${b.addedBy}` : ""}
                  </div>
                </div>
                <DeleteButton onClick={() => void actions.removeButcher(b)} label={`Eliminar ${b.name}`} />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: C.claySoft, borderRadius: 12, padding: "10px 12px" }}>
                <div>
                  <div style={{ fontSize: 21, fontWeight: 800, color: C.clay }}>
                    {left}/{totalPortions}
                  </div>
                  <div style={{ fontSize: 12, color: C.textMuted }}>
                    porciones de {b.gramsPerPortion} g ({b.remainingGrams.toFixed(0)} g restantes)
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <SmallButton onClick={() => void actions.usePortion(b, 1)} label="Usar 1" wide />
                  <SmallButton onClick={() => void actions.usePortion(b, -1)} label="+" aria="Devolver una porción" />
                </div>
              </div>
              {editing[b.id] === undefined ? (
                <LinkButton color={C.clay} label="Cambiar gramos por porción" onClick={() => setEditing((e) => ({ ...e, [b.id]: String(b.gramsPerPortion) }))} />
              ) : (
                <div style={{ display: "flex", gap: 8 }}>
                  <Field placeholder="g por porción" value={editing[b.id] ?? ""} onChange={(v) => setEditing((e) => ({ ...e, [b.id]: v }))} type="number" flex={1} />
                  <SmallButton onClick={() => savePortion(b.id, editing[b.id])} label="OK" wide />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
