// Seguimiento de precios: productos que le interesan al hogar, su historial y si conviene comprar.
import { useEffect, useMemo, useState } from "react";
import { C, money, type AlacenaData, type TrackedProduct } from "../lib/alacena";
import type { Actions, TrackInput } from "../lib/useAlacena";
import { buscarPrecios, buscarProductos, historialSoloTodo, type Quote, type StoreProduct, type TechProduct } from "../lib/api";
import { analyze, VERDICT_STYLE, type Analysis, type Point } from "../lib/tracking";
import { unitPrice } from "../../shared/units";
import { normalize } from "../../shared/text";
import { play } from "../lib/sound";
import { activeCountry } from "../lib/country";

const dateLabel = (t: number) => new Date(t).toLocaleDateString("es-CL", { day: "numeric", month: "short" });

// ---------------------------------------------------------------- Conversión a "seguir"
export function trackFromStoreProduct(p: StoreProduct, query: string): TrackInput {
  return {
    name: p.title,
    store: p.store,
    source: "knasta",
    knastaKid: p.kid,
    query,
    url: p.url,
    image: p.image,
    price: p.price,
    listPrice: p.prevPrice && p.prevPrice > p.price ? p.prevPrice : undefined,
    hints: { prevPrice: p.prevPrice, prevDay: p.prevDay, bestPrice: p.bestPrice, bestDay: p.bestDay },
  };
}
export function trackFromQuote(q: Quote, query: string): TrackInput {
  return { name: q.productName, store: q.store, source: "super", query, url: q.url, price: q.price, listPrice: q.listPrice };
}
export function trackFromTech(p: Pick<TechProduct, "id" | "name" | "image" | "page" | "price">, query: string, store = "SoloTodo", url?: string): TrackInput {
  return { name: p.name, store, source: "solotodo", solotodoId: p.id, query, url: url ?? p.page, image: p.image, price: p.price };
}
export function isTracked(data: AlacenaData, store: string, name: string, kid?: string, solotodoId?: number): boolean {
  return data.tracked.some(
    (t) => (kid && t.knastaKid === kid) || (solotodoId && t.solotodoId === solotodoId) || (t.store === store && normalize(t.name) === normalize(name)),
  );
}

/** Para SoloTodo: agrega el historial de 30 días y la tienda más barata de hoy antes de seguirlo. */
async function withSoloTodoHistory(input: TrackInput): Promise<TrackInput> {
  if (input.source !== "solotodo" || !input.solotodoId || input.seed) return input;
  try {
    const r = await historialSoloTodo(input.solotodoId);
    const h = r.history;
    if (!h) return input;
    return {
      ...input,
      price: h.current?.price ?? input.price,
      listPrice: h.current && h.current.normal > h.current.price ? h.current.normal : input.listPrice,
      store: h.current?.store ? `${h.current.store} (vía SoloTodo)` : input.store,
      url: h.current?.url ?? input.url,
      seed: h.daily.map((d) => ({ t: new Date(`${d.day}T12:00:00`).getTime(), price: d.price })),
    };
  } catch {
    return input;
  }
}

