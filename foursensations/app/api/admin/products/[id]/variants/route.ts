import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/server/require-admin-api";
import { noStoreJson } from "@/lib/server/no-store-json";
import { ensureStoreSchemaExtras } from "@/lib/server/ensure-schema";
import { prismaProductToAdmin } from "@/lib/mappers/admin-product";
import { revalidateStorefrontAfterBrandChange } from "@/lib/server/revalidate-storefront-products";
import { canonicalVariantGroupCode } from "@/lib/bulk-import/variant-group-code";
import { normalizeSizeCode } from "@/lib/product-size";
import { normalizeColorHex, isValidColorHex } from "@/lib/product-color";
import { slugify } from "@/lib/slugify";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: { id: string } };

const bodySchema = z.object({
  kind: z.enum(["color", "size"]),
  colorHex: z.string().trim().max(7).optional(),
  colorName: z.string().trim().max(80).optional(),
  sizeCode: z.string().trim().max(4).optional(),
  /** Variante base: hereda el eje opuesto (color→tamaños / tamaño→colores). */
  baseVariantId: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().max(200).optional(),
  price: z.coerce.number().int().nonnegative().optional(),
  stock: z.coerce.number().int().min(0).optional(),
  wholesalePrice: z.union([z.coerce.number().int().nonnegative(), z.null()]).optional(),
  /** Por defecto true para tamaño; color también hereda fotos del principal. */
  inheritImages: z.boolean().optional(),
});

