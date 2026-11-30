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
};

function categoryMembershipWhere(slug: string, categoryName?: string | null) {
  const keys = [...new Set([...categorySlugMatchKeys(slug), ...(categoryName ? categorySlugMatchKeys(categoryName) : [])])];
  return {
    OR: keys.flatMap((key) => [
      { category: { equals: key, mode: "insensitive" as const } },
      { category2: { equals: key, mode: "insensitive" as const } },
    ]),
  };
}

function mapProduct(
  row: {
    id: string;
    name: string;
    brand: string;
    category: string;
    subcategory: string;
    category2?: string | null;
    subcategory2?: string | null;
    price: number;
    imageUrl: string | null;
    emoji: string | null;
    active: boolean;
  },
  categorySlug: string,
  categoryName: string,
): AdminCategoryStorefrontProductCard {
  const keys = new Set(categorySlugMatchKeys(categorySlug).concat(categorySlugMatchKeys(categoryName)));
  const viaPrimary = categorySlugMatchKeys(row.category).some((k) => keys.has(k));
  const viaSecond = !viaPrimary && categorySlugMatchKeys(row.category2 ?? "").some((k) => keys.has(k));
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
  };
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
      },
    });

    const activeProducts = products
      .filter((p) => p.active)
      .map((p) => mapProduct(p, category.slug, category.name));
    // Prioriza los de 2ª categoría al inicio del pool por defecto.
    activeProducts.sort((a, b) => {
      const av = a.viaSecondCategory ? 0 : 1;
      const bv = b.viaSecondCategory ? 0 : 1;
      if (av !== bv) return av - bv;
      return a.name.localeCompare(b.name, "es");
    });

    const validIds = new Set(activeProducts.map((p) => p.id));
    const savedIds = normalizeFeaturedProductIds(category.storefrontFeaturedProductIds, validIds);
    const defaultIds = defaultFeaturedProductIds(activeProducts);
    const featuredIds = savedIds.length > 0 ? savedIds : defaultIds;

    return noStoreJson({
      category: {
        id: category.id,
        slug: category.slug,
        name: category.name,
        icon: category.icon,
      },
      featuredIds,
      slotCount: Math.max(featuredIds.length, activeProducts.length),
      products: activeProducts,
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

    const rows = await prisma.product.findMany({
      where: {
        id: { in: parsed.data.productIds },
        active: true,
        ...categoryMembershipWhere(category.slug, category.name),
      },
      select: { id: true },
    });
    const validIds = new Set(rows.map((r) => r.id));
    const productIds = normalizeFeaturedProductIds(parsed.data.productIds, validIds);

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
