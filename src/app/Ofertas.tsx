// Sección "Ofertas": publicaciones de Descuentos Rata y ofertas destacadas de Knasta,
// con el estilo de un canal de mensajes (foto, texto, link directo y hora).
import { useEffect, useMemo, useState } from "react";
import { C, type AlacenaData } from "../lib/alacena";
import type { Actions } from "../lib/useAlacena";
import type { StoreProduct } from "../lib/api";
import { FollowButton, trackFromStoreProduct } from "./Seguimiento";
import { authHeaders } from "../lib/api";
import { relevance } from "../../shared/text";
import { play } from "../lib/sound";

export type Offer = {
  id: string;
  source: "Descuentos Rata" | "Knasta";
  title: string;
  text?: string;
  store?: string;
  price?: number;
  oldPrice?: number;
  pct?: number;
  image?: string;
  url: string;
  sourceUrl?: string;
  postedAt: number;
  knasta?: StoreProduct;
};
type OffersResponse = { offers: Offer[]; updatedAt?: number; failed?: string[]; error?: string };

const REFRESH_MS = 5 * 60 * 1000;
const PAGE = 20;
const SEEN_KEY = "alacena-ofertas-vistas";

const money = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

async function fetchOffers(): Promise<OffersResponse> {
  const res = await fetch("/api/ofertas", { headers: await authHeaders() });
  const j = (await res.json().catch(() => null)) as OffersResponse | null;
  if (!j) throw new Error(`Error ${res.status}`);
  return j;
}

function readSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}
function writeSeen(t: number) {
  try {
    localStorage.setItem(SEEN_KEY, String(t));
  } catch {
    /* sin almacenamiento */
  }
}

