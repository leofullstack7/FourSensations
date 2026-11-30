import type { StoreProduct } from "@/lib/types/product";
import { listStorefrontVariantsInGroup } from "@/lib/store/variant-groups";
import { normalizeColorHex } from "@/lib/product-color";
import { matrixNeedsSelection } from "@/lib/store/variant-matrix";

/** El producto tiene varias variantes/colores/tamaños y el cliente debe elegir una. */
export function productNeedsVariantSelection(
  product: StoreProduct,
  catalog: StoreProduct[] = [],
): boolean {
  if (product.variantColors && product.variantColors.length >= 2) return true;
  if (product.variantSizes && product.variantSizes.length >= 2) return true;
  if ((product.variantCount ?? 0) >= 2) return true;
  const code = product.variantGroupCode?.trim();
  if (!code) return false;
  const siblings = listStorefrontVariantsInGroup(catalog, code);
  if (siblings.length < 2) return false;
  if (matrixNeedsSelection(siblings)) return true;
  const colored = siblings.filter((s) => normalizeColorHex(s.colorHex));
  return colored.length >= 2 || siblings.length >= 2;
}

export function formatProductVariantLabel(
  product: Pick<StoreProduct, "colorName" | "colorHex" | "sizeCode">,
): string | null {
  const size = product.sizeCode?.trim().toUpperCase();
  const name = product.colorName?.trim();
  const hex = normalizeColorHex(product.colorHex);
  const color = name || hex;
  if (color && size) return `${color} · ${size}`;
  if (size) return size;
  if (color) return color;
  return null;
}

export function formatOrderLineName(
  product: Pick<StoreProduct, "name" | "colorName" | "colorHex" | "sizeCode">,
): string {
  const variant = formatProductVariantLabel(product);
  if (!variant) return product.name;
  if (product.name.toLowerCase().includes(variant.toLowerCase())) return product.name;
  return `${product.name} · ${variant}`;
}
