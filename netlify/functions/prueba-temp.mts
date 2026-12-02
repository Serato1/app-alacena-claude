// TEMPORAL: inspección de campos de oferta en tiendas (sin datos de usuarios). Se borrará tras la prueba.
import type { Config } from "@netlify/functions";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
export default async (req: Request) => {
  if (new URL(req.url).searchParams.get("k") !== "prueba-ofertas-91c2") return new Response(null, { status: 404 });
  const params = new URLSearchParams({ key: "key_JopvNXKS61kwGkBe", i: crypto.randomUUID(), s: "1", c: "ciojs-2.1436.4", page: "1", num_results_per_page: "8", _dt: String(Date.now()) });
  const r = await fetch(`https://pwcdauseo-zone.cnstrc.com/search/${encodeURIComponent("papel higienico")}?${params}`, { headers: { "user-agent": UA } });
  const j = (await r.json()) as { response?: { results?: Array<{ value?: string; data?: Record<string, unknown> }> } };
  const jumbo = (j.response?.results ?? []).slice(0, 6).map((x) => {
    const d = x.data ?? {};
    const pick: Record<string, unknown> = {};
    for (const k of Object.keys(d)) if (/price|promo|offer|discount|sku|unit|multiplier|deal|tag|label/i.test(k)) pick[k] = typeof d[k] === "string" ? String(d[k]).slice(0, 300) : d[k];
    return { name: x.value, keys: Object.keys(d).slice(0, 60), pick };
  });
  // aCuenta: intento con campos de oferta de Instaleap (si el esquema los rechaza, se ve el error).
  const ia = await fetch("https://nextgentheadless.instaleap.io/api/v3", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operationName: "SearchProducts",
      variables: { searchProductsInput: { clientId: "SUPER_BODEGA", storeReference: "580", currentPage: 1, pageSize: 4, search: [{ query: "papel higienico" }] } },
      query: "query SearchProducts($searchProductsInput: SearchProductsInput!) { searchProducts(searchProductsInput: $searchProductsInput) { products { name price previousPrice promotion { type description conditions { quantity price } } } } }",
    }),
  });
  return Response.json({ jumbo, acuenta: (await ia.text()).slice(0, 1500) });
};
export const config: Config = { path: "/api/prueba-temp" };
