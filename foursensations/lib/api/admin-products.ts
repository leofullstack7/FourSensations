import type { AdminProduct } from "@/lib/types/admin";
import { adminFetch } from "@/lib/api/admin-fetch";
import type { AiCompleteFieldOptions } from "@/lib/product-ai-fields";
import { BULK_DELETE_ALL_CONFIRM_PHRASE } from "@/lib/validation/admin-product";

export { BULK_DELETE_ALL_CONFIRM_PHRASE };

type ApiErrorBody = { error: string; details?: unknown; hint?: string };

async function parseError(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as ApiErrorBody;
    const base = j.error || res.statusText;
    if (j.hint) return `${base} — ${j.hint}`;
    return base;
  } catch {
    return res.statusText;
  }
}

const fetchOpts = { credentials: "include" as const, headers: { Accept: "application/json" } };

function normalizeAdminProduct(p: AdminProduct): AdminProduct {
  return {
    ...p,
    featuredInHome: p.featuredInHome === true,
    tags: Array.isArray(p.tags) ? p.tags.filter(Boolean) : [],
    images: Array.isArray(p.images) ? p.images : [],
    discountPercent: p.discountPercent ?? null,
    discountEndsAt: p.discountEndsAt ?? null,
    discountBasePrice: p.discountBasePrice ?? null,
    wholesalePrice: p.wholesalePrice ?? null,
  };
}

export async function fetchAdminProducts(): Promise<AdminProduct[]> {
  const res = await adminFetch("/api/admin/products", {
    cache: "no-store",
    ...fetchOpts,
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as { products?: unknown };
  const raw = data.products;
  if (!Array.isArray(raw)) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[fetchAdminProducts] Respuesta sin array `products`:", data);
    }
    return [];
  }
  return (raw as AdminProduct[]).map((p) => normalizeAdminProduct(p));
}

export async function fetchAdminProduct(id: string): Promise<AdminProduct> {
  const res = await adminFetch(`/api/admin/products/${id}`, { cache: "no-store", ...fetchOpts });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as { product: AdminProduct };
  return normalizeAdminProduct(data.product);
}

