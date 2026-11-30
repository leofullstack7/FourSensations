import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/server/require-admin-api";
import { noStoreJson } from "@/lib/server/no-store-json";
import { ensureStoreSchemaExtras } from "@/lib/server/ensure-schema";
import { prismaProductToAdmin } from "@/lib/mappers/admin-product";
import { revalidateStorefrontProducts } from "@/lib/server/revalidate-storefront-products";
import { canonicalVariantGroupCode } from "@/lib/bulk-import/variant-group-code";
import { normalizeSizeCode } from "@/lib/product-size";
import { normalizeColorHex, isValidColorHex } from "@/lib/product-color";
import { slugify } from "@/lib/slugify";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: { id: string } };

const bodySchema = z.object({
  kind: z.enum(["color", "size"]),
  colorHex: z.string().trim().max(7).optional(),
  colorName: z.string().trim().max(80).optional(),
  sizeCode: z.string().trim().max(4).optional(),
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
      label = colorName || `Color`;
      sizeCode = null;
    } else {
      const size = normalizeSizeCode(data.sizeCode);
      if (!size) {
        return noStoreJson({ error: "Elige un tamaño: S, M o L" }, { status: 400 });
      }
      sizeCode = size;
      label = size;
      colorHex = null;
      colorName = null;
    }

    const inheritImages = data.inheritImages !== false;
    let groupCode = canonicalVariantGroupCode(primary.variantGroupCode);
    if (!groupCode) {
      groupCode = `vg-${primary.id.replace(/-/g, "").slice(0, 16)}`;
    }

    const siblings = await prisma.product.findMany({
      where: { variantGroupCode: groupCode },
      select: { id: true, variantGroupOrder: true, sizeCode: true },
    });

    if (data.kind === "size") {
      const clash = siblings.find(
        (s) => normalizeSizeCode((s as { sizeCode?: string | null }).sizeCode) === sizeCode,
      );
      if (clash) {
        return noStoreJson({ error: `Ya existe la variante de tamaño ${sizeCode}` }, { status: 409 });
      }
    }

    const maxOrder = siblings.reduce((m, s) => Math.max(m, s.variantGroupOrder ?? 0), -1);
    const nextOrder = Math.max(0, maxOrder + 1);
    const variantName =
      data.name?.trim() ||
      (data.kind === "size"
        ? `${primary.name} — ${label}`
        : `${primary.name} — ${label}`).slice(0, 160);

    const slug = await uniqueSlug(variantName);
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

    revalidateStorefrontProducts();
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
