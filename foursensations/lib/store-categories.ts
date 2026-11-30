import { unstable_cache } from "next/cache";
import type { MenuConfig } from "@/lib/types/admin";
import { defaultMenuConfig, filterStorefrontLaunchMenu } from "@/lib/menu-config";
import { hairSubcategoryForProductName } from "@/lib/hair-subcategories";
import { prisma } from "@/lib/prisma";
import { STOREFRONT_MENU_CACHE_TAG } from "@/lib/server/revalidate-storefront-menu";

export type StorefrontMenuPayload = {
  config: MenuConfig;
  /** `category.name` → `category.slug` para URLs estables. */
  slugByCategoryName: Record<string, string>;
};

function menuFromDefault(): StorefrontMenuPayload {
  const slugByCategoryName: Record<string, string> = {};
  for (const name of Object.keys(defaultMenuConfig)) {
    slugByCategoryName[name] = name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
  return filterStorefrontLaunchMenu({ config: defaultMenuConfig, slugByCategoryName });
}

async function fetchStorefrontCategoryMenuFromDb(): Promise<StorefrontMenuPayload> {
  const [rows, crossListed] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      include: { subcategories: { orderBy: { sortOrder: "asc" } } },
    }),
    prisma.product.findMany({
      where: { active: true, NOT: { category2: null } },
      select: { name: true, category2: true, subcategory2: true },
    }).catch(() => [] as { name: string; category2: string | null; subcategory2: string | null }[]),
  ]);
  if (rows.length === 0) return menuFromDefault();

  const out: MenuConfig = {};
  const slugByCategoryName: Record<string, string> = {};
  const slugToName = new Map<string, string>();
  for (const c of rows) {
    const subsRecord: Record<string, string[]> = {};
    for (const s of c.subcategories) {
      const group = (s.menuTag?.trim() || "General").trim();
      if (!subsRecord[group]) subsRecord[group] = [];
      subsRecord[group].push(s.name);
    }
    out[c.name] = {
      icon: c.icon ?? "📦",
      subs: subsRecord,
    };
    slugByCategoryName[c.name] = c.slug;
    slugToName.set(c.slug, c.name);
  }

  // Productos con 2ª categoría también entran al menú de esa categoría.
  for (const p of crossListed) {
    const slug = p.category2?.trim();
    if (!slug) continue;
    const catName = slugToName.get(slug);
    if (!catName || !out[catName]) continue;
    const dest =
      hairSubcategoryForProductName(p.name, p.subcategory2) ||
      p.subcategory2?.trim() ||
      "General";
    const subs = out[catName]!.subs;
    if (!subs[dest]) subs[dest] = [];
    if (!subs[dest]!.some((n) => n.toLowerCase() === p.name.toLowerCase())) {
      subs[dest]!.push(p.name);
    }
  }

  return filterStorefrontLaunchMenu({ config: out, slugByCategoryName });
}

/** Mega menú desde Prisma: categorías + subcategorías en una query; caché 1 h (prod). */
const getCachedStorefrontCategoryMenu = unstable_cache(
  async (): Promise<StorefrontMenuPayload> => fetchStorefrontCategoryMenuFromDb(),
  ["storefront-category-menu-v5-cat2"],
  { revalidate: 3600, tags: [STOREFRONT_MENU_CACHE_TAG] }
);

/**
 * Mega menú desde Prisma (subcategorías y `menuTag` = columnas del menú).
 * Si no hay DB o tabla vacía, usa `defaultMenuConfig`.
 */
export async function getStorefrontCategoryMenu(): Promise<StorefrontMenuPayload> {
  if (!process.env.DATABASE_URL) return menuFromDefault();
  try {
    return filterStorefrontLaunchMenu(await getCachedStorefrontCategoryMenu());
  } catch {
    return menuFromDefault();
  }
}

export type StoreCategoryWithSubs = {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  sortOrder: number;
  storefrontFeaturedProductIds: string[];
  subcategories: { name: string; menuTag: string | null; slug: string; sortOrder: number }[];
};

/** Categoría por slug: findUnique + subs en una query; caché 5 min (misma cadencia que la página /categoria). */
export async function getStorefrontCategoryBySlug(slug: string): Promise<StoreCategoryWithSubs | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    return await unstable_cache(
      async () => {
        const row = await prisma.category.findUnique({
          where: { slug },
          include: { subcategories: { orderBy: { sortOrder: "asc" } } },
        });
        if (!row) return null;
        return {
          id: row.id,
          slug: row.slug,
          name: row.name,
          icon: row.icon,
          sortOrder: row.sortOrder,
          storefrontFeaturedProductIds: row.storefrontFeaturedProductIds ?? [],
          subcategories: row.subcategories.map((s) => ({
            name: s.name,
            menuTag: s.menuTag,
            slug: s.slug,
            sortOrder: s.sortOrder,
          })),
        };
      },
      ["storefront-category-by-slug-v2", slug],
      { revalidate: 300 }
    )();
  } catch {
    return null;
  }
}
