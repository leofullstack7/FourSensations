import type { StoreProduct } from "@/lib/types/product";
import { normalizeColorHex } from "@/lib/product-color";
import { normalizeSizeCode, type ProductSizeCode } from "@/lib/product-size";

export type VariantColorOption = {
  hex: string;
  name: string | null;
};

export type VariantMatrixAxes = {
  colors: VariantColorOption[];
  sizes: ProductSizeCode[];
  /** True cuando el grupo tiene al menos un color y un tamaño (matriz). */
  isMatrix: boolean;
  hasColors: boolean;
  hasSizes: boolean;
};

function colorKey(p: Pick<StoreProduct, "colorHex">): string | null {
  return normalizeColorHex(p.colorHex);
}

function sizeKey(p: Pick<StoreProduct, "sizeCode">): ProductSizeCode | null {
  return normalizeSizeCode(p.sizeCode);
}

/** Ejes color / tamaño del grupo de variantes. */
export function analyzeVariantMatrix(
  variants: Pick<StoreProduct, "colorHex" | "colorName" | "sizeCode">[],
): VariantMatrixAxes {
  const colorMap = new Map<string, VariantColorOption>();
  const sizeSet = new Set<ProductSizeCode>();

  for (const v of variants) {
    const hex = colorKey(v);
    if (hex && !colorMap.has(hex)) {
      colorMap.set(hex, { hex, name: v.colorName?.trim() || null });
    }
    const size = sizeKey(v);
    if (size) sizeSet.add(size);
  }

  const colors = Array.from(colorMap.values());
  const sizes = (["S", "M", "L"] as const).filter((s) => sizeSet.has(s));
  const hasColors = colors.length > 0;
  const hasSizes = sizes.length > 0;

  return {
    colors,
    sizes,
    hasColors,
    hasSizes,
    isMatrix: hasColors && hasSizes,
  };
}

/** Tamaños disponibles para un color (o todos si no hay color filtrado). */
export function sizesAvailableForColor(
  variants: Pick<StoreProduct, "colorHex" | "sizeCode">[],
  colorHex: string | null,
): ProductSizeCode[] {
  const wanted = normalizeColorHex(colorHex);
  const found = new Set<ProductSizeCode>();
  for (const v of variants) {
    const size = sizeKey(v);
    if (!size) continue;
    if (wanted) {
      const hex = colorKey(v);
      if (hex !== wanted) continue;
    }
    found.add(size);
  }
  return (["S", "M", "L"] as const).filter((s) => found.has(s));
}

/** Colores disponibles para un tamaño (o todos si no hay tamaño filtrado). */
export function colorsAvailableForSize(
  variants: Pick<StoreProduct, "colorHex" | "colorName" | "sizeCode">[],
  sizeCode: string | null,
): VariantColorOption[] {
  const wanted = normalizeSizeCode(sizeCode);
  const map = new Map<string, VariantColorOption>();
  for (const v of variants) {
    const hex = colorKey(v);
    if (!hex) continue;
    if (wanted) {
      const size = sizeKey(v);
      if (size !== wanted) continue;
    }
    if (!map.has(hex)) {
      map.set(hex, { hex, name: v.colorName?.trim() || null });
    }
  }
  return Array.from(map.values());
}

/**
 * Resuelve el SKU que coincide con color+tamaño.
 * - Si falta un eje y hay un único candidato, lo devuelve.
 * - Prefiere coincidencia exacta de ambos ejes.
 */
export function findVariantByColorAndSize(
  variants: StoreProduct[],
  colorHex: string | null,
  sizeCode: string | null,
): StoreProduct | null {
  const hex = normalizeColorHex(colorHex);
  const size = normalizeSizeCode(sizeCode);

  const exact = variants.filter((v) => {
    const vh = colorKey(v);
    const vs = sizeKey(v);
    if (hex && vh !== hex) return false;
    if (size && vs !== size) return false;
    if (hex && !vh) return false;
    if (size && !vs) return false;
    return true;
  });

  if (exact.length === 1) return exact[0]!;
  if (exact.length > 1) {
    const both = exact.find((v) => colorKey(v) && sizeKey(v));
    return both ?? exact[0]!;
  }

  if (hex && size) {
    // Fallback: color+size parciales (SKU solo-color o solo-tamaño)
    const loose = variants.find((v) => {
      const vh = colorKey(v);
      const vs = sizeKey(v);
      return vh === hex && (vs === size || vs == null);
    });
    if (loose) return loose;
  }

  return null;
}

/** ¿El cliente debe elegir color y/o tamaño antes de comprar? */
export function matrixNeedsSelection(variants: StoreProduct[]): boolean {
  if (variants.length < 2) return false;
  const axes = analyzeVariantMatrix(variants);
  return axes.hasColors || axes.hasSizes || variants.length >= 2;
}

/** Selección completa para añadir al carrito en modo matriz. */
export function matrixSelectionComplete(
  variants: StoreProduct[],
  colorHex: string | null,
  sizeCode: string | null,
): boolean {
  const axes = analyzeVariantMatrix(variants);
  if (!axes.isMatrix) {
    if (axes.hasColors && !normalizeColorHex(colorHex)) return false;
    if (axes.hasSizes && !normalizeSizeCode(sizeCode)) return false;
    if (!axes.hasColors && !axes.hasSizes) return variants.length < 2;
    return findVariantByColorAndSize(variants, colorHex, sizeCode) != null;
  }
  if (!normalizeColorHex(colorHex) || !normalizeSizeCode(sizeCode)) return false;
  return findVariantByColorAndSize(variants, colorHex, sizeCode) != null;
}