export async function createAdminProduct(body: Record<string, unknown>): Promise<AdminProduct> {
  const res = await adminFetch("/api/admin/products", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as { product: AdminProduct };
  return normalizeAdminProduct(data.product);
}

export async function createAdminProductVariant(
  primaryId: string,
  body: {
    kind: "color" | "size";
    colorHex?: string;
    colorName?: string;
    sizeCode?: string;
    /** Hereda el eje opuesto de esta variante (matriz color×tamaño). */
    baseVariantId?: string;
    name?: string;
    price?: number;
    stock?: number;
    wholesalePrice?: number | null;
    inheritImages?: boolean;
  },
): Promise<AdminProduct> {
  const res = await adminFetch(`/api/admin/products/${encodeURIComponent(primaryId)}/variants`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as { product: AdminProduct };
  return normalizeAdminProduct(data.product);
}

export async function updateAdminProduct(
  id: string,
  body: Record<string, unknown>
): Promise<AdminProduct> {
  const res = await adminFetch(`/api/admin/products/${id}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as { product: AdminProduct };
  return normalizeAdminProduct(data.product);
}

export async function deleteAdminProduct(id: string): Promise<void> {
  const res = await adminFetch(`/api/admin/products/${id}`, { method: "DELETE", credentials: "include" });
  if (!res.ok) throw new Error(await parseError(res));
}

export type AdminBulkDeleteProductsBody =
  | { mode: "ids"; ids: string[] }
  | { mode: "all"; confirmPhrase: typeof BULK_DELETE_ALL_CONFIRM_PHRASE };

export async function postAdminProductsBulkDelete(
  body: AdminBulkDeleteProductsBody
): Promise<{ deleted: number }> {
  const res = await adminFetch("/api/admin/products/bulk-delete", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as { deleted: number };
}

export async function postAdminProductsBulkPatch(body: {
  ids: string[];
  brand?: string;
  stock?: number;
  active?: boolean;
  stockById?: Record<string, number>;
  recordVersion?: boolean;
  versionLabel?: string;
}): Promise<{ updated: number; requested: number }> {
  const res = await adminFetch("/api/admin/products/bulk-patch", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as { updated: number; requested?: number };
  return {
    updated: data.updated,
    requested: data.requested ?? body.ids.length,
  };
}

export async function postAdminProductsNormalizeNames(body: {
  ids: string[];
  recordVersion?: boolean;
  reportUpdated?: number;
}): Promise<{ updated: number; unchanged: number; requested: number; found: number }> {
  const res = await adminFetch("/api/admin/products/normalize-names", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as {
    updated: number;
    unchanged: number;
    requested: number;
    found: number;
  };
}

export async function postAdminProductsMerge(body: {
  survivorId: string;
  absorbedIds: string[];
  name: string;
}): Promise<{ ok: boolean; mergedCount: number; imageCount: number; product: AdminProduct }> {
  const res = await adminFetch("/api/admin/products/merge", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as {
    ok: boolean;
    mergedCount: number;
    imageCount: number;
    product: AdminProduct;
  };
  return { ...data, product: normalizeAdminProduct(data.product) };
}

export async function postAdminProductsGroupVariants(body: {
  primaryId: string;
  ids: string[];
}): Promise<{
  ok: boolean;
  grouped: number;
  selected?: number;
  variantGroupCode: string;
  primaryId: string;
  primaryName: string;
}> {
  const res = await adminFetch("/api/admin/products/group-variants", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as {
    ok: boolean;
    grouped: number;
    selected?: number;
    variantGroupCode: string;
    primaryId: string;
    primaryName: string;
  };
}

/** Asigna a cada producto la etiqueta de menú (`Subcategory.menuTag`) de su subcategoría. */
export async function postSyncProductTagsFromMenu(): Promise<{ updated: number; total: number }> {
  const res = await adminFetch("/api/admin/products/sync-menu-tags", {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as { updated: number; total: number };
}

export type AdminAiCompleteResult = {
  id: string;
  name: string;
  ok: boolean;
  filled: ("description" | "tags" | "emoji" | "badge")[];
  error?: string;
  product?: AdminProduct;
};

async function fetchAdminProductsAiCompleteChunk(
  ids: string[],
  options?: AiCompleteFieldOptions,
): Promise<{
  results: AdminAiCompleteResult[];
  summary: { total: number; succeeded: number; failed: number };
}> {
  const res = await adminFetch("/api/admin/products/ai-complete", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ids, ...options }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as {
    results: AdminAiCompleteResult[];
    summary: { total: number; succeeded: number; failed: number };
  };
}

/** Un solo producto — para progreso en vivo y paralelismo. */
export async function postAdminProductsAiCompleteOne(
  id: string,
  options?: AiCompleteFieldOptions,
): Promise<AdminAiCompleteResult> {
  const data = await fetchAdminProductsAiCompleteChunk([id.trim()], options);
  return (
    data.results[0] ?? {
      id,
      name: id,
      ok: false,
      filled: [],
      error: "Sin respuesta del servidor",
    }
  );
}

export async function postAdminProductsAiComplete(ids: string[]): Promise<{
  results: AdminAiCompleteResult[];
  summary: { total: number; succeeded: number; failed: number };
}> {
  const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (unique.length === 0) throw new Error("No hay productos seleccionados");

  const CHUNK_SIZE = 40;
  const allResults: AdminAiCompleteResult[] = [];
  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    const chunk = unique.slice(i, i + CHUNK_SIZE);
    const data = await fetchAdminProductsAiCompleteChunk(chunk);
    allResults.push(...data.results);
    succeeded += data.summary.succeeded;
    failed += data.summary.failed;
  }

  return {
    results: allResults,
    summary: { total: allResults.length, succeeded, failed },
  };
}

export async function postAdminProductsAiClear(ids: string[]): Promise<{ clearedProducts: number; clearedFields: number }> {
  const res = await adminFetch("/api/admin/products/ai-clear", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as { clearedProducts: number; clearedFields: number };
}
