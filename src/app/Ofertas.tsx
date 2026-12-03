// Sección "Ofertas": publicaciones de Descuentos Rata y ofertas destacadas de Knasta,
// con el estilo de un canal de mensajes (foto, texto, link directo y hora).
import { useEffect, useMemo, useState } from "react";
import { C, money, type AlacenaData } from "../lib/alacena";
import type { Actions } from "../lib/useAlacena";
import type { StoreProduct } from "../lib/api";
import { FollowButton, trackFromStoreProduct, trackFromTech } from "./Seguimiento";
import { INTERESTS, classify, solotodoCategories } from "../../shared/interests";
import { activeCountry } from "../lib/country";
import { authHeaders } from "../lib/api";
import { relevance } from "../../shared/text";
import { play } from "../lib/sound";

export type Offer = {
  id: string;
  source: "Descuentos Rata" | "Knasta" | "SoloTodo" | "Supermercado";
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
  solotodo?: { id: number; avg30: number; min30: number; atMin: boolean; page: string };
  interests?: string[];
};
type OffersResponse = { offers: Offer[]; updatedAt?: number; failed?: string[]; error?: string };

const REFRESH_MS = 5 * 60 * 1000;
const PAGE = 20;
const SEEN_KEY = "alacena-ofertas-vistas";


type Prefs = AlacenaData["interests"];

