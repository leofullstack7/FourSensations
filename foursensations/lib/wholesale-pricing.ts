import { computedDiscountPercent } from "@/lib/product-discount";
import type { StoreProduct } from "@/lib/types/product";

/**
 * Precio mayorista: solo el valor guardado en admin (`wholesalePrice`).
 * Ya no se inventa con tablas ni con % del precio público.
 * Si no hay override, se usa el precio público (sin descuento mayorista).
 */
export function getWholesaleUnitPrice(
  _productName: string,
  publicPrice: number,
  override?: number | null,
): number {
  if (typeof override === "number" && Number.isFinite(override) && override > 0) {
    return Math.round(override);
  }
  return Math.max(1, Math.round(publicPrice));
}

/** True si el admin cargó un precio mayorista explícito. */
export function hasExplicitWholesalePrice(override?: number | null): boolean {
  return typeof override === "number" && Number.isFinite(override) && override > 0;
}

export function applyWholesalePricing<T extends StoreProduct>(product: T): T {
  const publicPrice =
    product.originalPrice && product.originalPrice > product.price
      ? product.originalPrice
      : product.price;
  const wholesale = getWholesaleUnitPrice(product.name, publicPrice, product.wholesalePrice);
  const sale = Math.min(wholesale, publicPrice);
  return {
    ...product,
    price: sale,
    originalPrice: publicPrice > sale ? publicPrice : null,
    discountPercent: computedDiscountPercent(sale, publicPrice > sale ? publicPrice : null),
    isWholesalePrice: hasExplicitWholesalePrice(product.wholesalePrice),
  };
}

export function withWholesalePrices(products: StoreProduct[]): StoreProduct[] {
  return products.map((p) => applyWholesalePricing(p));
}
