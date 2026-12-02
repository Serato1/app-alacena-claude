import { C, CATEGORY_COLORS, money, timeAgo, type AlacenaData, type PantryItem } from "../../lib/alacena";
import { panel } from "../../components/ui";
import type { Tab } from "../MainApp";

const LOW_STOCK = 1;
const label = {
  fontSize: 12,
  fontWeight: 800,
  letterSpacing: 0.8,
  textTransform: "uppercase" as const,
  color: C.textMuted,
  marginBottom: 10,
};

type Go = (t: Tab, sub?: "mascotas" | "deseos" | "actividad" | null) => void;

export function Inicio({ data, profileName, onGo, onAssistant }: { data: AlacenaData; profileName: string | null; onGo: Go; onAssistant: () => void }) {
  const low = data.pantry.filter((p) => p.qty <= LOW_STOCK).sort((a, b) => a.qty - b.qty);
  const total = data.shopping.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
  const noPrice = data.shopping.filter((i) => !i.price).length;
  const recent = data.activity.slice(0, 3);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Buenos días" : hour < 20 ? "Buenas tardes" : "Buenas noches";

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 21, fontWeight: 800, color: C.text, letterSpacing: -0.4 }}>
          {greeting}
          {profileName ? `, ${profileName}` : ""}
        </div>
        <div style={{ fontSize: 13, color: C.textMuted }}>Así está tu casa hoy.</div>
      </div>

      <div className="ala-actions">
        <ActionTile icon="🛒" title="Lista de compras" desc={data.shopping.length ? `${data.shopping.length} por comprar` : "Anotar lo que falta"} color={C.blue} bg={C.blueSoft} onClick={() => onGo("lista")} />
        <ActionTile icon="🥫" title="Despensa" desc={`${data.pantry.length} ${data.pantry.length === 1 ? "producto" : "productos"} en casa`} color={C.green} bg={C.greenSoft} onClick={() => onGo("despensa")} />
        <ActionTile icon="💲" title="Precios" desc="Comparar supermercados" color={C.gold} bg={C.goldSoft} onClick={() => onGo("precios")} />
        <ActionTile icon="✨" title="Asistente" desc="Escribe o habla" color={C.clay} bg={C.claySoft} onClick={onAssistant} />
      </div>



      <section className="ala-card" style={panel}>
        <div style={label}>Se está acabando</div>
        {low.length === 0 ? (
          <Muted text="Nada por agotarse. Tu despensa está bien surtida." />
        ) : (
          <>
            {low.slice(0, 5).map((p) => (
              <LowItem item={p} key={p.id} />
            ))}
            {low.length > 5 && <More text={`Ver los ${low.length} productos`} onClick={() => onGo("despensa")} />}
          </>
        )}
      </section>

      <section className="ala-card" style={panel}>
        <div style={label}>Próxima compra</div>
        {data.shopping.length === 0 ? (
          <Muted text="Tu lista de compras está vacía." />
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
              <div style={{ fontSize: 28, fontWeight: 800, color: C.text, letterSpacing: -0.5 }}>{money(total)}</div>
              <div style={{ fontSize: 12.5, color: C.textMuted }}>estimado</div>
            </div>
            {noPrice > 0 && (
              <div style={{ fontSize: 12, color: C.clay, background: C.claySoft, borderRadius: 10, padding: "6px 10px", marginBottom: 10 }}>
                {noPrice === 1 ? "1 producto no tiene precio" : `${noPrice} productos no tienen precio`}: el total solo suma los que sí lo
                tienen.
              </div>
            )}
            {data.shopping.slice(0, 4).map((i) => (
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0", fontSize: 14 }} key={i.id}>
                <span>
                  {i.name}
                  <span style={{ color: C.textMuted }}>
                    {" · "}
                    {i.qty} {i.unit}
                  </span>
                </span>
                <span style={{ color: i.price > 0 ? C.text : C.textMuted }}>{i.price > 0 ? money(i.price * (i.qty || 1)) : "sin precio"}</span>
              </div>
            ))}
            <More text="Ir a la lista de compras" onClick={() => onGo("lista")} />
          </>
        )}
      </section>

      {recent.length > 0 && (
        <section className="ala-card" style={panel}>
          <div style={label}>Lo último en la casa</div>
          {recent.map((a) => (
            <div style={{ display: "flex", gap: 8, padding: "5px 0", fontSize: 13.5 }} key={a.id}>
              <span>{a.avatar ?? "🙂"}</span>
              <span style={{ flex: 1 }}>
                <strong style={{ fontWeight: 700 }}>{a.who}</strong> {a.text}
              </span>
              <span style={{ color: C.textMuted, fontSize: 12, whiteSpace: "nowrap" }}>{timeAgo(a.time)}</span>
            </div>
          ))}
          <More text="Ver toda la actividad" onClick={() => onGo("mas", "actividad")} />
        </section>
      )}
    </div>
  );
}

function Stat({ value, label: text, color, bg, onClick }: { value: number; label: string; color: string; bg: string; onClick: () => void }) {
  return (
    <button
      className="ala-press"
      onClick={onClick}
      style={{
        flex: 1,
        background: C.card,
        border: `1px solid ${C.border}`,
        borderRadius: 18,
        padding: "12px 8px",
        cursor: "pointer",
        textAlign: "center",
        boxShadow: "0 1px 2px rgba(16,24,40,0.04)",
      }}
    >
      <div style={{ display: "inline-grid", placeItems: "center", minWidth: 44, height: 36, padding: "0 8px", borderRadius: 12, background: bg }}>
        <span style={{ fontSize: 22, fontWeight: 800, color, lineHeight: 1 }}>{value}</span>
      </div>
      <div style={{ fontSize: 11.5, color: C.textMuted, marginTop: 6 }}>{text}</div>
    </button>
  );
}

function LowItem({ item }: { item: PantryItem }) {
  const empty = item.qty <= 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: `1px solid ${C.bg}` }}>
      <span style={{ width: 8, height: 8, borderRadius: 4, background: CATEGORY_COLORS[item.cat] ?? C.textMuted, flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{item.name}</span>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: empty ? C.red : C.clay }}>{empty ? "sin stock" : `${item.qty} ${item.unit}`}</span>
    </div>
  );
}

function More({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button
      className="ala-press"
      onClick={onClick}
      style={{ marginTop: 10, background: "transparent", border: "none", padding: 0, color: C.green, fontWeight: 700, fontSize: 13, cursor: "pointer" }}
    >
      {text} →
    </button>
  );
}

function Muted({ text }: { text: string }) {
  return <div style={{ fontSize: 13.5, color: C.textMuted }}>{text}</div>;
}

function ActionTile({ icon, title, desc, color, bg, onClick }: { icon: string; title: string; desc: string; color: string; bg: string; onClick: () => void }) {
  return (
    <button className="ala-press ala-action" onClick={onClick} style={{ background: bg }}>
      <span style={{ fontSize: 26 }}>{icon}</span>
      <span style={{ fontWeight: 800, fontSize: 15, color }}>{title}</span>
      <span style={{ fontSize: 12.5, color: C.textMuted }}>{desc}</span>
    </button>
  );
}
