import { C, CATEGORY_COLORS, daysUntil, expiryText, money, timeAgo, type AlacenaData, type PantryItem, type Reminder } from "../../lib/alacena";
import { Avatar } from "../../components/Avatar";
import { NotifyButton } from "../Settings";
import type { Actions } from "../../lib/useAlacena";
import { panel } from "../../components/ui";
import type { MoreView, Tab } from "../MainApp";
import { activeCountry } from "../../lib/country";
import { analyze } from "../../lib/tracking";
import { computeHabits } from "../../lib/habits";
import { guessCategory } from "../../lib/alacena";
import { findByName } from "../../lib/assistant";
import { play, vibrate } from "../../lib/sound";

const LOW_STOCK = 1;
const label = {
  fontSize: 12,
  fontWeight: 800,
  letterSpacing: 0.8,
  textTransform: "uppercase" as const,
  color: C.textMuted,
  marginBottom: 10,
};

type Go = (t: Tab, sub?: MoreView) => void;

export function Inicio({
  data,
  actions,
  profileName,
  onGo,
  onAssistant,
  newOffers,
}: {
  data: AlacenaData;
  actions: Actions;
  profileName: string | null;
  onGo: Go;
  onAssistant: (ask?: string) => void;
  newOffers: number;
}) {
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

      <SmartCard data={data} actions={actions} onGo={onGo} onAssistant={onAssistant} newOffers={newOffers} />

      <div className="ala-actions">
        <ActionTile icon="🛒" title="Lista de compras" desc={data.shopping.length ? `${data.shopping.length} por comprar` : "Anotar lo que falta"} color={C.blue} bg={C.blueSoft} onClick={() => onGo("lista")} />
        <ActionTile icon="🥫" title="Despensa" desc={`${data.pantry.length} ${data.pantry.length === 1 ? "producto" : "productos"} en casa`} color={C.green} bg={C.greenSoft} onClick={() => onGo("despensa")} />
        <ActionTile icon="💲" title="Precios" desc="Comparar supermercados" color={C.gold} bg={C.goldSoft} onClick={() => onGo("precios")} />
        <ActionTile icon="✨" title="Asistente" desc="Escribe o habla" color={C.clay} bg={C.claySoft} onClick={onAssistant} />
      </div>
      <button className="ala-offers-banner ala-press" onClick={() => onGo("ofertas")}>
        <span style={{ fontSize: 24 }}>🔥</span>
        <span style={{ flex: 1, textAlign: "left" }}>
          <span style={{ display: "block", fontWeight: 800, fontSize: 15 }}>Ofertas de hoy</span>
          <span style={{ display: "block", fontSize: 12.5, opacity: 0.85 }}>
            {activeCountry().code !== "CL"
              ? `Supermercados de ${activeCountry().name} ${activeCountry().flag}`
              : newOffers > 0
                ? `${newOffers} nuevas · Descuentos Rata, Knasta y más`
                : "Descuentos Rata, Knasta, Mercado Libre y más"}
          </span>
        </span>
        {newOffers > 0 && <span className="ala-badge" style={{ position: "static" }}>{newOffers > 99 ? "99+" : newOffers}</span>}
        <span style={{ fontSize: 18 }}>›</span>
      </button>



      <Reminders data={data} actions={actions} onAssistant={onAssistant} />
      <Expiring data={data} onGo={onGo} />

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
              <Avatar value={a.avatar} size={22} />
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

function whenText(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const tomorrow = new Date(now.getTime() + 864e5).toDateString() === d.toDateString();
  const hour = d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return `hoy ${hour}`;
  if (tomorrow) return `mañana ${hour}`;
  return `${d.toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" })} ${hour}`;
}

function Reminders({ data, actions, onAssistant }: { data: AlacenaData; actions: Actions; onAssistant: () => void }) {
  const pending = data.reminders
    .filter((r) => !r.done)
    .sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
  const canNotify = typeof Notification !== "undefined";
  if (!pending.length) {
    return (
      <button className="ala-press ala-hint-card" onClick={onAssistant}>
        ⏰ <span>Crea recordatorios con el asistente: “recuérdame comprar pan mañana a las 10”.</span>
      </button>
    );
  }
  return (
    <section className="ala-card" style={panel}>
      <div style={{ ...label, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>⏰ Recordatorios</span>
        {canNotify && <NotifyButton compact />}
      </div>
      {pending.slice(0, 6).map((r: Reminder) => {
        const overdue = r.dueAt !== null && r.dueAt < Date.now();
        return (
          <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${C.bg}` }}>
            <button
              className="ala-press"
              aria-label={`Marcar “${r.text}” como hecho`}
              onClick={() => void actions.toggleReminder(r)}
              style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${C.green}`, background: "transparent", cursor: "pointer", flexShrink: 0 }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14.5, fontWeight: 600 }}>{r.text}</div>
              <div style={{ fontSize: 12, color: overdue ? C.red : C.textMuted }}>
                {r.dueAt ? (overdue ? `Vencido · ${whenText(r.dueAt)}` : whenText(r.dueAt)) : "Sin fecha"}
                {r.addedBy ? ` · ${r.addedBy}` : ""}
              </div>
            </div>
            <button
              aria-label={`Borrar “${r.text}”`}
              onClick={() => void actions.removeReminder(r)}
              style={{ border: "none", background: "transparent", color: C.textMuted, fontSize: 15, cursor: "pointer" }}
            >
              ✕
            </button>
          </div>
        );
      })}
    </section>
  );
}

