import type { StoreProduct } from "@/lib/types/product";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Relaciones funcionales del instructivo Emma; los perfumes no tratan necesidades capilares. */
const NEEDS = [
  { re: /resec|sequedad|\bsec[oa]\b|nutri|hidrat|aspero/, names: ["dulce renacer", "sensacion primaveral", "tentacion nutricion"], hint: "nutrición y suavidad para la resequedad" },
  { re: /frizz|encresp|esponjad|rebelde/, names: ["shine gloss", "fantasia natural", "dulce renacer", "sensacion primaveral"], hint: "control del frizz" },
  { re: /danad|maltrat|porosidad|repar|quiebre|quebrad|reconstrucc|proteina/, names: ["dulce renacer", "sensacion primaveral", "proteina", "luna llena"], hint: "cuidado de la fibra maltratada" },
  { re: /caspa|descam|acumul|detox|pesadez/, names: ["scalp therapy", "scrub glow"], hint: "limpieza del cuero cabelludo y acumulación" },
  { re: /\bgras[oa]\b|sebo|raiz grasa/, names: ["tentacion equilibrio", "scalp therapy"], hint: "lavado para el exceso de grasa" },
  { re: /caida|cayendo|crecimiento|anticaida/, names: ["secreto de primavera", "shots"], hint: "fortalecimiento y cuidado cosmético de la caída" },
  { re: /brillo|opac|luminos/, names: ["shine gloss"], hint: "brillo y acabado del cabello" },
  { re: /puntas/, names: ["luna llena", "suspiros", "shine gloss"], hint: "cuidado de las puntas" },
  { re: /calor|plancha|secador|termoprot|proteccion/, names: ["fantasia natural"], hint: "protección frente al calor" },
  { re: /perfume|fragancia|aroma|oler|bruma|hair mist/, names: ["sweet love", "scarlette", "golden glow", "bloom shine", "bloomshine"], hint: "fragancia capilar, sin sustituir un tratamiento" },
] as const;

export function chatProductEvidence(product: StoreProduct, query: string): string[] {
  const q = fold(query);
  const name = fold(product.name);
  if (/\b(piel|rostro|corporal|unas|maquillaje)\b/.test(q) && !/cabello|capilar|pelo|cuero cabelludo/.test(q)) return [];
  const fragrance = /perfume|fragancia|hair mist|sweet love|scarlette|golden glow|bloom\s?shine/.test(name + " " + fold(product.subcategory));
  const wantsFragrance = /perfume|fragancia|aroma|oler|bruma|hair mist/.test(q);
  if (fragrance && !wantsFragrance) return [];
  if (name.length >= 5 && q.includes(name)) return ["producto solicitado por nombre"];
  // Una negación solo descarta su cláusula; no convierte «no tengo caspa» en una necesidad.
  const positive = q.split(/[,.;!?]|\bpero\b/).filter((part) => !/\b(no|sin)\b/.test(part)).join(" ");
  return NEEDS.filter((need) => need.re.test(positive) && need.names.some((n) => name.includes(n))).map((need) => need.hint);
}

/** Una necesidad cubierta no justifica añadir más alternativas equivalentes. */
export function selectChatProducts<T extends { product: StoreProduct; score: number }>(ranked: T[], query: string): T[] {
  const covered = new Set<string>();
  const groups = new Set<string>();
  const selected: T[] = [];
  for (const row of ranked) {
    const evidence = chatProductEvidence(row.product, query);
    const group = row.product.variantGroupCode || fold(row.product.name);
    if (!evidence.some((reason) => !covered.has(reason)) || groups.has(group)) continue;
    selected.push(row);
    evidence.forEach((reason) => covered.add(reason));
    groups.add(group);
    if (selected.length === 2) break;
  }
  return selected;
}
