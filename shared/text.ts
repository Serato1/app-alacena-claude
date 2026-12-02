// Comparación de nombres de productos (la usan el servidor y la app).
const STOP = new Set(["de", "la", "el", "los", "las", "en", "con", "sin", "y", "para", "x"]);
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function tokens(s: string): string[] {
  return normalize(s)
    .split(" ")
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));
}
/** Qué fracción de las palabras buscadas aparece en el nombre del producto (0 a 1). */
export function relevance(query: string, productName: string): number {
  const q = tokens(query);
  if (!q.length) return 0;
  const p = tokens(productName);
  // Coincidencia exacta, o por prefijo solo entre palabras de 4+ letras ("co" no debe calzar con "colun").
  const same = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
  const hits = q.filter((t) => p.some((w) => same(w, t))).length;
  return hits / q.length;
}