function Expiring({ data, onGo }: { data: AlacenaData; onGo: Go }) {
  const soon = data.pantry
    .filter((p) => p.qty > 0 && p.expiresOn && (daysUntil(p.expiresOn) ?? 99) <= 5)
    .sort((a, b) => (daysUntil(a.expiresOn) ?? 0) - (daysUntil(b.expiresOn) ?? 0));
  if (!soon.length) return null;
  return (
    <section className="ala-card" style={panel}>
      <div style={label}>🥫 Por vencer</div>
      {soon.slice(0, 6).map((p) => {
        const e = expiryText(p.expiresOn)!;
        const bad = e.level === "expired" || e.level === "today";
        return (
          <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: `1px solid ${C.bg}` }}>
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{p.name}</span>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: bad ? C.red : C.gold }}>{e.text}</span>
          </div>
        );
      })}
      <More text="Ver la despensa" onClick={() => onGo("despensa")} />
    </section>
  );
}

// ---------------------------------------------------------------- Kasa te sugiere
type Insight = { icon: string; text: string; action: string; run: () => void };

/** Sugerencias del momento, calculadas con los datos del hogar (sin IA, al instante). */
function SmartCard({
  data,
  actions,
  onGo,
  onAssistant,
  newOffers,
}: {
  data: AlacenaData;
  actions: Actions;
  onGo: Go;
  onAssistant: (ask?: string) => void;
  newOffers: number;
}) {
  const items: Insight[] = [];
  // 1. Lo que ya toca comprar según los hábitos del hogar (o se acabó en la despensa).
  const due = computeHabits(data).due.slice(0, 4);
  const missing = data.pantry.filter((p) => p.qty <= 0 && !findByName(data.shopping, p.name) && !due.some((h) => h.key === p.name.trim().toLowerCase())).slice(0, Math.max(0, 4 - due.length));
  const toBuy = [
    ...due.map((h) => ({ name: h.name, qty: h.qty, unit: h.unit, price: h.price, cat: h.cat })),
    ...missing.map((p) => ({ name: p.name, qty: 1, unit: "unid", price: 0, cat: guessCategory(p.name).shopping })),
  ];
  if (toBuy.length) {
    const names = toBuy.map((p) => p.name);
    const learned = due.some((h) => h.count >= 2);
    items.push({
      icon: learned ? "🧠" : "🛒",
      text: `${learned ? "Según tus compras, ya toca" : "Se acabó"}: ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`}.`,
      action: "Agregar a la lista",
      run: () => {
        play("add");
        vibrate(12);
        for (const p of toBuy) void actions.addShopping(p.name, p.qty, p.unit, p.price, p.cat);
      },
    });
  }
  // 2. Un producto seguido está en su mejor momento.
  const best = data.tracked.map((t) => ({ t, a: analyze(t, data.pricePoints) })).find((x) => x.a.verdict === "comprar");
  if (best) {
    items.push({
      icon: "📉",
      text: `${best.t.name.split(" ").slice(0, 4).join(" ")} está a ${best.a.current != null ? money(best.a.current) : "buen precio"}: ${best.a.title.toLowerCase()}.`,
      action: "Ver",
      run: () => onGo("mas", "seguimiento"),
    });
  }
  // 3. Algo vence pronto: idea de receta.
  const exp = data.pantry.filter((p) => p.qty > 0 && p.expiresOn && (daysUntil(p.expiresOn) ?? 99) <= 2 && (daysUntil(p.expiresOn) ?? -9) >= 0)[0];
  if (exp) {
    items.push({
      icon: "🍳",
      text: `${exp.name}: ${(expiryText(exp.expiresOn!)?.text ?? "vence pronto").toLowerCase()}. Úsalo antes de que se pierda.`,
      action: "¿Qué cocino?",
      run: () => onAssistant(`¿Qué puedo cocinar con ${exp.name} y lo que tengo en la despensa?`),
    });
  }
  // 4. Ofertas nuevas de sus intereses.
  if (newOffers > 0) items.push({ icon: "🔥", text: `${newOffers} ofertas nuevas de lo que les interesa.`, action: "Ver", run: () => onGo("ofertas") });
  // 5. Lista con varios productos: dónde conviene.
  if (data.shopping.length >= 3 && items.length < 3) {
    items.push({
      icon: "🧾",
      text: `Tienes ${data.shopping.length} productos por comprar.`,
      action: "¿Dónde conviene?",
      run: () => onAssistant("¿En qué supermercado me conviene comprar mi lista de compras?"),
    });
  }
  if (!items.length) return null;
  return (
    <section className="ala-smart" aria-label="Kasa te sugiere">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase" }}>✨ Kasa te sugiere</span>
        <button className="ala-smart-ask" onClick={() => onAssistant()}>
          Preguntar algo
        </button>
      </div>
      {items.slice(0, 3).map((it, i) => (
        <div key={i} className="ala-smart-row">
          <span style={{ fontSize: 20 }}>{it.icon}</span>
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.35 }}>{it.text}</span>
          <button className="ala-smart-btn ala-press" onClick={it.run}>
            {it.action}
          </button>
        </div>
      ))}
    </section>
  );
}
