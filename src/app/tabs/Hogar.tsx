import { useState } from "react";
import { C, PET_KINDS, grams, money, timeAgo, type AlacenaData } from "../../lib/alacena";
import type { Actions } from "../../lib/useAlacena";
import { play, vibrate } from "../../lib/sound";
import { DeleteButton, Empty, Field, FormCard, LinkButton, PrimaryButton, Row, Segmented, Select, SmallButton, rowCard } from "../../components/ui";

type Props = { data: AlacenaData; actions: Actions };

export function Hogar({ data, actions }: Props) {
  const [view, setView] = useState<"mascotas" | "deseos" | "actividad">("mascotas");
  return (
    <div>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { id: "mascotas", label: "🐾 Mascotas" },
          { id: "deseos", label: "⭐ Deseos" },
          { id: "actividad", label: "📋 Actividad" },
        ]}
      />
      <div className="ala-view" key={view}>
        {view === "mascotas" && <Mascotas data={data} actions={actions} />}
        {view === "deseos" && <Deseos data={data} actions={actions} />}
        {view === "actividad" && <Actividad data={data} />}
      </div>
    </div>
  );
}

const toGrams = (amount: string, unit: string) => {
  const n = parseFloat(amount);
  return n > 0 ? (unit === "kg" ? n * 1000 : n) : 0;
};

