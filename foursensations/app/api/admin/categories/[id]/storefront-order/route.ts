import { NextRequest } from "next/server";
import { z } from "zod";
import {
  MAX_CATEGORY_STOREFRONT_ORDER,
  defaultFeaturedProductIds,
  normalizeFeaturedProductIds,
} from "@/lib/category-storefront-featured";
import { prisma } from "@/lib/prisma";
import { noStoreJson } from "@/lib/server/no-store-json";
import { revalidateCategoryStorefrontProducts } from "@/lib/server/revalidate-category-storefront";
import { requireAdminApi } from "@/lib/server/require-admin-api";
import {
  CatalogActions,
  CatalogEntities,
  snapshotCategory,
} from "@/lib/server/catalog-versioning";
import { recordCatalogVersionSafe } from "@/lib/server/record-catalog-version";
import { ensureStoreSchemaExtras } from "@/lib/server/ensure-schema";
import { categorySlugMatchKeys } from "@/lib/store/category-membership";
import { canonicalVariantGroupCode } from "@/lib/bulk-import/variant-group-code";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const putSchema = z.object({
  productIds: z.array(z.string().min(1)).max(MAX_CATEGORY_STOREFRONT_ORDER),
});

type RouteCtx = { params: { id: string } };

export type AdminCategoryStorefrontProductCard = {
  id: string;
  name: string;
  brand: string;
  subcategory: string;
  price: number;
  imageUrl: string | null;
  emoji: string | null;
  active: boolean;
  /** Entra a esta vitrina por category2 (no es su categoría primaria). */
  viaSecondCategory?: boolean;
  /** Cantidad de SKUs del grupo (≥2). */
  variantCount?: number;
};

type ProductRow = {
  id: string;
  name: string;
  brand: string;
  category: string;
  subcategory: string;
  category2: string | null;
  subcategory2: string | null;
  price: number;
  imageUrl: string | null;
  emoji: string | null;
  active: boolean;
  variantGroupCode: string | null;
  variantGroupOrder: number | null;
};

function categoryMembershipWhere(slug: string, categoryName?: string | null) {
  const keys = [
    ...new Set([
      ...categorySlugMatchKeys(slug),
      ...(categoryName ? categorySlugMatchKeys(categoryName) : []),
    ]),
  ];
  return {
    OR: keys.flatMap((key) => [
      { category: { equals: key, mode: "insensitive" as const } },
      { category2: { equals: key, mode: "insensitive" as const } },
    ]),
  };
}

function mapProduct(
  row: ProductRow,
  categorySlug: string,
  categoryName: string,
  variantCount?: number,
): AdminCategoryStorefrontProductCard {
  const keys = new Set(
    categorySlugMatchKeys(categorySlug).concat(categorySlugMatchKeys(categoryName)),
  );
  const viaPrimary = categorySlugMatchKeys(row.category).some((k) => keys.has(k));
  const viaSecond =
    !viaPrimary && categorySlugMatchKeys(row.category2 ?? "").some((k) => keys.has(k));
  const subcategory = viaSecond
    ? row.subcategory2?.trim() || categoryName
    : row.subcategory;

  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    subcategory,
    price: row.price,
    imageUrl: row.imageUrl,
    emoji: row.emoji,
    active: row.active,
    ...(viaSecond ? { viaSecondCategory: true } : {}),
    ...(variantCount && variantCount >= 2 ? { variantCount } : {}),
  };
}

/** Una card por grupo: la de menor variantGroupOrder; sin grupo se mantiene. */
function collapseToPrimaryCards(
  rows: ProductRow[],
  categorySlug: string,
  categoryName: string,
): {
  cards: AdminCategoryStorefrontProductCard[];
  /** Cualquier id del grupo → id del principal (para remapeo de featuredIds). */
  idToPrimary: Map<string, string>;
} {
  const counts = new Map<string, number>();
  const primaries = new Map<string, ProductRow>();
  const solos: ProductRow[] = [];
  const idToPrimary = new Map<string, string>();

  for (const row of rows) {
    const code = canonicalVariantGroupCode(row.variantGroupCode);
    if (!code) {
      solos.push(row);
      idToPrimary.set(row.id, row.id);
      continue;
    }
    counts.set(code, (counts.get(code) ?? 0) + 1);
    const existing = primaries.get(code);
    if (!existing) {
      primaries.set(code, row);
      continue;
    }
    const orderA = row.variantGroupOrder ?? 9999;
    const orderB = existing.variantGroupOrder ?? 9999;
    if (orderA < orderB) primaries.set(code, row);
  }

  for (const row of rows) {
    const code = canonicalVariantGroupCode(row.variantGroupCode);
    if (!code) continue;
    const primary = primaries.get(code);
    if (primary) idToPrimary.set(row.id, primary.id);
  }

  const cards: AdminCategoryStorefrontProductCard[] = [
    ...Array.from(primaries.entries()).map(([code, row]) =>
      mapProduct(row, categorySlug, categoryName, counts.get(code)),
    ),
    ...solos.map((row) => mapProduct(row, categorySlug, categoryName)),
  ];

  return { cards, idToPrimary };
}

