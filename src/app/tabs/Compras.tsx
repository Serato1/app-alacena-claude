import { useEffect, useMemo, useRef, useState } from "react";
import {
  C,
  CATEGORY_COLORS,
  SHOPPING_CATEGORIES,
  SHOPPING_UNITS,
  money,
  pantryHint,
  type AlacenaData,
  type ShoppingItem,
} from "../../lib/alacena";
import type { Actions } from "../../lib/useAlacena";
import {
  buscarPrecios,
  compararSupermercados,
  type CompareResult,
  type PriceResult,
  type Quote,
} from "../../lib/api";
import {
  COMUNAS,
  guardarSucursal,
  leerSucursal,
  sucursalPorId,
  sucursalesDe,
  type PreferenciaSucursal,
} from "../../lib/sucursales";
import { useHouseholdId } from "../../auth/household";
import { priceKey, useBestPrices, usePriceUpdates } from "../../lib/prices";
import { play, vibrate } from "../../lib/sound";
import { CameraCapture } from "../../components/CameraCapture";
import { QuickAdd } from "../../components/QuickAdd";
import { SuperMode } from "../Extras";
import { ReceiptButton } from "../../components/ReceiptButton";
import { ManualExpenseButton } from "../../components/ManualExpense";
import type { PickedImage } from "../../lib/image";
import { activeCountry } from "../../lib/country";
import { FollowButton, trackFromQuote } from "../Seguimiento";
import { parseSize, sortByValue, unitPrice } from "../../../shared/units";
import { relevance } from "../../../shared/text";
import { findByName } from "../../lib/assistant";
import { computeHabits, goesWith } from "../../lib/habits";
import { guessCategory } from "../../lib/alacena";
import {
  DeleteButton,
  Empty,
  Field,
  FormCard,
  HintBox,
  PrimaryButton,
  Row,
  Segmented,
  Select,
  panel,
  rowCard,
  sectionLabel,
} from "../../components/ui";

type Props = { data: AlacenaData; actions: Actions };