/** Cantidad de ofertas nuevas desde la última visita (para la insignia del menú). */
export function useNewOffersCount(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    const check = () =>
      fetchOffers()
        .then((r) => {
          if (!alive) return;
          const seen = readSeen();
          setN(seen ? r.offers.filter((o) => o.source === "Descuentos Rata" && o.postedAt > seen).length : 0);
        })
        .catch(() => undefined);
    void check();
    const t = setInterval(() => document.visibilityState === "visible" && void check(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return n;
}

function timeLabel(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const hm = d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return hm;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `ayer ${hm}`;
  return d.toLocaleDateString("es-CL", { day: "numeric", month: "short" });
}

/** Texto con enlaces clicables (las publicaciones traen sus links en el texto). */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" style={{ color: C.green, fontWeight: 700, textDecoration: "none" }}>
            Link directo
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function OfferCard({ o, isNew, wished, data, actions }: { o: Offer; isNew: boolean; wished: string | null; data: AlacenaData; actions: Actions }) {
  const [imgOk, setImgOk] = useState(true);
  return (
    <article className="ala-offer">
      {o.image && imgOk && (
        <a href={o.url} target="_blank" rel="noopener noreferrer" className="ala-offer-img" aria-label={`Ver ${o.title}`}>
          <img src={o.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
          {o.pct ? <span className="ala-offer-pct">-{o.pct}%</span> : null}
        </a>
      )}
      <div style={{ padding: "12px 14px 10px" }}>
        {(isNew || wished) && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
            {isNew && <span className="ala-offer-chip" style={{ color: C.red, background: C.redSoft }}>NUEVA</span>}
            {wished && <span className="ala-offer-chip" style={{ color: C.gold, background: C.goldSoft }}>⭐ Coincide con “{wished}”</span>}
          </div>
        )}
        {o.text ? (
          <div style={{ fontSize: 16, lineHeight: 1.45, color: C.text, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            <Linkified text={o.text} />
          </div>
        ) : (
          <>
            <div style={{ fontSize: 16, lineHeight: 1.4, color: C.text, fontWeight: 600 }}>{o.title}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              {o.price != null && <span style={{ fontSize: 20, fontWeight: 800, color: C.green }}>{money(o.price)}</span>}
              {o.oldPrice != null && <span style={{ fontSize: 13, color: C.textMuted, textDecoration: "line-through" }}>{money(o.oldPrice)}</span>}
              {o.store && <span style={{ fontSize: 13, color: C.textMuted }}>en {o.store}</span>}
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 10 }}>
              <a href={o.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 15, color: C.green, fontWeight: 700, textDecoration: "none" }}>
                Link directo 🔗
              </a>
              {o.knasta && <FollowButton data={data} actions={actions} input={trackFromStoreProduct(o.knasta, o.title)} />}
            </div>
          </>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 8, fontSize: 12, color: C.textMuted }}>
          <span>
            {o.sourceUrl ? (
              <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
                {o.source}
              </a>
            ) : (
              <a href="https://knasta.cl/" target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
                vía {o.source}
              </a>
            )}
          </span>
          <span>{o.source === "Knasta" ? "hoy" : timeLabel(o.postedAt)}</span>
        </div>
      </div>
    </article>
  );
}

export function Ofertas({ data, actions }: { data: AlacenaData; actions: Actions }) {
  const [res, setRes] = useState<OffersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [source, setSource] = useState<"Todas" | Offer["source"]>("Todas");
  const [store, setStore] = useState("Todas");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [seenBefore] = useState(readSeen);

  const load = (background: boolean) => {
    if (!background) setLoading(true);
    return fetchOffers()
      .then((r) => {
        setRes(r);
        setFailed(false);
        const newest = Math.max(0, ...r.offers.filter((o) => o.source === "Descuentos Rata").map((o) => o.postedAt));
        if (newest) writeSeen(newest);
      })
      .catch(() => !background && setFailed(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    void load(false);
    const tick = () => document.visibilityState === "visible" && navigator.onLine && void load(true);
    const t = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const offers = res?.offers ?? [];
  // Productos que la familia quiere comprar: se destacan las ofertas que calzan.
  const wants = useMemo(
    () => [...data.wishlist.filter((w) => !w.done).map((w) => w.name), ...data.shopping.map((s) => s.name)].filter((n) => n.trim().length >= 3),
    [data.wishlist, data.shopping],
  );
  const wishedOf = (o: Offer) => wants.find((w) => relevance(w, o.title) >= 0.75) ?? null;

  const stores = useMemo(() => {
    const count = new Map<string, number>();
    for (const o of offers) if (o.store) count.set(o.store, (count.get(o.store) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([s]) => s);
  }, [offers]);

  const q = search.trim();
  const filtered = offers.filter(
    (o) =>
      (source === "Todas" || o.source === source) &&
      (store === "Todas" || o.store === store) &&
      (!q || relevance(q, `${o.title} ${o.store ?? ""}`) >= 0.5),
  );
  const matches = filtered.filter((o) => wishedOf(o));

  const chip = (active: boolean) => ({
    flexShrink: 0,
    padding: "6px 12px",
    borderRadius: 999,
    border: `1px solid ${active ? C.blue : C.border}`,
    background: active ? C.blue : C.card,
    color: active ? "#fff" : C.text,
    fontSize: 12.5,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap" as const,
  });

  return (
    <div>
      <input
        className="ala-input"
        placeholder="Buscar oferta, ej: freidora, zapatillas, tv"
        aria-label="Buscar oferta"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setShown(PAGE);
        }}
        style={{ width: "100%", marginBottom: 8 }}
      />
      <div className="ala-scroll-x" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
        {(["Todas", "Descuentos Rata", "Knasta"] as const).map((s) => (
          <button
            key={s}
            className="ala-press"
            style={chip(source === s)}
            onClick={() => {
              play("tap");
              setSource(s);
              setShown(PAGE);
            }}
          >
            {s === "Descuentos Rata" ? "🐭 Descuentos Rata" : s === "Knasta" ? "📉 Knasta" : "Todas"}
          </button>
        ))}
      </div>
      {stores.length > 1 && (
        <div className="ala-scroll-x" style={{ display: "flex", gap: 6, overflowX: "auto", padding: "4px 0 6px" }}>
          {["Todas", ...stores].map((s) => (
            <button
              key={s}
              className="ala-press"
              style={{ ...chip(store === s), fontSize: 12, padding: "5px 10px", fontWeight: 600 }}
              onClick={() => {
                play("tap");
                setStore(s);
                setShown(PAGE);
              }}
            >
              {s === "Todas" ? "Todas las tiendas" : s}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: C.textMuted, margin: "4px 0 10px" }}>
        <span className="ala-live" />
        {loading ? "Cargando ofertas…" : `${filtered.length} ofertas · se actualizan solas cada 5 minutos`}
      </div>

      {!loading && matches.length > 0 && !q && (
        <div className="ala-card" style={{ padding: "10px 12px", borderRadius: 14, background: C.goldSoft, color: C.text, fontSize: 13, marginBottom: 10 }}>
          ⭐ Hay <b>{matches.length}</b> {matches.length === 1 ? "oferta" : "ofertas"} de cosas que tienen en su lista de deseos o de compras.
        </div>
      )}

      {failed && !res && (
        <div style={{ fontSize: 13.5, color: C.textMuted, padding: 12 }}>No pudimos cargar las ofertas. Revisa la conexión e intenta de nuevo.</div>
      )}
      {!loading && res && filtered.length === 0 && <div style={{ fontSize: 13.5, color: C.textMuted, padding: 12 }}>No hay ofertas con ese filtro.</div>}

      <div className="ala-offer-list">
        {filtered.slice(0, shown).map((o) => (
          <OfferCard key={o.id} o={o} isNew={o.source === "Descuentos Rata" && seenBefore > 0 && o.postedAt > seenBefore} wished={wishedOf(o)} data={data} actions={actions} />
        ))}
      </div>
      {filtered.length > shown && (
        <button
          className="ala-press"
          onClick={() => setShown((n) => n + PAGE)}
          style={{ width: "100%", marginTop: 4, border: `1px solid ${C.border}`, background: C.card, borderRadius: 12, padding: "11px 0", fontSize: 13.5, fontWeight: 700, color: C.text, cursor: "pointer" }}
        >
          Ver más ofertas
        </button>
      )}
      {res?.failed && res.failed.length > 0 && (
        <div style={{ fontSize: 12, color: C.textMuted, marginTop: 10 }}>Sin respuesta ahora de: {res.failed.join(", ")}.</div>
      )}
      <div style={{ fontSize: 11.5, color: C.textMuted, marginTop: 12, lineHeight: 1.5 }}>
        Ofertas publicadas por{" "}
        <a href="https://t.me/DescuentosRata" target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
          Descuentos Rata
        </a>{" "}
        y{" "}
        <a href="https://knasta.cl/" target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
          Knasta
        </a>
        . Los precios y condiciones (tarjetas, stock) los define cada tienda; revisa en el link antes de comprar.
      </div>
    </div>
  );
}