async function uniqueSlug(base: string): Promise<string> {
  const root = slugify(base).slice(0, 160) || `producto-${Date.now().toString(36)}`;
  let slug = root;
  let n = 2;
  while (await prisma.product.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${root}-${n}`.slice(0, 180);
    n += 1;
  }
  return slug;
}

function variantPairKey(colorHex: string | null, sizeCode: string | null): string {
  return `${colorHex ?? ""}|${sizeCode ?? ""}`;
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const primaryId = ctx.params?.id?.trim();
  if (!primaryId) return noStoreJson({ error: "Producto inválido" }, { status: 400 });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return noStoreJson({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return noStoreJson({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
  }

  const data = parsed.data;
  await ensureStoreSchemaExtras();

  try {
    const primary = await prisma.product.findUnique({
      where: { id: primaryId },
      include: { images: { orderBy: { sortOrder: "asc" } } },
    });
    if (!primary) return noStoreJson({ error: "Producto no encontrado" }, { status: 404 });

    let groupCode = canonicalVariantGroupCode(primary.variantGroupCode);
    if (!groupCode) {
      groupCode = `vg-${primary.id.replace(/-/g, "").slice(0, 16)}`;
    }

    const siblings = await prisma.product.findMany({
      where: { variantGroupCode: groupCode },
      select: {
        id: true,
        variantGroupOrder: true,
        sizeCode: true,
        colorHex: true,
        colorName: true,
      },
    });

    const baseId = data.baseVariantId?.trim() || primaryId;
    const base =
      siblings.find((s) => s.id === baseId) ??
      ({
        id: primary.id,
        colorHex: primary.colorHex,
        colorName: primary.colorName,
        sizeCode: (primary as { sizeCode?: string | null }).sizeCode ?? null,
        variantGroupOrder: primary.variantGroupOrder,
      });

    let colorHex: string | null = null;
    let colorName: string | null = null;
    let sizeCode: string | null = null;
    let label = "";

    if (data.kind === "color") {
      const hexRaw = data.colorHex?.trim() || "";
      if (!hexRaw || !isValidColorHex(hexRaw)) {
        return noStoreJson({ error: "Elige un color válido (#RRGGBB)" }, { status: 400 });
      }
      colorHex = normalizeColorHex(hexRaw);
      colorName = data.colorName?.trim() || null;
      label = colorName || "Color";
      // Subvariante de color bajo un tamaño: hereda el tamaño de la base
      const inheritedSize =
        normalizeSizeCode(data.sizeCode) ||
        normalizeSizeCode((base as { sizeCode?: string | null }).sizeCode);
      sizeCode = inheritedSize;
    } else {
      const size = normalizeSizeCode(data.sizeCode);
      if (!size) {
        return noStoreJson({ error: "Elige un tamaño: S, M o L" }, { status: 400 });
      }
      sizeCode = size;
      label = size;
      // Subvariante de tamaño bajo un color: hereda el color de la base
      const inheritedHex =
        normalizeColorHex(data.colorHex) ||
        normalizeColorHex((base as { colorHex?: string | null }).colorHex);
      colorHex = inheritedHex;
      colorName =
        data.colorName?.trim() ||
        (inheritedHex
          ? ((base as { colorName?: string | null }).colorName?.trim() || null)
          : null);
    }

    const pair = variantPairKey(colorHex, sizeCode);
    const clash = siblings.find((s) => {
      const sHex = normalizeColorHex(s.colorHex);
      const sSize = normalizeSizeCode((s as { sizeCode?: string | null }).sizeCode);
      return variantPairKey(sHex, sSize) === pair;
    });
    if (clash) {
      const parts = [colorName || colorHex, sizeCode].filter(Boolean).join(" · ");
      return noStoreJson(
        { error: `Ya existe la variante ${parts || "con esa combinación"}` },
        { status: 409 },
      );
    }

    const maxOrder = siblings.reduce((m, s) => Math.max(m, s.variantGroupOrder ?? 0), -1);
    const nextOrder = Math.max(0, maxOrder + 1);
    const baseName = primary.name.replace(/\s+[—–-]\s+.*$/, "").trim() || primary.name;
    const labelParts = [colorName || (colorHex ? "Color" : null), sizeCode].filter(Boolean);
    const variantName =
      data.name?.trim() ||
      `${baseName} — ${labelParts.join(" · ") || label}`.slice(0, 160);

    const slug = await uniqueSlug(variantName);
    const inheritImages = data.inheritImages !== false;
    const galleryUrls = inheritImages
      ? (primary.images ?? []).map((im) => im.url).filter(Boolean)
      : [];

    const created = await prisma.$transaction(async (tx) => {
      if (!canonicalVariantGroupCode(primary.variantGroupCode)) {
        await tx.product.update({
          where: { id: primary.id },
          data: {
            variantGroupCode: groupCode,
            variantGroupOrder: primary.variantGroupOrder ?? 0,
          },
        });
      }

      const row = await tx.product.create({
        data: {
          slug,
          name: variantName,
          brand: primary.brand,
          category: primary.category,
          subcategory: primary.subcategory,
          category2: primary.category2,
          subcategory2: primary.subcategory2,
          tags: primary.tags,
          description: primary.description,
          price: data.price ?? primary.price,
          originalPrice: primary.originalPrice,
          wholesalePrice:
            data.wholesalePrice !== undefined ? data.wholesalePrice : primary.wholesalePrice,
          stock: data.stock ?? 0,
          rating: primary.rating,
          reviews: 0,
          badge: primary.badge,
          badgeMessage: primary.badgeMessage,
          emoji: primary.emoji,
          imageUrl: inheritImages ? primary.imageUrl : null,
          colorHex,
          colorName,
          sizeCode,
          variantGroupCode: groupCode,
          variantGroupOrder: nextOrder,
          active: primary.active,
          isNew: false,
          featuredInHome: false,
          ...(galleryUrls.length > 0
            ? {
                images: {
                  create: galleryUrls.map((url, i) => ({ url, sortOrder: i })),
                },
              }
            : {}),
        } as Parameters<typeof tx.product.create>[0]["data"],
        include: { images: true },
      });

      if (sizeCode) {
        try {
          await tx.$executeRaw`
            UPDATE "Product" SET "sizeCode" = ${sizeCode} WHERE "id" = ${row.id}
          `;
        } catch {
          /* ensure-schema crea la columna en runtime */
        }
      }

      return row;
    });

    revalidateStorefrontAfterBrandChange({
      categorySlugs: [primary.category, primary.category2].filter(Boolean) as string[],
    });
    revalidatePath(`/categoria/${primary.category}`);
    if (primary.category2) revalidatePath(`/categoria/${primary.category2}`);
    revalidatePath(`/producto/${created.slug}`);

    return noStoreJson(
      {
        product: prismaProductToAdmin({
          ...created,
          sizeCode: sizeCode ?? (created as { sizeCode?: string | null }).sizeCode ?? null,
        } as typeof created & { sizeCode?: string | null }),
        variantGroupCode: groupCode,
      },
      { status: 201 },
    );
  } catch (e) {
    console.error("[POST /api/admin/products/:id/variants]", e);
    return noStoreJson({ error: "No se pudo crear la variante" }, { status: 500 });
  }
}