/** Botón pequeño "📈 Seguir" que se usa en Precios y Ofertas. */
export function FollowButton({ data, actions, input, compact }: { data: AlacenaData; actions: Actions; input: TrackInput; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const following = isTracked(data, input.store, input.name, input.knastaKid, input.solotodoId);
  return (
    <button
      className="ala-press"
      disabled={busy || following}
      onClick={async () => {
        play("pop");
        setBusy(true);
        await actions.trackProduct(await withSoloTodoHistory(input));
        setBusy(false);
      }}
      title={following ? "Ya sigues este precio (Más → Seguimiento de precios)" : "Seguir el precio de este producto"}
      style={{
        border: "none",
        background: following ? C.greenSoft : C.goldSoft,
        color: following ? C.green : C.gold,
        borderRadius: 10,
        padding: compact ? "6px 8px" : "8px 12px",
        fontSize: compact ? 11 : 13,
        fontWeight: 800,
        cursor: following ? "default" : "pointer",
        flexShrink: 0,
        whiteSpace: "nowrap",
      }}
    >
      {following ? "✓ Siguiendo" : busy ? "…" : "📈 Seguir"}
    </button>
  );
}

// ---------------------------------------------------------------- Gráfico
function Chart({ series, target }: { series: Point[]; target: number | null }) {
  const W = 320;
  const H = 120;
  const pad = { l: 4, r: 4, t: 10, b: 18 };
  if (series.length === 0) return null;
  const now = Date.now();
  const pts = [...series, { t: now, price: series[series.length - 1].price }];
  const t0 = pts[0].t;
  const t1 = Math.max(now, t0 + 86_400_000);
  const prices = pts.map((p) => p.price).concat(target ? [target] : []);
  let lo = Math.min(...prices);
  let hi = Math.max(...prices);
  if (hi === lo) {
    hi += Math.max(1, hi * 0.05);
    lo -= Math.max(1, lo * 0.05);
  }
  const x = (t: number) => pad.l + ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - (p - lo) / (hi - lo)) * (H - pad.t - pad.b);
  // Escalones: el precio se mantiene hasta el siguiente cambio.
  let d = `M${x(pts[0].t)},${y(pts[0].price)}`;
  for (let i = 1; i < pts.length; i++) d += ` H${x(pts[i].t)} V${y(pts[i].price)}`;
  const minP = series.reduce((m, p) => (p.price < m.price ? p : m), series[0]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Historial de precio" style={{ display: "block" }}>
      {target && (
        <>
          <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} stroke="var(--c-gold)" strokeDasharray="4 4" strokeWidth={1.5} />
          <text x={W - pad.r} y={y(target) - 4} textAnchor="end" fontSize={10} fill="var(--c-gold)" fontWeight={700}>
            tu objetivo
          </text>
        </>
      )}
      <path d={d} fill="none" stroke="var(--c-blue)" strokeWidth={2.5} strokeLinejoin="round" />
      {series.map((p, i) => (
        <circle key={i} cx={x(p.t)} cy={y(p.price)} r={p === minP ? 4.5 : 3} fill={p === minP ? "var(--c-green)" : p.fromHint ? "var(--c-textMuted)" : "var(--c-blue)"} />
      ))}
      <text x={pad.l} y={H - 4} fontSize={10} fill="var(--c-textMuted)">
        {dateLabel(t0)}
      </text>
      <text x={W - pad.r} y={H - 4} fontSize={10} fill="var(--c-textMuted)" textAnchor="end">
        hoy
      </text>
    </svg>
  );
}

function Spark({ series }: { series: Point[] }) {
  if (series.length < 2) return null;
  const W = 64;
  const H = 24;
  const ps = series.map((p) => p.price);
  const lo = Math.min(...ps);
  const hi = Math.max(...ps) || 1;
  const t0 = series[0].t;
  const t1 = series[series.length - 1].t || t0 + 1;
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
  const y = (p: number) => (hi === lo ? H / 2 : 2 + (1 - (p - lo) / (hi - lo)) * (H - 4));
  return (
    <svg width={W} height={H} aria-hidden="true">
      <polyline points={series.map((p) => `${x(p.t)},${y(p.price)}`).join(" ")} fill="none" stroke="var(--c-blue)" strokeWidth={2} />
    </svg>
  );
}

function VerdictChip({ a }: { a: Analysis }) {
  const s = VERDICT_STYLE[a.verdict];
  return (
    <span style={{ fontSize: 11, fontWeight: 800, color: s.color, background: s.bg, borderRadius: 7, padding: "3px 7px", whiteSpace: "nowrap" }}>
      {s.icon} {a.title}
    </span>
  );
}