function remapFeaturedToPrimaries(
  featuredIds: string[],
  idToPrimary: Map<string, string>,
  validPrimaryIds: Set<string>,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of featuredIds) {
    const primary = idToPrimary.get(raw) ?? raw;
    if (!validPrimaryIds.has(primary) || seen.has(primary)) continue;
    seen.add(primary);
    out.push(primary);
  }
  return out;
}

export async function GET(_req: NextRequest, { params }: RouteCtx) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  try {
    await ensureStoreSchemaExtras();
    const category = await prisma.category.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        slug: true,
        name: true,
        icon: true,
        storefrontFeaturedProductIds: true,
      },
    });
    if (!category) return noStoreJson({ error: "Categoría no encontrada" }, { status: 404 });

    const products = await prisma.product.findMany({
      where: categoryMembershipWhere(category.slug, category.name),
      orderBy: [{ featuredInHome: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        brand: true,
        category: true,
        subcategory: true,
        category2: true,
        subcategory2: true,
        price: true,
        imageUrl: true,
        emoji: true,
        active: true,
        variantGroupCode: true,
        variantGroupOrder: true,
      },
    });

    const activeRows = products.filter((p) => p.active) as ProductRow[];
    const { cards, idToPrimary } = collapseToPrimaryCards(
      activeRows,
      category.slug,
      category.name,
    );

    cards.sort((a, b) => {
      const av = a.viaSecondCategory ? 0 : 1;
      const bv = b.viaSecondCategory ? 0 : 1;
      if (av !== bv) return av - bv;
      return a.name.localeCompare(b.name, "es");
    });

    const validIds = new Set(cards.map((p) => p.id));
    const remappedSaved = remapFeaturedToPrimaries(
      category.storefrontFeaturedProductIds,
      idToPrimary,
      validIds,
    );
    const savedIds = normalizeFeaturedProductIds(remappedSaved, validIds);
    const defaultIds = defaultFeaturedProductIds(cards);
    const featuredIds = savedIds.length > 0 ? savedIds : defaultIds;

    return noStoreJson({
      category: {
        id: category.id,
        slug: category.slug,
        name: category.name,
        icon: category.icon,
      },
      featuredIds,
      slotCount: Math.max(featuredIds.length, cards.length),
      products: cards,
    });
  } catch (e) {
    console.error("[GET storefront-order]", e);
    return noStoreJson({ error: "Error al cargar vitrina" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: RouteCtx) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  try {
    await ensureStoreSchemaExtras();
    const category = await prisma.category.findUnique({
      where: { id: params.id },
    });
    if (!category) return noStoreJson({ error: "Categoría no encontrada" }, { status: 404 });
    const beforeSnap = snapshotCategory(category);

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return noStoreJson({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = putSchema.safeParse(json);
    if (!parsed.success) {
      return noStoreJson({ error: "Lista de productos inválida" }, { status: 400 });
    }

    const allInCat = await prisma.product.findMany({
      where: {
        active: true,
        ...categoryMembershipWhere(category.slug, category.name),
      },
      select: {
        id: true,
        variantGroupCode: true,
        variantGroupOrder: true,
      },
    });

    const idToPrimary = new Map<string, string>();
    const primaries = new Map<string, { id: string; order: number }>();
    for (const row of allInCat) {
      const code = canonicalVariantGroupCode(row.variantGroupCode);
      if (!code) {
        idToPrimary.set(row.id, row.id);
        continue;
      }
      const order = row.variantGroupOrder ?? 9999;
      const existing = primaries.get(code);
      if (!existing || order < existing.order) {
        primaries.set(code, { id: row.id, order });
      }
    }
    for (const row of allInCat) {
      const code = canonicalVariantGroupCode(row.variantGroupCode);
      if (!code) continue;
      const primary = primaries.get(code);
      if (primary) idToPrimary.set(row.id, primary.id);
    }

    const validPrimaryIds = new Set(Array.from(idToPrimary.values()));
    const remapped = remapFeaturedToPrimaries(
      parsed.data.productIds,
      idToPrimary,
      validPrimaryIds,
    );
    const productIds = normalizeFeaturedProductIds(remapped, validPrimaryIds);

    const updated = await prisma.category.update({
      where: { id: category.id },
      data: { storefrontFeaturedProductIds: productIds },
    });

    revalidateCategoryStorefrontProducts(category.slug);

    await recordCatalogVersionSafe({
      label: `Vitrina actualizada: ${category.name}`,
      summary: `Se actualizó el orden de la categoría «${category.name}» (${productIds.length} productos).`,
      changes: [
        {
          entityType: CatalogEntities.CATEGORY,
          entityId: category.id,
          action: CatalogActions.UPDATE,
          label: `Categoría: ${category.name}`,
          beforeData: beforeSnap,
          afterData: snapshotCategory(updated),
        },
      ],
    });

    return noStoreJson({ ok: true, featuredIds: productIds });
  } catch (e) {
    console.error("[PUT storefront-order]", e);
    return noStoreJson({ error: "Error al guardar vitrina" }, { status: 500 });
  }
}
