// Precios guardados por el barrido automático (tabla price_quotes), con tiempo real.
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabase";

import { activeCountry } from "./country";

/** Clave de la caché de precios: en Chile el nombre normalizado; en otros países con prefijo ("pe: leche"). */
export const priceKey = (q: string) => {
  const base = q.trim().replace(/\s+/g, " ").toLowerCase();
  const code = activeCountry().code;
  return code === "CL" ? base : `${code.toLowerCase()}: ${base}`;
};
export type BestPrice = { store: string; price: number; productName: string; url: string | null; at: number };

type Row = { query: string; store: string; product_name: string; price: number; url: string | null; scraped_at: string };

/** Mejor precio actual por producto (clave = nombre normalizado), actualizado en vivo. */
export function useBestPrices(names: string[]): Record<string, BestPrice> {
  const keys = useMemo(() => [...new Set(names.map(priceKey).filter((k) => k.length >= 3))].sort(), [names]);
  const keySig = keys.join("|");
  const [best, setBest] = useState<Record<string, BestPrice>>({});
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!keys.length) {
      setBest({});
      return;
    }
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase
        .from("price_quotes")
        .select("query,store,product_name,price,url,scraped_at")
        .in("query", keys)
        .neq("store", "_none");
      if (!alive || error) return;
      const next: Record<string, BestPrice> = {};
      for (const r of (data ?? []) as Row[]) {
        const cur = next[r.query];
        const price = Number(r.price);
        if (price > 0 && (!cur || price < cur.price)) {
          next[r.query] = { store: r.store, price, productName: r.product_name, url: r.url, at: new Date(r.scraped_at).getTime() };
        }
      }
      setBest(next);
    };
    void load();
    const channel = supabase
      .channel(`precios:${keySig.slice(0, 40)}:${Math.random().toString(36).slice(2, 7)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "price_quotes" }, () => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void load(), 800);
      })
      .subscribe();
    return () => {
      alive = false;
      window.clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keySig]);

  return best;
}

/** Avisa cuando cambian los precios guardados de una búsqueda (para refrescar la vista). */
export function usePriceUpdates(query: string, onChange: () => void) {
  const key = priceKey(query);
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    if (key.length < 3) return;
    let t: number | undefined;
    const channel = supabase
      .channel(`precio:${key.slice(0, 40)}:${Math.random().toString(36).slice(2, 7)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "price_quotes", filter: `query=eq.${key}` }, () => {
        window.clearTimeout(t);
        t = window.setTimeout(() => cb.current(), 800);
      })
      .subscribe();
    return () => {
      window.clearTimeout(t);
      void supabase.removeChannel(channel);
    };
  }, [key]);
}