function Mascotas({ data, actions }: Props) {
  const [form, setForm] = useState({ name: "", kind: "Perro", foodName: "", amount: "", amountUnit: "kg", daily: "300" });
  const [editDaily, setEditDaily] = useState<Record<string, string | undefined>>({});
  const [refill, setRefill] = useState<Record<string, string | undefined>>({});

  const total = toGrams(form.amount, form.amountUnit);
  const daily = parseFloat(form.daily);
  const days = daily > 0 ? Math.floor(total / daily) : 0;

  function add() {
    if (!form.name.trim() || !total || !daily || daily <= 0) return;
    void actions.addPet(form.name.trim(), form.kind, form.foodName.trim(), total, daily);
    setForm({ ...form, name: "", foodName: "", amount: "" });
  }

  return (
    <div>
      <FormCard accent={C.gold}>
        <Row>
          <Field placeholder="Nombre de la mascota" value={form.name} onChange={(v) => setForm({ ...form, name: v })} flex={2} />
          <Select
            label="Especie"
            value={form.kind}
            onChange={(v) => setForm({ ...form, kind: v, daily: v === "Gato" ? "60" : form.daily })}
            options={PET_KINDS}
            flex={1.3}
          />
        </Row>
        <Row>
          <Field placeholder="Comida (ej: Dog Chow adulto)" value={form.foodName} onChange={(v) => setForm({ ...form, foodName: v })} flex={1} />
        </Row>
        <Row>
          <Field placeholder="Cantidad de comida" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} type="number" flex={1} />
          <Select label="Unidad" value={form.amountUnit} onChange={(v) => setForm({ ...form, amountUnit: v })} options={["kg", "g"]} flex={0.7} />
        </Row>
        <div style={{ fontSize: 12, color: C.gold, fontWeight: 700, marginBottom: 6 }}>
          Ración diaria (gramos por día){form.kind === "Gato" ? " · gatos: 60 g" : ""}:
        </div>
        <Row>
          <Field placeholder="g por día" value={form.daily} onChange={(v) => setForm({ ...form, daily: v })} type="number" flex={1} />
        </Row>
        {total > 0 && daily > 0 && <div style={{ fontSize: 13, color: C.gold, marginBottom: 8 }}>= alcanza para unos {days} días</div>}
        <PrimaryButton onClick={add} label="Registrar comida" color={C.gold} />
      </FormCard>

      {data.pets.length === 0 && <Empty text="Registra la comida de tu mascota para ver cuánto le queda." />}

      <div style={{ marginTop: 18 }}>
        {data.pets.map((p) => {
          const daysLeft = p.dailyGrams > 0 ? Math.floor(p.remainingGrams / p.dailyGrams) : 0;
          const pct = p.totalGrams > 0 ? Math.min(100, (p.remainingGrams / p.totalGrams) * 100) : 0;
          const low = daysLeft <= 3;
          return (
            <div className="ala-card" style={{ ...rowCard, flexDirection: "column", alignItems: "stretch", gap: 10 }} key={p.id}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {p.name} <span style={{ fontWeight: 500, color: C.textMuted }}>· {p.kind}</span>
                  </div>
                  <div style={{ fontSize: 12, color: C.textMuted }}>
                    {p.foodName ? `${p.foodName} · ` : ""}
                    {grams(p.totalGrams)} comprados{p.date ? ` · ${p.date}` : ""}
                    {p.addedBy ? ` · ${p.addedBy}` : ""}
                  </div>
                </div>
                <DeleteButton onClick={() => void actions.removePet(p)} label={`Eliminar ${p.name}`} />
              </div>
              <div style={{ background: low ? C.redSoft : C.goldSoft, borderRadius: 12, padding: "10px 12px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: 21, fontWeight: 800, color: low ? C.red : C.gold }}>{grams(p.remainingGrams)}</div>
                    <div style={{ fontSize: 12, color: C.textMuted }}>
                      quedan ~{daysLeft} días · {p.dailyGrams} g al día
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <SmallButton onClick={() => void actions.feedPet(p, 1)} label="Alimentar" wide />
                    <SmallButton onClick={() => void actions.feedPet(p, -1)} label="+" aria="Devolver una ración" />
                  </div>
                </div>
                <div style={{ marginTop: 10, height: 7, borderRadius: 99, background: "rgba(0,0,0,0.08)", overflow: "hidden" }}>
                  <div className="ala-bar" style={{ width: `${pct}%`, height: "100%", background: low ? C.red : C.gold }} />
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  background: C.inputBg,
                  border: `1px solid ${C.border}`,
                  borderRadius: 12,
                  padding: "8px 10px",
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Descuento automático diario</div>
                  <div style={{ fontSize: 11, color: C.textMuted }}>
                    {p.autoDaily
                      ? `Se descuentan ${p.dailyGrams} g cada día · último día aplicado: ${p.lastAutoDate}`
                      : "Desactivado · solo se descuenta al alimentar"}
                  </div>
                </div>
                <button
                  className="ala-press"
                  role="switch"
                  aria-checked={p.autoDaily}
                  aria-label="Descuento automático diario"
                  onClick={() => {
                    play("tap");
                    void actions.toggleAutoDaily(p);
                  }}
                  style={{
                    border: "none",
                    cursor: "pointer",
                    width: 46,
                    height: 26,
                    borderRadius: 99,
                    flexShrink: 0,
                    background: p.autoDaily ? C.green : "rgba(0,0,0,0.15)",
                    position: "relative",
                    transition: "background .15s",
                  }}
                >
                  <span
                    style={{ position: "absolute", top: 3, left: p.autoDaily ? 23 : 3, width: 20, height: 20, borderRadius: 99, background: C.card, transition: "left .15s" }}
                  />
                </button>
              </div>
              {refill[p.id] === undefined ? (
                <div style={{ display: "flex", gap: 14 }}>
                  <LinkButton color={C.gold} label="Agregar más comida" onClick={() => setRefill((r) => ({ ...r, [p.id]: "" }))} />
                  {editDaily[p.id] === undefined && (
                    <LinkButton color={C.textMuted} label="Cambiar ración diaria" onClick={() => setEditDaily((d) => ({ ...d, [p.id]: String(p.dailyGrams) }))} />
                  )}
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8 }}>
                  <Field placeholder="kg a agregar" value={refill[p.id] ?? ""} onChange={(v) => setRefill((r) => ({ ...r, [p.id]: v }))} type="number" flex={1} />
                  <SmallButton
                    wide
                    label="OK"
                    onClick={() => {
                      const kg = parseFloat(refill[p.id] ?? "");
                      if (!kg || kg <= 0) return;
                      void actions.refillPet(p, kg * 1000);
                      setRefill((r) => ({ ...r, [p.id]: undefined }));
                    }}
                  />
                </div>
              )}
              {editDaily[p.id] !== undefined && (
                <div style={{ display: "flex", gap: 8 }}>
                  <Field placeholder="g por día" value={editDaily[p.id] ?? ""} onChange={(v) => setEditDaily((d) => ({ ...d, [p.id]: v }))} type="number" flex={1} />
                  <SmallButton
                    wide
                    label="OK"
                    onClick={() => {
                      const g = parseFloat(editDaily[p.id] ?? "");
                      if (!g || g <= 0) return;
                      void actions.updateDailyGrams(p.id, g);
                      setEditDaily((d) => ({ ...d, [p.id]: undefined }));
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function safeLink(link: string): string | null {
  const l = link.trim();
  if (!l) return null;
  const withProto = /^https?:\/\//i.test(l) ? l : `https://${l}`;
  try {
    const u = new URL(withProto);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

function Deseos({ data, actions }: Props) {
  const [form, setForm] = useState({ name: "", store: "", price: "", link: "" });
  function add() {
    if (!form.name.trim()) return;
    void actions.addWish(form.name.trim(), form.store.trim(), form.price ? parseFloat(form.price) || 0 : 0, form.link.trim());
    setForm({ name: "", store: "", price: "", link: "" });
  }
  return (
    <div>
      <FormCard accent={C.gold}>
        <Row>
          <Field placeholder="Ej: Freidora de aire" value={form.name} onChange={(v) => setForm({ ...form, name: v })} flex={2} />
          <Field placeholder="Precio $" value={form.price} onChange={(v) => setForm({ ...form, price: v })} type="number" flex={1} />
        </Row>
        <Row>
          <Field placeholder="Dónde comprarlo" value={form.store} onChange={(v) => setForm({ ...form, store: v })} flex={1} />
        </Row>
        <Row>
          <Field placeholder="Link (opcional)" value={form.link} onChange={(v) => setForm({ ...form, link: v })} flex={1} />
        </Row>
        <PrimaryButton onClick={add} label="Agregar a deseos" color={C.gold} />
      </FormCard>
      {data.wishlist.length === 0 && <Empty text="Anota aquí lo que quieran comprar más adelante, como recordatorio." />}
      <div style={{ marginTop: 18 }}>
        {data.wishlist.map((w) => {
          const href = safeLink(w.link);
          return (
            <div className="ala-card" style={{ ...rowCard, alignItems: "flex-start", gap: 10, opacity: w.done ? 0.55 : 1 }} key={w.id}>
              <button
                className="ala-press"
                role="checkbox"
                aria-checked={w.done}
                aria-label={`Marcar ${w.name} como comprado`}
                onClick={() => {
                  play(w.done ? "tap" : "pop");
                  vibrate(12);
                  void actions.toggleWish(w);
                }}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 8,
                  border: `2px solid ${C.gold}`,
                  background: w.done ? C.gold : "transparent",
                  color: "#fff",
                  fontSize: 13,
                  marginTop: 2,
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                {w.done ? "✓" : ""}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15, textDecoration: w.done ? "line-through" : "none" }}>{w.name}</div>
                <div style={{ fontSize: 13, color: C.textMuted }}>
                  {w.store || "Tienda sin definir"}
                  {w.price ? ` · ${money(w.price)}` : ""}
                  {w.addedBy ? ` · ${w.addedBy}` : ""}
                </div>
                {href && (
                  <a href={href} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: C.blue, fontWeight: 600, display: "inline-block", marginTop: 4 }}>
                    🔗 Ver producto
                  </a>
                )}
              </div>
              <DeleteButton onClick={() => void actions.removeWish(w)} label={`Eliminar ${w.name}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const ICONS: Record<string, string> = { add: "➕", remove: "🗑️", buy: "🛒", portion: "🍽️" };
const BGS: Record<string, string> = { add: C.greenSoft, remove: C.redSoft, buy: C.blueSoft, portion: C.claySoft };

function Actividad({ data }: { data: AlacenaData }) {
  if (data.activity.length === 0) return <Empty text="Todavía no hay movimientos registrados." />;
  return (
    <div>
      {data.activity.map((a) => (
        <div className="ala-card" style={{ ...rowCard, gap: 10 }} key={a.id}>
          <span
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: BGS[a.action] ?? C.greenSoft,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 15,
              flexShrink: 0,
            }}
          >
            {ICONS[a.action] ?? "•"}
          </span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14 }}>
              <span style={{ fontWeight: 700 }}>
                {a.avatar} {a.who}
              </span>{" "}
              {a.text}
            </div>
            <div style={{ fontSize: 12, color: C.textMuted }}>{timeAgo(a.time)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