// ---------------------------------------------------------------- Lista
export function Lista({ data, actions, onScanReceipt }: Props & { onScanReceipt?: (img: PickedImage) => void }) {
  const householdId = useHouseholdId();
  const [form, setForm] = useState({
    name: "",
    qty: "",
    unit: "unid",
    price: "",
    cat: "Otros",
  });
  const [scan, setScan] = useState(false);
  const [superMode, setSuperMode] = useState(false);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [pref, setPref] = useState<PreferenciaSucursal>({
    cadena: null,
    comuna: null,
    sucursalId: null,
  });
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => setPref(leerSucursal(householdId)), [householdId]);
  const bestPrices = useBestPrices(data.shopping.map((i) => i.name));

  function addFromCamera(name: string) {
    const n = name.trim();
    if (!n) return;
    void actions.addShopping(n, 1, "unid", 0, guessCategory(n).shopping);
    vibrate(12);
    play("add");
    setNotice(`Agregado: ${n} · si quieres, edítalo para ponerle precio`);
  }

  function add() {
    if (!form.name.trim()) return;
    void actions.addShopping(
      form.name.trim(),
      form.qty ? parseFloat(form.qty) || 1 : 1,
      form.unit,
      form.price ? parseFloat(form.price) || 0 : 0,
      form.cat,
    );
    setForm({ name: "", qty: "", unit: form.unit, price: "", cat: form.cat });
  }

  const total = data.shopping.reduce(
    (s, i) => s + (i.price || 0) * (i.qty || 1),
    0,
  );
  const noPrice = data.shopping.filter((i) => !i.price).length;
  const known = new Set(SHOPPING_CATEGORIES);
  const groups = [
    ...SHOPPING_CATEGORIES.filter((c) => c !== "Otros").map((cat) => ({
      cat,
      items: data.shopping.filter((i) => i.cat === cat),
    })),
    {
      cat: "Otros",
      items: data.shopping.filter(
        (i) => i.cat === "Otros" || !known.has(i.cat),
      ),
    },
  ].filter((g) => g.items.length);

  return (
    <div>
      <QuickAdd
        placeholder="Agregar… ej: 2 litros de leche"
        color={C.blue}
        onAdd={(items) => {
          for (const it of items) {
            const existing = findByName(data.shopping, it.name);
            if (existing)
              void actions.updateShopping(existing.id, {
                qty: +(existing.qty + it.qty).toFixed(2),
              });
            else
              void actions.addShopping(
                it.name,
                it.qty,
                it.unit,
                0,
                guessCategory(it.name).shopping,
              );
          }
          setNotice(`Agregado: ${items.map((i) => i.name).join(", ")}`);
          setLastAdded(items[items.length - 1]?.name ?? null);
        }}
      >
        <Row>
          <Field
            placeholder="Producto"
            label="Producto"
            value={form.name}
            onChange={(v) =>
              setForm({ ...form, name: v, cat: guessCategory(v).shopping })
            }
            flex={2}
          />
          <Field
            placeholder="Cant."
            label="Cantidad"
            value={form.qty}
            onChange={(v) => setForm({ ...form, qty: v })}
            type="number"
            flex={1}
          />
        </Row>
        <Row>
          <Select
            label="Unidad"
            value={form.unit}
            onChange={(v) => setForm({ ...form, unit: v })}
            options={SHOPPING_UNITS}
            flex={1}
          />
          <Field
            placeholder="Precio $"
            label="Precio unitario"
            value={form.price}
            onChange={(v) => setForm({ ...form, price: v })}
            type="number"
            flex={1}
          />
        </Row>
        <Row>
          <Select
            label="Categoría"
            value={form.cat}
            onChange={(v) => setForm({ ...form, cat: v })}
            options={SHOPPING_CATEGORIES}
            flex={1}
          />
        </Row>
        <HintBox hint={pantryHint(form.name, data.pantry)} />
        <PrimaryButton
          onClick={add}
          label="Agregar con estos detalles"
          color={C.blue}
        />
      </QuickAdd>


      {notice && (
        <div
          className="ala-view"
          style={{ fontSize: 12.5, color: C.text, marginTop: 6 }}
        >
          {notice}
        </div>
      )}


      {data.shopping.length > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "stretch", marginTop: 12 }}>
          <button
            className="ala-press ala-super-btn"
            style={{ flex: 1, margin: 0 }}
            onClick={() => setSuperMode(true)}
          >
            🛒 Voy al súper
          </button>
          <button
            className="ala-press ala-share-btn"
            onClick={() => void shareList(data)}
            aria-label="Compartir la lista por WhatsApp"
          >
            📤 Compartir
          </button>
        </div>
      )}
      {superMode && (
        <SuperMode
          data={data}
          actions={actions}
          householdId={householdId}
          onClose={() => setSuperMode(false)}
        />
      )}

      {data.shopping.length === 0 && (
        <Empty text="Tu lista está vacía. Escribe arriba lo que necesitas, o toca “+ Agregar” en lo que te falta en casa." />
      )}

      {data.shopping.length > 0 && (
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted, marginTop: 18 }}>
          🛒 Por comprar · {data.shopping.length} {data.shopping.length === 1 ? "producto" : "productos"}
        </div>
      )}
      {data.shopping.length > 0 && (
        <div
          className="ala-hero"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            color: C.headerText,
            borderRadius: 16,
            padding: "13px 16px",
            marginTop: 16,
          }}
        >
          <span style={{ fontSize: 13, color: C.headerSub, fontWeight: 600 }}>
            Total lista
            {noPrice > 0 && (
              <span
                style={{
                  display: "block",
                  fontSize: 11.5,
                  fontWeight: 500,
                  marginTop: 2,
                }}
              >
                {noPrice === 1
                  ? "1 producto sin precio"
                  : `${noPrice} productos sin precio`}
              </span>
            )}
          </span>
          <span style={{ fontSize: 21, fontWeight: 800 }}>{money(total)}</span>
        </div>
      )}

      {groups.map((g) => (
        <div style={{ marginTop: 18 }} key={g.cat}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 8,
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: 1,
                color: CATEGORY_COLORS[g.cat] ?? C.textMuted,
              }}
            >
              {g.cat}
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, color: C.textMuted }}>
              {money(
                g.items.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0),
              )}
            </span>
          </div>
          {g.items.map((item) => {
            if (editing === item.id) {
              return (
                <EditShopping
                  key={item.id}
                  item={item}
                  onSave={(changes) => {
                    void actions.updateShopping(item.id, changes);
                    play("pop");
                    vibrate(10);
                    setEditing(null);
                  }}
                  onCancel={() => setEditing(null)}
                />
              );
            }
            const rawHint = pantryHint(item.name, data.pantry);
            const hint =
              rawHint && rawHint.text.startsWith("No hay en la despensa")
                ? null
                : rawHint;
            return (
              <div key={item.id}>
                <div className="ala-card" style={rowCard}>
                  <button
                    className="ala-press"
                    onClick={() => {
                      play("pop");
                      vibrate(14);
                      void actions.markBought(item);
                    }}
                    title="Marcar como comprado"
                    aria-label={`Marcar ${item.name} como comprado`}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      border: `2px solid ${C.blue}`,
                      background: "transparent",
                      marginRight: 4,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>
                      {item.name}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 6,
                        marginTop: 3,
                        fontSize: 13,
                        color: C.textMuted,
                      }}
                    >
                      <QtyStepper
                        item={item}
                        onChange={(qty) =>
                          void actions.updateShopping(item.id, { qty })
                        }
                      />
                      <span>
                        {item.price ? (
                          <>
                            {money(item.price)}/{item.unit} ·{" "}
                            <b style={{ color: C.text }}>
                              {money(item.price * item.qty)}
                            </b>
                          </>
                        ) : (
                          <button
                            onClick={() => setEditing(item.id)}
                            style={{
                              border: "none",
                              background: "transparent",
                              color: C.blue,
                              fontWeight: 700,
                              padding: 0,
                              cursor: "pointer",
                              fontSize: 13,
                              textDecoration: "underline",
                            }}
                          >
                            poner precio
                          </button>
                        )}
                        {item.addedBy ? ` · ${item.addedBy}` : ""}
                      </span>
                    </div>
                  </div>
                  <button
                    className="ala-press"
                    onClick={() => {
                      play("tap");
                      setEditing(item.id);
                    }}
                    title="Editar"
                    aria-label={`Editar ${item.name}`}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      border: `1px solid ${C.border}`,
                      background: C.inputBg,
                      cursor: "pointer",
                      fontSize: 14,
                    }}
                  >
                    ✏️
                  </button>
                  <DeleteButton
                    onClick={() => void actions.removeShopping(item)}
                    label={`Eliminar ${item.name}`}
                  />
                </div>
                {(() => {
                  const bp = bestPrices[priceKey(item.name)];
                  if (!bp) return null;
                  const cheaper = item.price > 0 && bp.price < item.price;
                  return (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginTop: -4,
                        marginBottom: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        color: C.blue,
                        background: C.blueSoft,
                        borderRadius: 10,
                        padding: "6px 10px",
                      }}
                    >
                      <span style={{ flex: 1 }}>
                        💲 Mejor precio ahora: <b>{money(bp.price)}</b> en{" "}
                        {bp.store}
                        {cheaper
                          ? ` · ${money(item.price - bp.price)} menos que tu precio`
                          : ""}
                      </span>
                      {bp.price !== item.price && (
                        <button
                          className="ala-press"
                          onClick={() => {
                            play("pop");
                            void actions.updateShopping(item.id, {
                              price: bp.price,
                            });
                          }}
                          style={{
                            border: "none",
                            background: C.blue,
                            color: "#fff",
                            borderRadius: 8,
                            padding: "4px 8px",
                            fontSize: 11,
                            fontWeight: 800,
                            cursor: "pointer",
                          }}
                        >
                          Usar
                        </button>
                      )}
                    </div>
                  );
                })()}
                {hint && (
                  <div style={{ marginTop: -2, marginBottom: 8 }}>
                    <HintBox hint={hint} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
      {data.shopping.length > 0 && (
        <div
          style={{
            fontSize: 12,
            color: C.textMuted,
            marginTop: 10,
            textAlign: "center",
          }}
        >
          ✓ Toca el círculo cuando lo compres: pasa solo a la despensa
        </div>
      )}

      {/* Lo que falta en casa va primero si la lista está vacía; si no, debajo de la lista. */}
      <FaltaCard data={data} actions={actions} onAdded={(m) => setNotice(m)} />

      <Habituales
        data={data}
        actions={actions}
        lastAdded={lastAdded}
        onAdded={(n) => {
          setNotice(`Agregado: ${n}`);
          setLastAdded(n);
        }}
      />

      <div className="ala-card" style={{ ...panel, marginTop: 14, padding: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>Más formas de anotar</div>
        <div style={{ display: "grid", gap: 8 }}>
          <button className="ala-btn-secondary ala-press" onClick={() => setScan(!scan)} style={{ padding: 11, textAlign: "left" }}>
            {scan ? "✕ Cerrar cámara" : "📷 Agregar con la cámara (foto o código de barras)"}
          </button>
          {scan && <CameraCapture mode="add" onDetect={addFromCamera} />}
          {onScanReceipt && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ flex: 1, fontSize: 13, color: C.textMuted, lineHeight: 1.35 }}>¿Ya compraste? Foto a la boleta y queda todo anotado.</span>
              <ReceiptButton onPick={onScanReceipt} compact />
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ flex: 1, fontSize: 13, color: C.textMuted, lineHeight: 1.35 }}>¿Compraste en la feria u otro lado? Anota solo el monto.</span>
            <ManualExpenseButton actions={actions} compact />
          </div>
        </div>
      </div>
    </div>
  );
}