// ---------------------------------------------------------------- Pantalla principal
export function Seguimiento({ data, actions }: { data: AlacenaData; actions: Actions }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = data.tracked.find((t) => t.id === openId) ?? null;
  if (open) return <Detail t={open} data={data} actions={actions} onBack={() => setOpenId(null)} />;

  const list = data.tracked
    .map((t) => ({ t, a: analyze(t, data.pricePoints) }))
    .sort((x, y) => ({ comprar: 0, normal: 1, nuevo: 2, esperar: 3 })[x.a.verdict] - ({ comprar: 0, normal: 1, nuevo: 2, esperar: 3 })[y.a.verdict]);

  return (
    <div>
      <AddSearch data={data} actions={actions} />
      {list.length === 0 ? (
        <div className="ala-card" style={{ padding: 16, borderRadius: 16, background: C.card, border: `1px solid ${C.border}`, fontSize: 14, color: C.textMuted, lineHeight: 1.5 }}>
          Busca arriba un producto que te interese (por ejemplo “freidora de aire” o “papel higiénico”) y toca <b>📈 Seguir</b>. También puedes
          seguir productos desde <b>Precios</b> y <b>Ofertas</b>. Revisamos su precio cada hora y te avisamos al celular cuando baja.
        </div>
      ) : (
        <>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: C.textMuted, margin: "16px 2px 8px" }}>
            Siguiendo ({list.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {list.map(({ t, a }) => {
              const change = a.first && a.current != null ? a.current - a.first.price : 0;
              return (
                <button
                  key={t.id}
                  className="ala-press ala-card"
                  onClick={() => {
                    play("tap");
                    setOpenId(t.id);
                    window.scrollTo({ top: 0 });
                  }}
                  style={{ display: "flex", gap: 12, alignItems: "center", padding: 12, borderRadius: 16, background: C.card, border: `1px solid ${C.border}`, textAlign: "left", cursor: "pointer", width: "100%", color: C.text }}
                >
                  {t.image ? (
                    <img src={t.image} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: 52, height: 52, objectFit: "contain", borderRadius: 10, background: "#fff", flexShrink: 0 }} />
                  ) : (
                    <span style={{ width: 52, height: 52, borderRadius: 10, background: C.segBg, display: "grid", placeItems: "center", fontSize: 24, flexShrink: 0 }}>🛒</span>
                  )}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{t.name}</span>
                    <span style={{ display: "block", fontSize: 12, color: C.textMuted, margin: "2px 0 5px" }}>{t.store}</span>
                    <VerdictChip a={a} />
                  </span>
                  <span style={{ textAlign: "right", flexShrink: 0 }}>
                    <span style={{ display: "block", fontSize: 16, fontWeight: 800 }}>{a.current != null ? money(a.current) : "—"}</span>
                    {change !== 0 && (
                      <span style={{ display: "block", fontSize: 11.5, fontWeight: 800, color: change < 0 ? C.green : C.red }}>
                        {change < 0 ? "▼" : "▲"} {money(Math.abs(change))}
                      </span>
                    )}
                    <Spark series={a.series} />
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <div style={{ fontSize: 11.5, color: C.textMuted, marginTop: 14, lineHeight: 1.5 }}>
        Revisamos los precios cada hora en la tienda de cada producto. La recomendación se basa en el historial que hemos visto (y el de Knasta
        cuando existe): es una guía, no una garantía.
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Buscar productos para seguir
function AddSearch({ data, actions }: { data: AlacenaData; actions: Actions }) {
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [stores, setStores] = useState<StoreProduct[]>([]);
  const [supers, setSupers] = useState<Quote[]>([]);
  const [tech, setTech] = useState<TechProduct[]>([]);
  const [searched, setSearched] = useState("");

  const run = async () => {
    const query = q.trim();
    if (query.length < 3) return;
    play("tap");
    setLoading(true);
    setSearched(query);
    // Knasta y SoloTodo son de Chile: en otros países solo se buscan los supermercados del país.
    const [a, b] = await Promise.allSettled([
      activeCountry().code === "CL" ? buscarProductos(query) : Promise.resolve({ products: [] as StoreProduct[], tech: [] as TechProduct[] }),
      buscarPrecios(query),
    ]);
    setStores(a.status === "fulfilled" ? a.value.products.slice(0, 12) : []);
    setTech(a.status === "fulfilled" ? (a.value.tech ?? []).slice(0, 8) : []);
    setSupers(b.status === "fulfilled" ? b.value.quotes.slice(0, 8) : []);
    setLoading(false);
  };

  return (
    <div className="ala-card" style={{ padding: 14, borderRadius: 18, background: C.card, border: `1px solid ${C.border}` }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>¿Qué producto te interesa?</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input className="ala-input" placeholder="ej: freidora de aire, notebook, papel higiénico" aria-label="Producto a seguir" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <button className="ala-press" type="submit" style={{ border: "none", background: C.blue, color: "#fff", borderRadius: 12, padding: "0 14px", fontWeight: 800, cursor: "pointer" }}>
          Buscar
        </button>
      </form>
      {loading && <div style={{ fontSize: 13, color: C.textMuted, marginTop: 10 }}>Buscando en tiendas y supermercados…</div>}
      {!loading && searched && stores.length === 0 && supers.length === 0 && tech.length === 0 && (
        <div style={{ fontSize: 13, color: C.textMuted, marginTop: 10 }}>No encontramos “{searched}”. Prueba con otras palabras.</div>
      )}
      {!loading && tech.length > 0 && (
        <ResultList title="Tecnología y electro (SoloTodo: precio más bajo entre muchas tiendas, con historial)">
          {tech.map((p) => (
            <ResultRow
              key={p.id}
              image={p.image}
              name={p.name}
              store="SoloTodo"
              price={p.price}
              url={p.page}
              action={<FollowButton data={data} actions={actions} input={trackFromTech(p, searched)} compact />}
            />
          ))}
        </ResultList>
      )}
      {!loading && stores.length > 0 && (
        <ResultList title="Tiendas (Falabella, Paris, Ripley, Mercado Libre…)">
          {stores.map((p) => (
            <ResultRow
              key={p.kid}
              image={p.image}
              name={p.title}
              store={p.store}
              price={p.price}
              note={p.prevPrice && p.prevPrice !== p.price ? `${p.prevPrice > p.price ? "Bajó" : "Subió"} desde ${money(p.prevPrice)}` : undefined}
              url={p.url}
              action={<FollowButton data={data} actions={actions} input={trackFromStoreProduct(p, searched)} compact />}
            />
          ))}
        </ResultList>
      )}
      {!loading && supers.length > 0 && (
        <ResultList title="Supermercados">
          {supers.map((p, i) => (
            <ResultRow
              key={`${p.store}-${p.productName}-${i}`}
              name={p.productName}
              store={p.store}
              price={p.price}
              note={unitPrice(p.price, p.productName)?.label}
              url={p.url}
              action={<FollowButton data={data} actions={actions} input={trackFromQuote(p, searched)} compact />}
            />
          ))}
        </ResultList>
      )}
    </div>
  );
}

function ResultList({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase", color: C.textMuted, marginBottom: 4 }}>{title}</div>
      {children}
    </div>
  );
}

function ResultRow({ image, name, store, price, note, url, action }: { image?: string; name: string; store: string; price: number; note?: string; url?: string; action: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: `1px solid ${C.border}` }}>
      {image && <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: 40, height: 40, objectFit: "contain", borderRadius: 8, background: "#fff", flexShrink: 0 }} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", lineHeight: 1.3 }}>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
              {name}
            </a>
          ) : (
            name
          )}
        </div>
        <div style={{ fontSize: 11.5, color: C.textMuted }}>
          {store}
          {note ? ` · ${note}` : ""}
        </div>
      </div>
      <div style={{ fontSize: 14, fontWeight: 800, flexShrink: 0 }}>{money(price)}</div>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------- Detalle de un producto
function Detail({ t, data, actions, onBack }: { t: TrackedProduct; data: AlacenaData; actions: Actions; onBack: () => void }) {
  const a = useMemo(() => analyze(t, data.pricePoints), [t, data.pricePoints]);
  const [target, setTarget] = useState(t.targetPrice ? String(t.targetPrice) : "");
  const [alts, setAlts] = useState<Array<{ key: string; name: string; store: string; price: number; note?: string; url?: string; image?: string; input: TrackInput }>>([]);
  const [altsLoading, setAltsLoading] = useState(true);
  const s = VERDICT_STYLE[a.verdict];

  // Otras marcas / tiendas para el mismo tipo de producto.
  useEffect(() => {
    let alive = true;
    setAltsLoading(true);
    const same = (name: string) => normalize(name) === normalize(t.name);
    const go = async () => {
      if (t.source === "solotodo") {
        const r = await buscarProductos(t.query).catch(() => ({ tech: [] as TechProduct[] }));
        return (r.tech ?? [])
          .filter((p) => p.id !== t.solotodoId && !same(p.name))
          .sort((x, y) => x.price - y.price)
          .slice(0, 10)
          .map((p) => ({ key: `st${p.id}`, name: p.name, store: "SoloTodo", price: p.price, url: p.page, image: p.image, note: undefined as string | undefined, input: trackFromTech(p, t.query) }));
      }
      if (t.source === "knasta") {
        const r = await buscarProductos(t.query).catch(() => ({ products: [] as StoreProduct[] }));
        return r.products
          .filter((p) => p.kid !== t.knastaKid && !same(p.title))
          .sort((x, y) => x.price - y.price)
          .slice(0, 10)
          .map((p) => ({ key: p.kid, name: p.title, store: p.store, price: p.price, url: p.url, image: p.image, note: p.isBest ? "precio más bajo registrado" : undefined, input: trackFromStoreProduct(p, t.query) }));
      }
      const r = await buscarPrecios(t.query).catch(() => ({ quotes: [] as Quote[] }));
      return r.quotes
        .filter((p) => !(p.store === t.store && same(p.productName)))
        .slice(0, 10)
        .map((p, i) => ({ key: `${p.store}-${i}`, name: p.productName, store: p.store, price: p.price, url: p.url, note: unitPrice(p.price, p.productName)?.label, input: trackFromQuote(p, t.query) }));
    };
    void go().then((x) => {
      if (alive) {
        setAlts(x);
        setAltsLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [t.id, t.query, t.source, t.knastaKid, t.solotodoId, t.name, t.store]);

  const cheaperAlt = a.current != null ? alts.filter((x) => x.price < a.current! * 0.95) : [];
  const box = { padding: 14, borderRadius: 18, background: C.card, border: `1px solid ${C.border}`, marginBottom: 12 } as const;

  return (
    <div>
      <button onClick={onBack} style={{ border: "none", background: "none", color: C.blue, fontWeight: 700, fontSize: 14, padding: 0, marginBottom: 10, cursor: "pointer" }}>
        ← Todos los productos
      </button>
      <div className="ala-card" style={box}>
        <div style={{ display: "flex", gap: 12 }}>
          {t.image && <img src={t.image} alt="" referrerPolicy="no-referrer" style={{ width: 72, height: 72, objectFit: "contain", borderRadius: 12, background: "#fff", flexShrink: 0 }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15.5, fontWeight: 800, lineHeight: 1.3 }}>{t.name}</div>
            <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 2 }}>
              {t.store}
              {t.addedBy ? ` · lo sigue ${t.addedBy}` : ""}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 24, fontWeight: 800 }}>{a.current != null ? money(a.current) : "—"}</span>
              {a.onSale && (
                <span style={{ fontSize: 13, color: C.textMuted }}>
                  <s>{money(a.onSale.list)}</s> <b style={{ color: C.red }}>-{a.onSale.pct}%</b>
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ marginTop: 12, padding: "10px 12px", borderRadius: 12, background: s.bg, color: C.text }}>
          <div style={{ fontWeight: 800, color: s.color }}>
            {s.icon} {a.title}
          </div>
          {a.detail && <div style={{ fontSize: 13.5, marginTop: 3, lineHeight: 1.45 }}>{a.detail}</div>}
        </div>
        {a.couldDrop && <div style={{ fontSize: 13.5, marginTop: 10, lineHeight: 1.5, color: C.text }}>🔮 {a.couldDrop}</div>}
        {t.url && (
          <a href={t.url} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 10, color: C.green, fontWeight: 800, textDecoration: "none" }}>
            Ver en {t.store} 🔗
          </a>
        )}
      </div>

      <div className="ala-card" style={box}>
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: C.textMuted, marginBottom: 8 }}>Historial de precio</div>
        <Chart series={a.series} target={t.targetPrice} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 10, textAlign: "center" }}>
          {[
            ["Más bajo", a.min ? money(a.min.price) : "—", a.min ? dateLabel(a.min.t) : ""],
            ["Promedio", a.avg ? money(a.avg) : "—", `${a.series.length} registros`],
            ["Más alto", a.max ? money(a.max.price) : "—", a.max ? dateLabel(a.max.t) : ""],
          ].map(([l, v, sub]) => (
            <div key={l} style={{ background: C.inputBg, borderRadius: 12, padding: "8px 4px" }}>
              <div style={{ fontSize: 11, color: C.textMuted, fontWeight: 700 }}>{l}</div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{v}</div>
              <div style={{ fontSize: 10.5, color: C.textMuted }}>{sub}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 12.5, color: C.textMuted, marginTop: 10, lineHeight: 1.5 }}>
          {a.lastChange
            ? `Último cambio: ${a.lastChange.to < a.lastChange.from ? "bajó" : "subió"} de ${money(a.lastChange.from)} a ${money(a.lastChange.to)} (${dateLabel(a.lastChange.at)}). `
            : "Sin cambios de precio todavía. "}
          {a.drops + a.rises > 0 ? `Bajó ${a.drops} y subió ${a.rises} ${a.rises === 1 ? "vez" : "veces"}. ` : ""}
          {t.lastCheckedAt ? `Revisado ${dateLabel(t.lastCheckedAt)} a las ${new Date(t.lastCheckedAt).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}.` : ""}
          {a.series.some((p) => p.fromHint) ? " Los puntos grises son el historial previo de Knasta." : ""}
        </div>
      </div>

      <div className="ala-card" style={box}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>🎯 Avísame si baja de…</div>
        <div style={{ fontSize: 12.5, color: C.textMuted, margin: "3px 0 8px" }}>Te llega un aviso al celular cuando baje. Con precio objetivo, te avisamos especialmente al alcanzarlo.</div>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="ala-input"
            type="number"
            inputMode="numeric"
            placeholder={a.min ? `ej: ${Math.round(a.min.price)}` : "Precio $"}
            aria-label="Precio objetivo"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            style={{ flex: 1 }}
          />
          <button
            className="ala-press"
            onClick={() => {
              play("add");
              const n = Math.round(Number(target));
              void actions.setTrackTarget(t.id, n > 0 ? n : null);
            }}
            style={{ border: "none", background: C.green, color: "#fff", borderRadius: 12, padding: "0 16px", fontWeight: 800, cursor: "pointer" }}
          >
            Guardar
          </button>
        </div>
      </div>

      <div className="ala-card" style={box}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>🔁 Compara con otras marcas y tiendas</div>
        <div style={{ fontSize: 12.5, color: C.textMuted, margin: "3px 0 4px" }}>
          Para “{t.query}”{t.source === "super" ? ", ordenado por precio por kilo/litro/unidad" : ", del más barato al más caro"}.
        </div>
        {cheaperAlt.length > 0 && (
          <div style={{ fontSize: 13, background: C.goldSoft, borderRadius: 10, padding: "8px 10px", margin: "6px 0" }}>
            💡 Hay {cheaperAlt.length} {cheaperAlt.length === 1 ? "opción más barata" : "opciones más baratas"} que la que sigues.
          </div>
        )}
        {altsLoading && <div style={{ fontSize: 13, color: C.textMuted, marginTop: 8 }}>Buscando alternativas…</div>}
        {!altsLoading && alts.length === 0 && <div style={{ fontSize: 13, color: C.textMuted, marginTop: 8 }}>No encontramos alternativas ahora.</div>}
        {alts.map((x) => (
          <ResultRow
            key={x.key}
            image={x.image}
            name={x.name}
            store={x.store}
            price={x.price}
            note={[x.note, a.current != null && x.price < a.current ? `${money(a.current - x.price)} menos` : null].filter(Boolean).join(" · ") || undefined}
            url={x.url}
            action={<FollowButton data={data} actions={actions} input={x.input} compact />}
          />
        ))}
      </div>

      <button
        className="ala-press"
        onClick={() => {
          if (!confirm(`¿Dejar de seguir “${t.name}”? Se borrará su historial.`)) return;
          play("tap");
          void actions.untrackProduct(t.id);
          onBack();
        }}
        style={{ width: "100%", border: `1px solid ${C.border}`, background: C.card, color: C.red, borderRadius: 12, padding: "11px 0", fontWeight: 700, cursor: "pointer" }}
      >
        Dejar de seguir
      </button>
    </div>
  );
}