export async function fetchOffers(prefs: Prefs): Promise<OffersResponse> {
  const country = activeCountry().code;
  const st = country === "CL" ? solotodoCategories(prefs?.interests ?? []) : [];
  const qs = [st.length ? `st=${st.join(",")}` : "", `country=${country}`].filter(Boolean).join("&");
  const res = await fetch(`/api/ofertas?${qs}`, { headers: await authHeaders() });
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

/** Intereses de una oferta: los que trae la fuente más los que se deducen del título. */
export function offerInterests(o: Offer): string[] {
  return [...new Set([...(o.interests ?? []), ...classify(`${o.title} ${o.store ?? ""}`)])];
}

/** ¿La oferta es "para ti"? Calza con los intereses o las palabras clave del hogar. */
export function isForYou(o: Offer, prefs: Prefs): boolean {
  if (!prefs || (!prefs.interests.length && !prefs.keywords.length)) return true;
  const text = `${o.title} ${o.store ?? ""}`;
  if (prefs.keywords.some((k) => k.trim().length >= 2 && relevance(k, text) >= 0.99)) return true;
  return offerInterests(o).some((i) => prefs.interests.includes(i));
}

/** Cantidad de ofertas nuevas "para ti" desde la última visita (para la insignia del menú). */
export function useNewOffersCount(prefs: Prefs): number {
  const [n, setN] = useState(0);
  const key = JSON.stringify(prefs);
  useEffect(() => {
    let alive = true;
    const check = () =>
      fetchOffers(null)
        .then((r) => {
          if (!alive) return;
          const seen = readSeen();
          setN(seen ? r.offers.filter((o) => o.source === "Descuentos Rata" && o.postedAt > seen && isForYou(o, prefs)).length : 0);
        })
        .catch(() => undefined);
    void check();
    const t = setInterval(() => document.visibilityState === "visible" && void check(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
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
  // Las ofertas relámpago (Descuentos Rata) suelen durar pocas horas.
  const ageH = (Date.now() - o.postedAt) / 36e5;
  const mayHaveEnded = o.source === "Descuentos Rata" && ageH > 12;
  return (
    <article className="ala-offer">
      {o.image && imgOk && (
        <a href={o.url} target="_blank" rel="noopener noreferrer" className="ala-offer-img" aria-label={`Ver ${o.title}`}>
          <img src={o.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
          {o.pct ? <span className="ala-offer-pct">-{o.pct}%</span> : null}
        </a>
      )}
      <div style={{ padding: "12px 14px 10px" }}>
        {(isNew || wished || o.solotodo || mayHaveEnded) && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
            {mayHaveEnded && (
              <span className="ala-offer-chip" style={{ color: C.gold, background: C.goldSoft }}>
                ⏳ Publicada hace {Math.round(ageH)} h · puede haber terminado
              </span>
            )}
            {isNew && <span className="ala-offer-chip" style={{ color: C.red, background: C.redSoft }}>NUEVA</span>}
            {o.solotodo?.atMin && <span className="ala-offer-chip" style={{ color: C.green, background: C.greenSoft }}>🏆 Precio más bajo del mes</span>}
            {o.solotodo && o.pct ? <span className="ala-offer-chip" style={{ color: C.blue, background: C.blueSoft }}>📉 {o.pct}% bajo su promedio de 30 días</span> : null}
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
              {o.solotodo && (
                <FollowButton
                  data={data}
                  actions={actions}
                  input={trackFromTech({ id: o.solotodo.id, name: o.title, image: o.image, page: o.solotodo.page, price: o.price ?? 0 }, o.title, o.store ? `${o.store} (vía SoloTodo)` : "SoloTodo", o.url)}
                />
              )}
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
              o.source === "Supermercado" ? (
                <span>Oferta de {o.store}</span>
              ) : (
                <a href="https://knasta.cl/" target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
                  vía {o.source}
                </a>
              )
            )}
            {o.solotodo ? ` · promedio 30 días ${money(o.solotodo.avg30)}` : ""}
          </span>
          <span>{o.source === "Descuentos Rata" ? timeLabel(o.postedAt) : o.source === "Knasta" ? "precio revisado hoy" : "precio de hoy"}</span>
        </div>
      </div>
    </article>
  );
}

export function Ofertas({ data, actions }: { data: AlacenaData; actions: Actions }) {
  const [res, setRes] = useState<OffersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const prefs = data.interests;
  const hasPrefs = !!prefs && (prefs.interests.length > 0 || prefs.keywords.length > 0);
  const [view, setView] = useState<"para-ti" | "todas">(hasPrefs ? "para-ti" : "todas");
  const [editing, setEditing] = useState(!prefs);
  const [topic, setTopic] = useState("Todos");
  const [source, setSource] = useState<"Todas" | Offer["source"]>("Todas");
  const [store, setStore] = useState("Todas");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [seenBefore] = useState(readSeen);

  const load = (background: boolean) => {
    if (!background) setLoading(true);
    return fetchOffers(prefs)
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
  }, [JSON.stringify(prefs?.interests ?? []), activeCountry().code]);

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
      (view === "todas" || isForYou(o, prefs) || !!wishedOf(o)) &&
      (topic === "Todos" || offerInterests(o).includes(topic)) &&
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

  const topics = INTERESTS.filter((i) => (view === "todas" || !hasPrefs ? true : prefs!.interests.includes(i.key)));

  return (
    <div>
      {editing ? (
        <InterestsEditor
          prefs={prefs}
          onCancel={prefs ? () => setEditing(false) : null}
          onSave={(interests, keywords) => {
            void actions.saveInterests(interests, keywords);
            setEditing(false);
            setView(interests.length || keywords.length ? "para-ti" : "todas");
            setTopic("Todos");
            setShown(PAGE);
          }}
        />
      ) : (
        <div className="ala-card" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 14, background: C.card, border: `1px solid ${C.border}`, marginBottom: 10 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
            <div style={{ fontWeight: 800 }}>Intereses de tu hogar</div>
            <div style={{ color: C.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {hasPrefs
                ? [...INTERESTS.filter((i) => prefs!.interests.includes(i.key)).map((i) => `${i.icon} ${i.label}`), ...prefs!.keywords.map((k) => `“${k}”`)].join(" · ")
                : "Sin elegir: ves todas las ofertas"}
            </div>
          </div>
          <button className="ala-press" onClick={() => setEditing(true)} style={{ border: "none", background: C.blueSoft, color: C.blue, borderRadius: 10, padding: "7px 12px", fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}>
            Cambiar
          </button>
        </div>
      )}
      {hasPrefs && (
        <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
          {(
            [
              ["para-ti", "✨ Para ti"],
              ["todas", "Todas las ofertas"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              className="ala-press"
              onClick={() => {
                play("tap");
                setView(k);
                setTopic("Todos");
                setShown(PAGE);
              }}
              style={{ ...chip(view === k), flex: 1, padding: "8px 0", fontSize: 13.5 }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      {topics.length > 1 && (
        <div className="ala-scroll-x" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6 }}>
          {["Todos", ...topics.map((t) => t.key)].map((k) => {
            const it = INTERESTS.find((i) => i.key === k);
            return (
              <button
                key={k}
                className="ala-press"
                style={{ ...chip(topic === k), fontSize: 12, padding: "5px 10px", fontWeight: 600 }}
                onClick={() => {
                  play("tap");
                  setTopic(k);
                  setShown(PAGE);
                }}
              >
                {it ? `${it.icon} ${it.label}` : "Todos los temas"}
              </button>
            );
          })}
        </div>
      )}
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
      {activeCountry().code !== "CL" && (
        <div style={{ fontSize: 12.5, color: C.text, background: C.blueSoft, borderRadius: 12, padding: "8px 10px", marginBottom: 8, lineHeight: 1.45 }}>
          {activeCountry().flag} Ofertas de supermercados de <b>{activeCountry().name}</b>
          {activeCountry().stores.length ? ` (${activeCountry().stores.map((s) => s.name).join(", ")})` : ""}, en {activeCountry().currency}. Detectamos tu país automáticamente.
        </div>
      )}
      <div className="ala-scroll-x" style={{ display: activeCountry().code === "CL" ? "flex" : "none", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
        {(["Todas", "Descuentos Rata", "Knasta", "SoloTodo"] as const).map((s) => (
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
            {s === "Descuentos Rata" ? "🐭 Descuentos Rata" : s === "Knasta" ? "📉 Knasta" : s === "SoloTodo" ? "💻 SoloTodo" : "Todas las fuentes"}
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
      {!loading && res && filtered.length === 0 && (
        <div style={{ fontSize: 13.5, color: C.textMuted, padding: 12 }}>
          {view === "para-ti" ? "Ahora no hay ofertas de tus intereses. Mira “Todas las ofertas” o agrega más intereses." : "No hay ofertas con ese filtro."}
        </div>
      )}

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
      {activeCountry().code !== "CL" ? (
        <div style={{ fontSize: 11.5, color: C.textMuted, marginTop: 12, lineHeight: 1.5 }}>
          Productos con mayor descuento publicados por cada supermercado en su web. Los precios y condiciones los define cada tienda; revisa en el
          link antes de comprar.
        </div>
      ) : (
      <div style={{ fontSize: 11.5, color: C.textMuted, marginTop: 12, lineHeight: 1.5 }}>
        Ofertas publicadas por{" "}
        <a href="https://t.me/DescuentosRata" target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
          Descuentos Rata
        </a>{" "}
        y{" "}
        <a href="https://knasta.cl/" target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
          Knasta
        </a>
        ; tecnología y electro con datos de{" "}
        <a href="https://www.solotodo.cl/" target="_blank" rel="noopener noreferrer" style={{ color: C.textMuted }}>
          SoloTodo
        </a>{" "}
        (ofertas = precio bajo su promedio de 30 días). Los precios y condiciones (tarjetas, stock) los define cada tienda; revisa en el link antes de comprar.
      </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Elegir intereses
function InterestsEditor({ prefs, onSave, onCancel }: { prefs: Prefs; onSave: (interests: string[], keywords: string[]) => void; onCancel: (() => void) | null }) {
  const [sel, setSel] = useState<string[]>(prefs?.interests ?? []);
  const [words, setWords] = useState<string[]>(prefs?.keywords ?? []);
  const [word, setWord] = useState("");
  const addWord = () => {
    const w = word.trim().slice(0, 40);
    if (w.length >= 2 && !words.some((x) => x.toLowerCase() === w.toLowerCase())) setWords([...words, w].slice(0, 40));
    setWord("");
  };
  return (
    <div className="ala-card" style={{ padding: 14, borderRadius: 18, background: C.card, border: `1px solid ${C.border}`, marginBottom: 12 }}>
      <div style={{ fontSize: 15, fontWeight: 800 }}>¿Qué le interesa a tu hogar?</div>
      <div style={{ fontSize: 12.5, color: C.textMuted, margin: "3px 0 10px" }}>
        Elige temas y verás primero esas ofertas (“Para ti”). Lo comparte todo tu hogar.{activeCountry().code === "CL" ? " Tecnología y electro incluyen ofertas de SoloTodo." : ""}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
        {INTERESTS.map((i) => {
          const on = sel.includes(i.key);
          return (
            <button
              key={i.key}
              className="ala-press"
              aria-pressed={on}
              onClick={() => {
                play("tap");
                setSel(on ? sel.filter((x) => x !== i.key) : [...sel, i.key]);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "10px 8px",
                borderRadius: 12,
                border: `1.5px solid ${on ? C.green : C.border}`,
                background: on ? C.greenSoft : C.inputBg,
                color: C.text,
                fontSize: 12.5,
                fontWeight: 700,
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              <span style={{ fontSize: 18 }}>{i.icon}</span>
              <span lang="es" style={{ flex: 1, minWidth: 0, hyphens: "auto", WebkitHyphens: "auto", overflowWrap: "break-word" }}>{i.label}</span>
              {on && <span style={{ color: C.green }}>✓</span>}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 13, fontWeight: 800, marginTop: 12 }}>Marcas o productos específicos (opcional)</div>
      <div style={{ fontSize: 12, color: C.textMuted, margin: "2px 0 6px" }}>Ej: Ninja, iPhone, Lego, Nike. Siempre te mostraremos sus ofertas.</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          addWord();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input className="ala-input" placeholder="Escribe y toca Agregar" aria-label="Marca o producto de interés" value={word} onChange={(e) => setWord(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
        <button type="submit" className="ala-press" style={{ border: "none", background: C.blueSoft, color: C.blue, borderRadius: 12, padding: "0 12px", fontWeight: 800, cursor: "pointer" }}>
          Agregar
        </button>
      </form>
      {words.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {words.map((w) => (
            <button
              key={w}
              onClick={() => setWords(words.filter((x) => x !== w))}
              aria-label={`Quitar ${w}`}
              style={{ border: `1px solid ${C.border}`, background: C.inputBg, borderRadius: 999, padding: "5px 10px", fontSize: 12.5, fontWeight: 700, color: C.text, cursor: "pointer" }}
            >
              {w} ✕
            </button>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        {onCancel && (
          <button className="ala-press" onClick={onCancel} style={{ flex: 1, border: `1px solid ${C.border}`, background: C.inputBg, borderRadius: 12, padding: "11px 0", fontWeight: 700, color: C.text, cursor: "pointer" }}>
            Cancelar
          </button>
        )}
        <button
          className="ala-press"
          onClick={() => {
            play("add");
            const pending = word.trim();
            onSave(sel, pending.length >= 2 && !words.includes(pending) ? [...words, pending] : words);
          }}
          style={{ flex: 2, border: "none", background: C.green, borderRadius: 12, padding: "11px 0", fontWeight: 800, color: "#fff", cursor: "pointer" }}
        >
          {sel.length || words.length ? "Guardar intereses" : "Ver todas las ofertas"}
        </button>
      </div>
    </div>
  );
}