function QtyStepper({
  item,
  onChange,
}: {
  item: ShoppingItem;
  onChange: (qty: number) => void;
}) {
  const step = item.unit === "unid" || item.unit === "paquete" ? 1 : 0.5;
  function change(delta: number) {
    const next = +(item.qty + delta).toFixed(2);
    if (next < step) return;
    play("tap");
    vibrate(8);
    onChange(next);
  }
  const b = {
    width: 26,
    height: 26,
    borderRadius: 8,
    border: `1px solid ${C.border}`,
    background: C.inputBg,
    color: C.text,
    fontSize: 15,
    lineHeight: 1,
    cursor: "pointer",
    flexShrink: 0,
  } as const;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      <button
        className="ala-press"
        style={b}
        onClick={() => change(-step)}
        disabled={item.qty <= step}
        aria-label={`Quitar ${step} a ${item.name}`}
      >
        –
      </button>
      <span
        style={{
          minWidth: 54,
          textAlign: "center",
          fontWeight: 700,
          color: C.text,
        }}
      >
        {item.qty} {item.unit}
      </span>
      <button
        className="ala-press"
        style={b}
        onClick={() => change(step)}
        aria-label={`Agregar ${step} a ${item.name}`}
      >
        +
      </button>
    </span>
  );
}

function EditShopping({
  item,
  onSave,
  onCancel,
}: {
  item: ShoppingItem;
  onSave: (
    c: Pick<ShoppingItem, "name" | "qty" | "unit" | "price" | "cat">,
  ) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState(String(item.qty));
  const [unit, setUnit] = useState(item.unit);
  const [price, setPrice] = useState(item.price ? String(item.price) : "");
  const [cat, setCat] = useState(item.cat);
  const q = parseFloat(qty) || 0;
  const p = parseFloat(price) || 0;
  return (
    <div className="ala-card" style={{ ...rowCard, display: "block" }}>
      <Row>
        <Field placeholder="Nombre" value={name} onChange={setName} flex={2} />
        <Field
          placeholder="Cant."
          value={qty}
          onChange={setQty}
          type="number"
          flex={1}
        />
      </Row>
      <Row>
        <Select
          label="Unidad"
          value={unit}
          onChange={setUnit}
          options={
            SHOPPING_UNITS.includes(unit)
              ? SHOPPING_UNITS
              : [unit, ...SHOPPING_UNITS]
          }
          flex={1}
        />
        <Field
          placeholder="Precio unit. $"
          value={price}
          onChange={setPrice}
          type="number"
          flex={1}
        />
      </Row>
      <Row>
        <Select
          label="Categoría"
          value={cat}
          onChange={setCat}
          options={
            SHOPPING_CATEGORIES.includes(cat)
              ? SHOPPING_CATEGORIES
              : [cat, ...SHOPPING_CATEGORIES]
          }
          flex={1}
        />
      </Row>
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          color: C.blue,
          margin: "6px 0 10px",
        }}
      >
        Total: {money(p * (q || 1))}
        <span style={{ fontWeight: 500, color: C.textMuted }}>
          {" "}
          ({q || 1} {unit} × {money(p)})
        </span>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          className="ala-press"
          onClick={() => {
            if (name.trim())
              onSave({ name: name.trim(), qty: q || 1, unit, price: p, cat });
          }}
          style={{
            flex: 1,
            padding: "10px 0",
            borderRadius: 12,
            border: "none",
            background: C.blue,
            color: "#fff",
            fontWeight: 700,
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          Guardar cambios
        </button>
        <button
          className="ala-press"
          onClick={onCancel}
          style={{
            padding: "10px 16px",
            borderRadius: 12,
            border: `1px solid ${C.border}`,
            background: C.inputBg,
            color: C.textMuted,
            fontWeight: 600,
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Precios
const AUTO_REFRESH_MS = 2 * 60 * 1000;

export function Precios({ data, actions }: Props) {
  const [query, setQuery] = useState("");
  const suggestions = [...new Set(data.shopping.map((i) => i.name))].slice(
    0,
    12,
  );
  return (
    <div>
      <FormCard accent={C.blue}>
        <Row>
          <Field
            placeholder="¿Qué buscas? ej: papel higiénico, leche, arroz"
            value={query}
            onChange={setQuery}
            flex={1}
          />
        </Row>
        {suggestions.length > 0 && (
          <>
            <div
              style={{
                fontSize: 11.5,
                color: C.textMuted,
                margin: "2px 0 6px",
              }}
            >
              De tu lista de compras:
            </div>
            <div
              className="ala-scroll-x"
              style={{
                display: "flex",
                gap: 6,
                overflowX: "auto",
                paddingBottom: 2,
              }}
            >
              {suggestions.map((n) => (
                <button
                  key={n}
                  className="ala-press"
                  onClick={() => {
                    play("tap");
                    setQuery(n);
                  }}
                  style={{
                    flexShrink: 0,
                    padding: "6px 12px",
                    borderRadius: 999,
                    border: `1px solid ${query === n ? C.blue : C.border}`,
                    background: query === n ? C.blue : C.card,
                    color: query === n ? "#fff" : C.text,
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </>
        )}
      </FormCard>
      <CameraCapture mode="search" onDetect={setQuery} />
      {query.trim().length < 3 && (
        <Empty text="Escribe al menos 3 letras, elige un producto de tu lista, toma una foto o escanea el código de barras para ver sus precios en vivo." />
      )}
      <PriceResults
        query={query}
        data={data}
        actions={actions}
        onUsePrice={(name, price) => {
          vibrate(12);
          const existing = data.shopping.find(
            (i) => i.name.toLowerCase() === query.trim().toLowerCase(),
          );
          if (existing) void actions.updateShopping(existing.id, { price });
          else void actions.addShopping(name, 1, "unid", price);
        }}
        inList={data.shopping.some(
          (i) => i.name.toLowerCase() === query.trim().toLowerCase(),
        )}
      />
    </div>
  );
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function ago(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 10) return "recién";
  if (s < 60) return `hace ${s} s`;
  return `hace ${Math.floor(s / 60)} min`;
}

const NOTE_STORES = [
  "58 Market",
  "Tiendas Mass",
  "Feria",
  "Almacén del barrio",
  "Líder (sucursal)",
];
const SHOW_FIRST = 8;

/** ¿El nombre indica un pack de varias unidades? ("6 x 350 ml", "18 un", "40 rollos") */
function isPack(name: string): boolean {
  const t = name.toLowerCase();
  const m =
    t.match(/(\d+)\s*x\s*\d/) ??
    t.match(/(\d+)\s*(?:un|und|unid|unidades|uds?|rollos?)\b/);
  return !!m && parseInt(m[1], 10) >= 2;
}

function daysAgo(ts: number): string {
  const d = Math.floor((Date.now() - ts) / 86_400_000);
  return d <= 0 ? "hoy" : d === 1 ? "ayer" : `hace ${d} días`;
}

function Chip({
  children,
  color,
  bg,
}: {
  children: React.ReactNode;
  color: string;
  bg: string;
}) {
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 800,
        color,
        background: bg,
        borderRadius: 6,
        padding: "2px 6px",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

function PriceResults({
  query,
  onUsePrice,
  inList,
  data,
  actions,
}: {
  query: string;
  onUsePrice: (name: string, price: number) => void;
  inList: boolean;
  data: AlacenaData;
  actions: Actions;
}) {
  const [storeFilter, setStoreFilter] = useState("Todas");
  const [showAll, setShowAll] = useState(false);
  const [noting, setNoting] = useState(false);
  const [noteStore, setNoteStore] = useState("");
  const [noteName, setNoteName] = useState("");
  const [notePrice, setNotePrice] = useState("");
  const [result, setResult] = useState<PriceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [changed, setChanged] = useState<Record<string, "up" | "down">>({});
  const prev = useRef<Record<string, number>>({});
  const now = useNow(5000);
  const q = query.trim();

  const apply = (r: PriceResult) => {
    const diff: Record<string, "up" | "down"> = {};
    for (const x of r.quotes) {
      const k = `${x.store}|${x.productName}`;
      const before = prev.current[k];
      if (before && before !== x.price)
        diff[k] = x.price > before ? "up" : "down";
      prev.current[k] = x.price;
    }
    setChanged(diff);
    setResult(r);
    setFailed(false);
  };

  const fetchPrices = (force: boolean, background: boolean) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    return buscarPrecios(q, force)
      .then(apply)
      .catch(() => {
        if (!background) {
          setResult(null);
          setFailed(true);
        }
      })
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  };

  // Búsqueda inicial (con pausa para no consultar en cada letra).
  useEffect(() => {
    prev.current = {};
    setChanged({});
    setStoreFilter("Todas");
    setShowAll(false);
    setNoting(false);
    if (q.length < 3) {
      setResult(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setFailed(false);
    const t = setTimeout(() => {
      if (alive) void fetchPrices(false, false);
    }, 600);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // Cuando el barrido automático guarda precios nuevos, se refresca al instante.
  usePriceUpdates(q, () => {
    if (q.length >= 3) void fetchPrices(false, true);
  });

  // Actualización automática mientras la pantalla está visible.
  useEffect(() => {
    if (q.length < 3) return;
    const tick = () => {
      if (document.visibilityState === "visible" && navigator.onLine)
        void fetchPrices(false, true);
    };
    const t = setInterval(tick, AUTO_REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  if (q.length < 3) return null;
  // Precios anotados por el hogar (58 Market, feria...) que calzan con la búsqueda.
  const noted: Quote[] = data.storePrices
    .filter(
      (n) => relevance(q, n.product) >= 0.5 || relevance(n.product, q) >= 0.75,
    )
    .map((n) => ({
      store: n.store,
      productName: n.product,
      price: n.price,
      notedBy: n.notedBy,
      notedAt: n.notedAt,
      noteId: n.id,
    }));
  const all = sortByValue([...(result?.quotes ?? []), ...noted]);
  const stores = [...new Set(all.map((x) => x.store))];
  const filtered =
    storeFilter === "Todas" ? all : all.filter((x) => x.store === storeFilter);
  const quotes = showAll ? filtered : filtered.slice(0, SHOW_FIRST);
  const failedStores = result?.failedStores ?? [];
  const bestKey = all[0] ? `${all[0].store}|${all[0].productName}` : "";
  // Pack conveniente: trae varias unidades y su precio por unidad/kilo/metro está bajo el promedio.
  const units = all.map((x) => unitPrice(x.price, x.productName));
  const baseCount = new Map<string, number[]>();
  units.forEach(
    (u) =>
      u && baseCount.set(u.base, [...(baseCount.get(u.base) ?? []), u.value]),
  );
  const avg = (b: string) => {
    const v = baseCount.get(b) ?? [];
    return v.length >= 3 ? v.reduce((x, y) => x + y, 0) / v.length : null;
  };
  const goodPack = (x: Quote) => {
    if (!isPack(x.productName) || !parseSize(x.productName)) return false;
    const u = unitPrice(x.price, x.productName);
    const a = u ? avg(u.base) : null;
    return !!u && a != null && u.value < a * 0.92;
  };
  const offers = all.filter((x) => x.listPrice || x.promo).length;

  const saveNote = () => {
    const price = Math.round(Number(notePrice.replace(/[^\d]/g, "")));
    const store = noteStore.trim();
    const name = (noteName.trim() || q).slice(0, 120);
    if (!store || !(price > 0)) return;
    void actions.addStorePrice(store, name, price);
    setNotePrice("");
    setNoting(false);
  };

  return (
    <div className="ala-card" style={{ ...panel, marginTop: 12 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: 1,
              textTransform: "uppercase",
              color: C.blue,
            }}
          >
            Precios en vivo
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11.5,
              color: C.textMuted,
              marginTop: 3,
            }}
          >
            <span className="ala-live" />
            {loading
              ? "Consultando supermercados…"
              : result?.updatedAt
                ? `Actualizado ${ago(result.updatedAt, now)}${refreshing ? " · actualizando…" : " · se actualiza solo"}`
                : "Se actualiza solo cada 2 minutos"}
          </div>
        </div>
        <button
          className="ala-press"
          disabled={loading || refreshing}
          onClick={() => {
            play("tap");
            void fetchPrices(true, true);
          }}
          style={{
            border: `1px solid ${C.border}`,
            background: C.inputBg,
            borderRadius: 10,
            padding: "6px 10px",
            fontSize: 11.5,
            fontWeight: 700,
            color: C.textMuted,
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          ↻ Actualizar
        </button>
      </div>
      {result?.name && (
        <div style={{ fontSize: 12, color: C.text, marginTop: 8 }}>
          Producto detectado: <b>{result.name}</b>
        </div>
      )}
      {loading && (
        <div style={{ fontSize: 13, color: C.textMuted, marginTop: 10 }}>
          Buscando precios de “{q}”…
        </div>
      )}
      {!loading && all.length === 0 && (
        <div style={{ fontSize: 13, color: C.textMuted, marginTop: 10 }}>
          {result?.error ??
            (failed
              ? "No pudimos consultar los precios ahora. Intenta de nuevo en un momento."
              : "Sin precios encontrados para este producto.")}
        </div>
      )}
      {!loading && all.length > 0 && (
        <>
          <div style={{ fontSize: 12, color: C.text, marginTop: 10 }}>
            <b>{all.length} opciones</b> de distintas marcas y tamaños, de la
            más conveniente a la menos
            {offers > 0 ? ` · ${offers} en oferta` : ""}.
          </div>
          {stores.length > 1 && (
            <div
              className="ala-scroll-x"
              style={{
                display: "flex",
                gap: 6,
                overflowX: "auto",
                margin: "8px 0 2px",
                paddingBottom: 2,
              }}
            >
              {["Todas", ...stores].map((st) => (
                <button
                  key={st}
                  className="ala-press"
                  onClick={() => {
                    play("tap");
                    setStoreFilter(st);
                    setShowAll(false);
                  }}
                  style={{
                    flexShrink: 0,
                    padding: "5px 11px",
                    borderRadius: 999,
                    border: `1px solid ${storeFilter === st ? C.blue : C.border}`,
                    background: storeFilter === st ? C.blue : C.card,
                    color: storeFilter === st ? "#fff" : C.text,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {st}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {!loading &&
        quotes.map((qt, i) => {
          const key = `${qt.store}|${qt.productName}`;
          const ch = changed[key];
          const up = unitPrice(qt.price, qt.productName);
          const pct = qt.listPrice
            ? Math.round((1 - qt.price / qt.listPrice) * 100)
            : 0;
          const best = key === bestKey;
          return (
            <div
              className={ch ? "ala-pop" : undefined}
              style={{
                marginTop: 10,
                paddingTop: 10,
                borderTop: i === 0 ? "none" : `1px solid ${C.border}`,
              }}
              key={`${key}-${i}`}
            >
              <div
                style={{ display: "flex", alignItems: "flex-start", gap: 8 }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 800 }}>
                      {qt.store}
                    </span>
                    {best && (
                      <Chip color={C.green} bg={C.greenSoft}>
                        🏆 MÁS CONVENIENTE
                      </Chip>
                    )}
                    {pct >= 1 && (
                      <Chip color={C.red} bg={C.redSoft}>
                        OFERTA -{pct}%
                      </Chip>
                    )}
                    {qt.promo && (
                      <Chip color={C.clay} bg={C.claySoft}>
                        {qt.promo}
                      </Chip>
                    )}
                    {goodPack(qt) && (
                      <Chip color={C.gold} bg={C.goldSoft}>
                        📦 PACK CONVENIENTE
                      </Chip>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: C.textMuted,
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                      lineHeight: 1.35,
                      marginTop: 1,
                    }}
                  >
                    {qt.productName}
                  </div>
                  {qt.noteId && (
                    <div
                      style={{
                        fontSize: 10.5,
                        color: C.textMuted,
                        marginTop: 2,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      ✍️ Anotado{qt.notedBy ? ` por ${qt.notedBy}` : ""} ·{" "}
                      {daysAgo(qt.notedAt ?? Date.now())}
                      <button
                        onClick={() => {
                          play("tap");
                          void actions.removeStorePrice(qt.noteId!);
                        }}
                        aria-label={`Borrar precio anotado de ${qt.store}`}
                        style={{
                          border: "none",
                          background: "none",
                          color: C.textMuted,
                          cursor: "pointer",
                          fontSize: 11,
                          padding: 0,
                          textDecoration: "underline",
                        }}
                      >
                        borrar
                      </button>
                    </div>
                  )}
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div
                    style={{
                      fontSize: 15,
                      fontWeight: 800,
                      color: best ? C.green : C.text,
                    }}
                  >
                    {money(qt.price)}
                  </div>
                  {qt.listPrice && (
                    <div
                      style={{
                        fontSize: 10.5,
                        color: C.textMuted,
                        textDecoration: "line-through",
                      }}
                    >
                      {money(qt.listPrice)}
                    </div>
                  )}
                  {up && (
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: C.textMuted,
                      }}
                    >
                      {up.label}
                    </div>
                  )}
                  {ch && (
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        color: ch === "down" ? C.green : C.red,
                      }}
                    >
                      {ch === "down" ? "▼ bajó" : "▲ subió"}
                    </div>
                  )}
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 6,
                }}
              >
                <button
                  className="ala-press"
                  onClick={() => {
                    play("pop");
                    onUsePrice(q, qt.price);
                  }}
                  title={
                    inList
                      ? "Usar este precio en tu lista"
                      : "Agregar a la lista de compras"
                  }
                  style={{
                    border: "none",
                    background: C.blueSoft,
                    color: C.blue,
                    borderRadius: 10,
                    padding: "6px 8px",
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  {inList ? "Usar $" : "+ Lista"}
                </button>
                {!qt.noteId && (
                  <FollowButton
                    data={data}
                    actions={actions}
                    input={trackFromQuote(qt, q)}
                    compact
                  />
                )}
                {qt.url && (
                  <a
                    href={qt.url}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                      color: C.textMuted,
                      padding: "6px 4px",
                    }}
                    title="Ver producto"
                    aria-label={`Ver ${qt.productName} en ${qt.store}`}
                  >
                    Ver ↗
                  </a>
                )}
              </div>
            </div>
          );
        })}
      {!loading && filtered.length > SHOW_FIRST && (
        <button
          className="ala-press"
          onClick={() => {
            play("tap");
            setShowAll((v) => !v);
          }}
          style={{
            width: "100%",
            marginTop: 10,
            border: `1px solid ${C.border}`,
            background: C.inputBg,
            borderRadius: 10,
            padding: "8px 0",
            fontSize: 12.5,
            fontWeight: 700,
            color: C.text,
            cursor: "pointer",
          }}
        >
          {showAll
            ? "Ver menos"
            : `Ver ${filtered.length - SHOW_FIRST} opciones más`}
        </button>
      )}
      {!loading && (
        <div
          style={{
            marginTop: 12,
            borderTop: `1px dashed ${C.border}`,
            paddingTop: 10,
          }}
        >
          {!noting ? (
            <button
              className="ala-press"
              onClick={() => {
                play("tap");
                setNoteName(q);
                setNoting(true);
              }}
              style={{
                border: "none",
                background: "none",
                color: C.blue,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                padding: 0,
              }}
            >
              ✍️ ¿Lo viste más barato en otra tienda? Anota el precio
            </button>
          ) : (
            <div>
              <div
                style={{ fontSize: 12, color: C.textMuted, marginBottom: 6 }}
              >
                Para tiendas sin precios en internet (58 Market, Mass, feria).
                Lo verá todo tu hogar.
              </div>
              <input
                className="ala-input"
                list="ala-note-stores"
                placeholder="Tienda, ej: 58 Market"
                aria-label="Tienda"
                value={noteStore}
                onChange={(e) => setNoteStore(e.target.value)}
                style={{ width: "100%", marginBottom: 6 }}
              />
              <datalist id="ala-note-stores">
                {[
                  ...new Set([
                    ...data.storePrices.map((x) => x.store),
                    ...NOTE_STORES,
                  ]),
                ].map((st) => (
                  <option value={st} key={st} />
                ))}
              </datalist>
              <Row>
                <Field
                  placeholder="Producto"
                  value={noteName}
                  onChange={setNoteName}
                  flex={2}
                />
                <Field
                  placeholder="Precio $"
                  type="number"
                  value={notePrice}
                  onChange={setNotePrice}
                  flex={1}
                />
              </Row>
              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                <button
                  className="ala-press"
                  onClick={() => setNoting(false)}
                  style={{
                    flex: 1,
                    border: `1px solid ${C.border}`,
                    background: C.inputBg,
                    borderRadius: 10,
                    padding: "9px 0",
                    fontSize: 13,
                    fontWeight: 700,
                    color: C.text,
                    cursor: "pointer",
                  }}
                >
                  Cancelar
                </button>
                <button
                  className="ala-press"
                  disabled={!noteStore.trim() || !(Number(notePrice) > 0)}
                  onClick={() => {
                    play("add");
                    saveNote();
                  }}
                  style={{
                    flex: 2,
                    border: "none",
                    background: C.green,
                    borderRadius: 10,
                    padding: "9px 0",
                    fontSize: 13,
                    fontWeight: 800,
                    color: "#fff",
                    cursor: "pointer",
                    opacity:
                      !noteStore.trim() || !(Number(notePrice) > 0) ? 0.5 : 1,
                  }}
                >
                  Guardar precio
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {!loading && failedStores.length > 0 && (
        <div style={{ fontSize: 12, color: C.textMuted, marginTop: 12 }}>
          Sin respuesta de{" "}
          {failedStores.map((f, i) => (
            <span key={f.store}>
              {i > 0 ? ", " : ""}
              <a href={f.url} target="_blank" rel="noreferrer">
                {f.store}
              </a>
            </span>
          ))}{" "}
          · toca para buscar directo en su web.
        </div>
      )}
      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 10 }}>
        Precios de las tiendas en línea, no de una sucursal. Los productos de tu
        lista se revisan automáticamente cada 10 minutos.
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Dónde comprar
export function Donde({ data }: { data: AlacenaData }) {
  const householdId = useHouseholdId();
  const [comuna, setComuna] = useState<string | null>(null);
  const [sucursalId, setSucursalId] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<CompareResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const lastAuto = useRef<string | null>(null);

  useEffect(() => {
    const p = leerSucursal(householdId);
    setComuna(p.comuna);
    setSucursalId(p.sucursalId);
    setReady(true);
  }, [householdId]);

  const sucursal = sucursalPorId(sucursalId);
  useEffect(() => {
    if (ready)
      guardarSucursal(
        { cadena: sucursal?.cadena ?? null, comuna, sucursalId },
        householdId,
      );
  }, [ready, comuna, sucursalId, sucursal, householdId]);

  const shopping = data.shopping;
  const selected = useMemo(
    () => shopping.filter((i) => !excluded[i.id] && i.name.trim().length >= 3),
    [shopping, excluded],
  );
  const options = useMemo(() => sucursalesDe(comuna), [comuna]);

  function compare(force: boolean, id: string | null) {
    const s = sucursalPorId(id);
    if (selected.length === 0) return;
    play("tap");
    vibrate(12);
    setLoading(true);
    compararSupermercados({
      items: selected.map((i) => ({ name: i.name, qty: Number(i.qty) || 1 })),
      comuna,
      store: s ? s.cadena : null,
      sucursal: s ? `${s.nombre} ${s.direccion}` : null,
      force,
    })
      .then(setResult)
      .catch(() =>
        setResult({
          stores: [],
          items: [],
          recommended: null,
          savings: 0,
          error: "No pudimos comparar ahora. Intenta de nuevo en un momento.",
        }),
      )
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (!ready || !sucursalId || selected.length === 0) return;
    if (lastAuto.current !== sucursalId) {
      lastAuto.current = sucursalId;
      compare(false, sucursalId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sucursalId, selected.length]);

  const stores = result?.stores ?? [];
  const best = result?.recommended
    ? stores.find((s) => s.store === result.recommended)
    : undefined;
  const select = { width: "100%", marginTop: 6 } as const;

  return (
    <div>
      <div style={panel}>
        {activeCountry().code === "CL" ? (
        <>
        <div style={sectionLabel}>Ubicación</div>
        <select
          className="ala-input"
          value={comuna ?? ""}
          onChange={(e) => {
            setComuna(e.target.value || null);
            setSucursalId(null);
            lastAuto.current = null;
            setResult(null);
          }}
          style={select}
          aria-label="Comuna de Santiago"
        >
          <option value="">Elige tu comuna…</option>
          {COMUNAS.map((c) => (
            <option value={c} key={c}>
              {c}
            </option>
          ))}
        </select>
        <div style={{ ...sectionLabel, marginTop: 12 }}>Sucursal</div>
        <select
          className="ala-input"
          value={sucursalId ?? ""}
          onChange={(e) => {
            setSucursalId(e.target.value || null);
            if (!e.target.value) setResult(null);
          }}
          style={select}
          disabled={!comuna}
          aria-label="Sucursal"
        >
          <option value="">
            {comuna
              ? "Todas las sucursales de la comuna"
              : "Elige primero la comuna"}
          </option>
          {options.map((s) => (
            <option value={s.id} key={s.id}>
              {s.nombre} — {s.direccion}
            </option>
          ))}
        </select>
        {sucursal && (
          <div
            style={{
              marginTop: 10,
              padding: "10px 12px",
              borderRadius: 12,
              background: C.greenSoft,
              border: `1px solid ${C.green}`,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800 }}>
              {sucursal.nombre}
            </div>
            <div style={{ fontSize: 12.5, color: C.text, marginTop: 2 }}>
              {sucursal.direccion} · {sucursal.comuna}
            </div>
            <div style={{ fontSize: 11.5, color: C.textMuted, marginTop: 4 }}>
              {loading
                ? "Cargando precios de esta cadena…"
                : `Precios de ${sucursal.cadena} en línea`}
            </div>
          </div>
        )}
        </>
        ) : (
          <div style={{ fontSize: 13.5, color: C.text, lineHeight: 1.5 }}>
            {activeCountry().flag} Comparamos tu lista en los supermercados en línea de <b>{activeCountry().name}</b>:{" "}
            {activeCountry().stores.map((s) => s.name).join(", ") || "aún no hay tiendas conectadas"}.
          </div>
        )}
        <button
          className="ala-press"
          onClick={() => compare(true, sucursalId)}
          disabled={loading || selected.length === 0}
          style={{
            width: "100%",
            marginTop: 12,
            border: "none",
            background: C.green,
            color: "#fff",
            borderRadius: 12,
            padding: "11px 12px",
            fontSize: 13,
            fontWeight: 800,
            cursor: loading || selected.length === 0 ? "default" : "pointer",
            opacity: loading || selected.length === 0 ? 0.6 : 1,
          }}
        >
          {loading
            ? "Cargando…"
            : sucursal
              ? "↻ Actualizar esta sucursal"
              : "↻ Comparar supermercados"}
        </button>
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 8 }}>
          Las direcciones son de referencia y los precios se consultan en las
          tiendas online de cada cadena.
        </div>
      </div>

      <div style={panel}>
        <div style={sectionLabel}>Lista a comparar ({selected.length})</div>
        {shopping.length === 0 && (
          <div style={{ fontSize: 13, color: C.textMuted, marginTop: 10 }}>
            Agrega productos en la pestaña Mi lista y vuelve aquí para saber
            dónde te conviene comprar.
          </div>
        )}
        {shopping.map((i) => {
          const on = !excluded[i.id];
          return (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                marginTop: 10,
                fontSize: 13.5,
                cursor: "pointer",
              }}
              key={i.id}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => setExcluded((x) => ({ ...x, [i.id]: on }))}
              />
              <span style={{ flex: 1, opacity: on ? 1 : 0.45 }}>
                {i.name}
                <span style={{ color: C.textMuted }}>
                  {" "}
                  × {i.qty} {i.unit}
                </span>
              </span>
            </label>
          );
        })}
      </div>

      {result && (
        <>
          {best && (
            <div
              className="ala-card"
              style={{
                ...panel,
                border: `1px solid ${C.green}`,
                background: C.greenSoft,
              }}
            >
              <div style={{ ...sectionLabel, color: C.green }}>
                {sucursal ? "Tu sucursal" : "Te conviene ir a"}
              </div>
              <div style={{ fontSize: 23, fontWeight: 900, marginTop: 4 }}>
                {sucursal ? sucursal.nombre : best.store}
              </div>
              <div style={{ fontSize: 12.5, color: C.text }}>
                {sucursal ? sucursal.direccion : (comuna ?? "")}
              </div>
              <div style={{ fontSize: 13.5, marginTop: 6, color: C.text }}>
                Tiene el mejor precio en <b>{best.cheapestCount}</b> de{" "}
                <b>{result.items.filter((i) => i.bestPrice != null).length}</b>{" "}
                productos con precio.
              </div>
              <div style={{ fontSize: 13.5, marginTop: 4 }}>
                Total estimado de la lista:{" "}
                <b>{money(best.totalWithFallback)}</b>
                {best.found < result.items.length
                  ? " (incluye faltantes al mejor precio)"
                  : ""}
              </div>
              {result.savings > 0 && (
                <div
                  style={{
                    fontSize: 13.5,
                    marginTop: 4,
                    color: C.green,
                    fontWeight: 800,
                  }}
                >
                  Ahorras hasta {money(result.savings)} vs la opción más cara.
                </div>
              )}
            </div>
          )}
          <div style={panel}>
            <div style={sectionLabel}>
              {sucursal
                ? "Resumen de la cadena"
                : "Comparación por supermercado"}
            </div>
            {stores.length === 0 && (
              <div style={{ fontSize: 13, color: C.textMuted, marginTop: 10 }}>
                {result.error ?? "No encontramos precios para esta lista."}
              </div>
            )}
            {stores.map((s, i) => (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: i === 0 ? "none" : `1px solid ${C.border}`,
                }}
                key={s.store}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 800 }}>
                    {s.store}
                  </div>
                  <div style={{ fontSize: 12, color: C.textMuted }}>
                    {s.found} productos · más barato en {s.cheapestCount}
                  </div>
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: s.store === result.recommended ? C.green : C.text,
                  }}
                >
                  {money(s.totalWithFallback)}
                </div>
              </div>
            ))}
          </div>
          {result.items.length > 0 && (
            <div style={panel}>
              <div style={sectionLabel}>Detalle por producto</div>
              {result.items.map((it, i) => (
                <div
                  style={{
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: i === 0 ? "none" : `1px solid ${C.border}`,
                  }}
                  key={`${it.name}-${i}`}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                      {it.name}
                      <span style={{ color: C.textMuted, fontWeight: 500 }}>
                        {" "}
                        × {it.qty}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: C.green,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {it.bestPrice == null
                        ? "sin precio"
                        : `${money(it.bestPrice)} · ${it.bestStore}`}
                    </div>
                  </div>
                  {it.quotes.length > 1 && (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: C.textMuted,
                        marginTop: 3,
                      }}
                    >
                      {it.quotes
                        .map((q) => `${q.store} ${money(q.price)}`)
                        .join(" · ")}
                    </div>
                  )}
                </div>
              ))}
              <div style={{ fontSize: 11, color: C.textMuted, marginTop: 12 }}>
                Precios de las tiendas en línea de cada cadena. Pueden no
                coincidir con los de tu sucursal.
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Habituales (un toque para agregar)
const STAPLES = ["Pan", "Leche", "Huevos", "Arroz", "Tomates", "Plátanos", "Papel higiénico", "Aceite", "Café", "Pollo", "Fideos", "Azúcar"];
const CAT_ICON: Record<string, string> = {
  Carne: "🥩",
  Pollo: "🍗",
  Pescado: "🐟",
  Embutidos: "🥓",
  "Arroz y granos": "🍚",
  "Frutas y verduras": "🥬",
  Lácteos: "🥛",
  Enlatados: "🥫",
  Snacks: "🍪",
  Bebidas: "🥤",
  Limpieza: "🧽",
  Otros: "🛍️",
};

const NAME_ICON: Array<[RegExp, string]> = [
  [/\bpan\b|marraqueta|hallulla/, "🍞"],
  [/huevo/, "🥚"],
  [/leche/, "🥛"],
  [/yogur/, "🥣"],
  [/queso/, "🧀"],
  [/arroz/, "🍚"],
  [/fideo|pasta|spaghetti/, "🍝"],
  [/platano|banana/, "🍌"],
  [/tomate/, "🍅"],
  [/manzana/, "🍎"],
  [/palta|aguacate/, "🥑"],
  [/papa\b|papas\b/, "🥔"],
  [/cebolla/, "🧅"],
  [/papel/, "🧻"],
  [/aceite/, "🫒"],
  [/cafe/, "☕"],
  [/te\b|\bté\b/, "🍵"],
  [/azucar/, "🍬"],
  [/pollo/, "🍗"],
  [/carne|posta|vacuno/, "🥩"],
  [/pescado|salmon|atun/, "🐟"],
  [/cerveza/, "🍺"],
  [/vino/, "🍷"],
  [/agua\b/, "💧"],
  [/jabon|detergente|lavaloza|cloro/, "🧼"],
  [/panal/, "👶"],
];
function itemIcon(name: string, cat: string): string {
  const n = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return NAME_ICON.find(([re]) => re.test(n))?.[1] ?? CAT_ICON[cat] ?? "🛍️";
}

type Falta = { name: string; qty: number; unit: string; price: number; cat: string; why: string; hot: boolean };
/** Lo que hay que comprar según la despensa y los hábitos del hogar: se acabó, queda poco o ya toca. */
function FaltaCard({ data, actions, onAdded }: { data: AlacenaData; actions: Actions; onAdded: (msg: string) => void }) {
  const habits = useMemo(() => computeHabits(data), [data]);
  const [all, setAll] = useState(false);
  const items = useMemo(() => {
    const out: Falta[] = [];
    const seen = new Set<string>();
    const push = (f: Falta) => {
      const k = f.name.trim().toLowerCase();
      if (seen.has(k) || findByName(data.shopping, f.name)) return;
      seen.add(k);
      out.push(f);
    };
    // 1) Se acabó en la despensa
    for (const p of data.pantry) if (p.qty <= 0) push({ name: p.name, qty: 1, unit: p.unit === "g" || p.unit === "ml" ? "unid" : p.unit, price: 0, cat: guessCategory(p.name).shopping, why: "Se acabó", hot: true });
    // 2) Lo que ya toca según cada cuánto lo compran
    for (const h of habits.items) {
      if (h.inList) continue;
      if (h.inPantry !== null && h.inPantry <= 0) push({ name: h.name, qty: h.qty, unit: h.unit, price: h.price, cat: h.cat, why: "Se acabó", hot: true });
      else if (h.count >= 2 && h.dueInDays != null && h.dueInDays <= 1 && (h.inPantry === null || h.inPantry <= 1))
        push({ name: h.name, qty: h.qty, unit: h.unit, price: h.price, cat: h.cat, why: h.everyDays ? `Lo compran cada ~${h.everyDays} días` : "Ya toca", hot: false });
    }
    // 3) Queda poco (1 unidad o menos de algo que se cuenta por unidades)
    for (const p of data.pantry) if (p.qty > 0 && p.qty <= 1 && /^(unid|paquete|lata|botella|caja|bolsa)$/i.test(p.unit)) push({ name: p.name, qty: 1, unit: p.unit, price: 0, cat: guessCategory(p.name).shopping, why: "Queda poco", hot: false });
    return out;
  }, [data.pantry, data.shopping, habits]);
  const add = (f: Falta) => {
    void actions.addShopping(f.name, f.qty || 1, f.unit || "unid", f.price || 0, f.cat || "Otros");
  };
  const shown = all ? items : items.slice(0, 6);
  return (
    <div className="ala-card" style={{ ...panel, marginTop: 14, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: items.length ? 6 : 0 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16 }}>🏠 Te falta en casa</div>
          <div style={{ fontSize: 12.5, color: C.textMuted }}>{items.length ? "Según tu despensa y lo que compran siempre." : "Revisé tu despensa: no falta nada de lo habitual. ✓"}</div>
        </div>
        {items.length > 1 && (
          <button
            className="ala-btn-primary ala-press"
            onClick={() => {
              items.forEach(add);
              play("add");
              vibrate(12);
              onAdded(`Agregué ${items.length} productos a la lista`);
            }}
            style={{ padding: "8px 12px", fontSize: 13, whiteSpace: "nowrap" }}
          >
            + Agregar todo
          </button>
        )}
      </div>
      {shown.map((f) => (
        <div key={f.name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
          <span style={{ fontSize: 22, width: 28, textAlign: "center" }}>{itemIcon(f.name, f.cat)}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 14.5 }}>{f.name}</span>
            <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: f.hot ? C.red : C.textMuted }}>{f.why}</span>
          </span>
          <button
            className="ala-chip ala-press"
            onClick={() => {
              add(f);
              play("add");
              vibrate(10);
              onAdded(`Agregado: ${f.name}`);
            }}
            style={{ padding: "6px 12px", fontWeight: 800 }}
            aria-label={`Agregar ${f.name} a la lista`}
          >
            + Agregar
          </button>
        </div>
      ))}
      {items.length > 6 && (
        <button className="ala-link" onClick={() => setAll(!all)} style={{ fontSize: 13, marginTop: 6 }}>
          {all ? "Ver menos" : `Ver ${items.length - 6} más`}
        </button>
      )}
      {!data.pantry.length && (
        <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 6, lineHeight: 1.4 }}>
          💡 Para que Kasa sepa qué falta, anota lo que tienes en <b>Despensa</b>. Cuando marcas algo como comprado aquí, pasa solo a la despensa.
        </div>
      )}
    </div>
  );
}

/** Recomendaciones que aprenden de los hábitos del hogar (y básicos si aún no hay historial). */
function Habituales({ data, actions, onAdded, lastAdded }: { data: AlacenaData; actions: Actions; onAdded: (name: string) => void; lastAdded: string | null }) {
  const habits = useMemo(() => computeHabits(data), [data]);
  const items = useMemo(() => {
    const learned = habits.items.filter((h) => !h.inList && h.score > 0).slice(0, 12);
    const fill = STAPLES.filter((n) => !findByName(data.shopping, n) && !learned.some((h) => h.key === n.toLowerCase()))
      .slice(0, Math.max(0, 8 - learned.length))
      .map((n) => ({ name: n, qty: 1, unit: "unid", price: 0, cat: guessCategory(n).shopping, tag: "", reason: "Básico de la casa" }));
    return [
      ...learned.map((h) => ({
        name: h.name,
        qty: h.qty,
        unit: h.unit,
        price: h.price,
        cat: h.cat,
        tag: h.inPantry !== null && h.inPantry <= 0 ? "Se acabó" : h.dueInDays != null && h.dueInDays <= 0 && h.count >= 2 ? "Ya toca" : h.everyDays ? `c/${h.everyDays} días` : "",
        reason: h.reason,
      })),
      ...fill,
    ];
  }, [habits, data.shopping]);
  const pairs = lastAdded ? goesWith(habits, data, lastAdded) : [];
  const add = (it: { name: string; qty: number; unit: string; price: number; cat: string }) => {
    play("add");
    vibrate(10);
    void actions.addShopping(it.name, it.qty, it.unit, it.price, it.cat);
    onAdded(it.name);
  };
  if (!items.length && !pairs.length) return null;
  const learnedAny = habits.items.some((h) => h.count >= 2);
  return (
    <div style={{ margin: "12px 0 10px" }}>
      {pairs.length > 0 && (
        <div className="ala-view ala-pairs">
          <span style={{ fontSize: 12.5 }}>🧠 Con {lastAdded!.toLowerCase()} sueles llevar:</span>
          {pairs.map((n) => (
            <button key={n} className="ala-chip" onClick={() => add({ name: n, qty: 1, unit: "unid", price: 0, cat: guessCategory(n).shopping })}>
              + {n}
            </button>
          ))}
        </div>
      )}
      <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.textMuted, marginBottom: 6 }}>
        {learnedAny ? "⚡ Agregar rápido · lo que más compran" : "⚡ Agregar rápido · un toque"}
      </div>
      <div className="ala-scroll-x" style={{ display: "flex", gap: 8, overflowX: "auto", padding: "8px 4px 4px" }}>
        {items.map((it) => (
          <button key={it.name} className="ala-press ala-tile" title={it.reason} onClick={() => add(it)}>
            {it.tag && <span className={`ala-tile-tag${it.tag === "Ya toca" || it.tag === "Se acabó" ? " is-hot" : ""}`}>{it.tag}</span>}
            <span style={{ fontSize: 22 }}>{itemIcon(it.name, it.cat)}</span>
            <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.2 }}>{it.name}</span>
            {(it.qty !== 1 || it.unit !== "unid") && (
              <span style={{ fontSize: 10.5, color: C.textMuted }}>
                {it.qty} {it.unit}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Compartir lista
/** Arma la lista como texto ordenado por pasillo y la comparte (WhatsApp u otra app). */
async function shareList(data: AlacenaData) {
  play("tap");
  const lines: string[] = ["🛒 *Lista de compras* (Kasa)", ""];
  let total = 0;
  const order = [...SHOPPING_CATEGORIES];
  const cats = [...new Set(data.shopping.map((i) => (order.includes(i.cat) ? i.cat : "Otros")))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  for (const cat of cats) {
    lines.push(`${CAT_ICON[cat] ?? "🛍️"} *${cat}*`);
    for (const i of data.shopping.filter((x) => (order.includes(x.cat) ? x.cat : "Otros") === cat)) {
      const qty = i.qty !== 1 || i.unit !== "unid" ? ` — ${i.qty} ${i.unit}` : "";
      lines.push(`▫️ ${i.name}${qty}${i.price ? ` (${money(i.price * i.qty)})` : ""}`);
      total += (i.price || 0) * i.qty;
    }
    lines.push("");
  }
  if (total > 0) lines.push(`💰 Total estimado: ${money(total)}`);
  const text = lines.join("\n").trim();
  try {
    if (navigator.share) {
      await navigator.share({ title: "Lista de compras", text });
      return;
    }
  } catch {
    return; // la persona canceló
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
}
