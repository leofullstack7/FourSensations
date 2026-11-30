/** Tamaños fijos de variante (admin + tienda). */
export const PRODUCT_SIZE_CODES = ["S", "M", "L"] as const;
export type ProductSizeCode = (typeof PRODUCT_SIZE_CODES)[number];

export const PRODUCT_SIZE_LABELS: Record<ProductSizeCode, string> = {
  S: "S",
  M: "M",
  L: "L",
};

export function normalizeSizeCode(raw: unknown): ProductSizeCode | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim().toUpperCase();
  if ((PRODUCT_SIZE_CODES as readonly string[]).includes(t)) return t as ProductSizeCode;
  return null;
}

export function isProductSizeCode(raw: unknown): raw is ProductSizeCode {
  return normalizeSizeCode(raw) != null;
}
