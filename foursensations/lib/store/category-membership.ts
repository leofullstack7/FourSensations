import type { StoreProduct } from "@/lib/types/product";

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .trim();
}

/** Variantes de slug/nombre para match flexible de categoría. */
export function categorySlugMatchKeys(slugOrName: string): string[] {
  const raw = slugOrName.trim();
  if (!raw) return [];
  const keys = new Set<string>();
  keys.add(raw);
  keys.add(raw.toLowerCase());
  keys.add(fold(raw));
  keys.add(raw.replace(/-/g, " ").trim());
  keys.add(fold(raw.replace(/-/g, " ")));
  return [...keys].filter(Boolean);
}

export function productBelongsToCategory(
  product: Pick<StoreProduct, "category" | "category2">,
  categorySlug: string,
): boolean {
  const wanted = new Set(categorySlugMatchKeys(categorySlug));
  const primary = categorySlugMatchKeys(product.category ?? "");
  const secondary = categorySlugMatchKeys(product.category2 ?? "");
  return primary.some((k) => wanted.has(k)) || secondary.some((k) => wanted.has(k));
}

/**
 * Subcategoría “efectiva” al listar en una categoría:
 * si el producto entra por category2, usa subcategory2.
 */
export function effectiveSubcategoryForCategory(
  product: Pick<StoreProduct, "category" | "category2" | "subcategory" | "subcategory2">,
  categorySlug: string,
): string {
  const wanted = new Set(categorySlugMatchKeys(categorySlug));
  const viaPrimary = categorySlugMatchKeys(product.category ?? "").some((k) => wanted.has(k));
  if (viaPrimary) return product.subcategory?.trim() || "";
  const viaSecondary = categorySlugMatchKeys(product.category2 ?? "").some((k) => wanted.has(k));
  if (viaSecondary) {
    return product.subcategory2?.trim() || product.subcategory?.trim() || "";
  }
  return product.subcategory?.trim() || "";
}

/** Adapta el producto al contexto de una vitrina de categoría. */
export function adaptProductForCategoryListing(
  product: StoreProduct,
  categorySlug: string,
): StoreProduct {
  const wanted = new Set(categorySlugMatchKeys(categorySlug));
  const listedViaSecond = categorySlugMatchKeys(product.category2 ?? "").some((k) => wanted.has(k));
  if (!listedViaSecond) return product;

  const sub2 = product.subcategory2?.trim();
  return {
    ...product,
    // En esta vitrina se presenta con la 2ª subcategoría (no la primaria de otra categoría).
    subcategory: sub2 || product.subcategory,
  };
}
