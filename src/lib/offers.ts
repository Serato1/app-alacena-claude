// Ofertas: tipos, carga desde el servidor y filtros "para ti" (compartido por la app y el asistente).
import { useEffect, useState } from "react";
import type { AlacenaData } from "./alacena";
import type { StoreProduct } from "./api";
import { authHeaders } from "./api";
import { classify, solotodoCategories } from "../../shared/interests";
import { activeCountry } from "./country";
import { relevance } from "../../shared/text";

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
export type OffersResponse = { offers: Offer[]; updatedAt?: number; failed?: string[]; error?: string };

export const REFRESH_MS = 5 * 60 * 1000;
const SEEN_KEY = "alacena-ofertas-vistas";


export type Prefs = AlacenaData["interests"];

export async function fetchOffers(prefs: Prefs): Promise<OffersResponse> {
  const country = activeCountry().code;
  const st = country === "CL" ? solotodoCategories(prefs?.interests ?? []) : [];
  const qs = [st.length ? `st=${st.join(",")}` : "", `country=${country}`].filter(Boolean).join("&");
  const res = await fetch(`/api/ofertas?${qs}`, { headers: await authHeaders() });
  const j = (await res.json().catch(() => null)) as OffersResponse | null;
  if (!j) throw new Error(`Error ${res.status}`);
  return j;
}

export function readSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}
export function writeSeen(t: number) {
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

