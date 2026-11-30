import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { prismaProductToAdmin } from "@/lib/mappers/admin-product";
import { allocateUniqueProductSlug } from "@/lib/server/product-slug";
import { slugify } from "@/lib/slugify";
import { isTrustedCdnImageUrl } from "@/lib/server/bunny-config";
import { stripAiFlagsForManualEdit } from "@/lib/product-ai-fields";
import { requireAdminApi } from "@/lib/server/require-admin-api";
import { revalidatePath } from "next/cache";
import { revalidateStorefrontProducts } from "@/lib/server/revalidate-storefront-products";
import { getProductFicha, saveProductFicha } from "@/lib/server/site-settings";
import {
  CatalogActions,
  CatalogEntities,
  describeProductSnapshotDiff,
  loadProductSnapshot,
  snapshotProduct,
} from "@/lib/server/catalog-versioning";
import { recordCatalogVersionSafe } from "@/lib/server/record-catalog-version";
import { applyProductBrandToIds } from "@/lib/server/apply-product-brand";
import {
  adminProductUpdateSchema,
  formatZodError,
} from "@/lib/validation/admin-product";
import { ensureStoreSchemaExtras } from "@/lib/server/ensure-schema";

type RouteCtx = { params: { id: string } };

export async function GET(_req: NextRequest, { params }: RouteCtx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = params;
  try {
    const row = await prisma.product.findUnique({
      where: { id },
      include: { images: true },
    });
    if (!row) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    const ficha = await getProductFicha(id);
    return NextResponse.json({ product: { ...prismaProductToAdmin(row), storefrontCopy: ficha } });
  } catch (e) {
    console.error("[GET /api/admin/products/[id]]", e);
    return NextResponse.json({ error: "Error al obtener producto" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: RouteCtx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = params;
  try {
    await ensureStoreSchemaExtras();
    const existing = await prisma.product.findUnique({
      where: { id },
      include: { images: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    const beforeSnap = snapshotProduct(existing);

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = adminProductUpdateSchema.safeParse(json);
    if (!parsed.success) {
      const { message, issues } = formatZodError(parsed.error);
      return NextResponse.json({ error: message, details: issues }, { status: 400 });
    }

    const d = parsed.data;
    if (Object.keys(d).length === 0) {
      return NextResponse.json(
        { error: "Cuerpo vacío: no hay campos para actualizar" },
        { status: 400 }
      );
    }

    if (d.imageUrl !== undefined && d.imageUrl !== null && !isTrustedCdnImageUrl(d.imageUrl)) {
      return NextResponse.json(
        { error: "imageUrl debe ser una URL de tu CDN (BUNNY_CDN_BASE_URL)" },
        { status: 400 }
      );
    }

    let nextSlug = existing.slug;
    if (d.slug !== undefined) {
      const s = slugify(d.slug);
      const clash = await prisma.product.findFirst({
        where: { slug: s, NOT: { id } },
      });
      if (clash) {
        return NextResponse.json({ error: "Slug ya en uso" }, { status: 409 });
      }
      nextSlug = s;
    } else if (d.name !== undefined && d.name !== existing.name) {
      nextSlug = await allocateUniqueProductSlug(d.name, id);
    }

    let nextExternalRef = existing.externalRef;
    if (d.externalRef !== undefined) {
      const ref = d.externalRef?.trim() || null;
      if (ref) {
        const clash = await prisma.product.findFirst({
          where: { externalRef: ref, NOT: { id } },
        });
        if (clash) {
          return NextResponse.json({ error: "externalRef ya en uso" }, { status: 409 });
        }
      }
      nextExternalRef = ref;
    }

    const aiPatchKeys = Object.keys(d).filter((k) =>
      ["description", "tags", "emoji", "badge"].includes(k),
    );
    const nextAiFields =
      aiPatchKeys.length > 0
        ? stripAiFlagsForManualEdit(existing.aiGeneratedFields, aiPatchKeys)
        : undefined;

    const brandChanged =
      d.brand !== undefined &&
      d.brand.trim().toLowerCase() !== (existing.brand ?? "").trim().toLowerCase();

    let brandAppliedViaHelper = false;
    if (brandChanged && d.brand !== undefined) {
      try {
        // Mueve hermanas de variantes + sincroniza tintFamily; invalida cachés de marca.
        await applyProductBrandToIds([id], d.brand);
        brandAppliedViaHelper = true;
      } catch (familyErr) {
        console.warn("[PUT /api/admin/products/[id]] familia no sincronizada:", familyErr);
      }
    }

    // Solo columnas escalares; `ProductImage` (galería) no se toca aquí.
    // `imageUrl`: el esquema deja `undefined` si el cliente no envía la clave (no borrar foto);
    // `null` o `""` parseados borran la imagen a propósito.
    // `brand` ya se aplicó arriba (con hermanas) si el helper tuvo éxito.
    const row = await prisma.product.update({
      where: { id },
      data: {
        ...(d.name !== undefined && { name: d.name }),
        ...(d.brand !== undefined && !brandAppliedViaHelper && { brand: d.brand }),
        ...(d.category !== undefined && { category: d.category }),
        ...(d.subcategory !== undefined && { subcategory: d.subcategory }),
        ...(() => {
          if (d.category2 === undefined && d.subcategory2 === undefined) return {};
          const primary = d.category !== undefined ? d.category : existing.category;
          const raw2 =
            d.category2 !== undefined ? d.category2?.trim() || null : existing.category2 ?? null;
          const c2 = raw2 && raw2 !== primary ? raw2 : null;
          const sub2 = c2
            ? d.subcategory2 !== undefined
              ? d.subcategory2?.trim() || null
              : existing.subcategory2 ?? null
            : null;
          return { category2: c2, subcategory2: sub2 };
        })(),
        ...(d.tags !== undefined && { tags: d.tags.map((t) => t.trim()).filter(Boolean) }),
        ...(d.description !== undefined && { description: d.description }),
        ...(d.price !== undefined && { price: d.price }),
        ...(d.originalPrice !== undefined && { originalPrice: d.originalPrice }),
        // Al editar precio desde el producto, el par precio/original gana: limpia % gestionado
        // que recalculaba mal (ej. 13% de 160000 → 139200 en vez de 139900 del admin).
        ...((d.price !== undefined || d.originalPrice !== undefined) && {
          discountPercent: null,
          discountEndsAt: null,
          discountBasePrice: null,
        }),
        ...(d.wholesalePrice !== undefined && { wholesalePrice: d.wholesalePrice }),
        ...(d.stock !== undefined && { stock: d.stock }),
        ...(d.rating !== undefined && { rating: d.rating }),
        ...(d.reviews !== undefined && { reviews: d.reviews }),
        ...(d.badge !== undefined && { badge: d.badge }),
        ...(() => {
          const nextBadge = d.badge !== undefined ? d.badge : existing.badge;
          const isPresale = nextBadge === "presale";
          if (d.badgeMessage !== undefined) {
            return { badgeMessage: isPresale ? (d.badgeMessage?.trim() || null) : null };
          }
          if (d.badge !== undefined && !isPresale) {
            return { badgeMessage: null };
          }
          return {};
        })(),
        ...(d.emoji !== undefined && { emoji: d.emoji }),
        ...(d.imageUrl !== undefined && { imageUrl: d.imageUrl }),
        ...(d.externalRef !== undefined && { externalRef: nextExternalRef }),
        ...(d.colorHex !== undefined && { colorHex: d.colorHex ? d.colorHex.toUpperCase() : null }),
        ...(d.colorName !== undefined && { colorName: d.colorName?.trim() || null }),
        ...(d.sizeCode !== undefined && {
          sizeCode: d.sizeCode?.trim() ? d.sizeCode.trim().toUpperCase() : null,
        }),
        ...(d.isNew !== undefined && { isNew: d.isNew }),
        ...(d.featuredInHome !== undefined && { featuredInHome: d.featuredInHome }),
        ...(d.active !== undefined && { active: d.active }),
        ...(nextAiFields !== undefined && {
          aiGeneratedFields:
            nextAiFields === null ? Prisma.JsonNull : (nextAiFields as Prisma.InputJsonValue),
        }),
        slug: nextSlug,
      },
      include: { images: true },
    });

    if (
      !brandAppliedViaHelper &&
      (brandChanged ||
        d.colorHex !== undefined ||
        d.colorName !== undefined ||
        d.active !== undefined ||
        d.category !== undefined ||
        d.category2 !== undefined ||
        d.price !== undefined ||
        d.originalPrice !== undefined)
    ) {
      revalidateStorefrontProducts();
    }

    const ficha = d.storefrontCopy !== undefined ? await saveProductFicha(id, d.storefrontCopy) : await getProductFicha(id);
    if (
      d.storefrontCopy !== undefined ||
      d.name !== undefined ||
      d.description !== undefined ||
      d.price !== undefined ||
      d.originalPrice !== undefined ||
      d.wholesalePrice !== undefined ||
      d.category !== undefined ||
      d.category2 !== undefined ||
      d.subcategory2 !== undefined
    ) {
      revalidateStorefrontProducts();
      revalidatePath(`/producto/${row.slug}`);
      revalidatePath("/mayorista");
      const catSlugs = [row.category, row.category2].filter(Boolean) as string[];
      for (const slug of catSlugs) {
        revalidatePath(`/categoria/${slug}`);
      }
      if (d.category2 !== undefined || d.subcategory2 !== undefined || d.category !== undefined) {
        const { revalidateStorefrontMenu } = await import("@/lib/server/revalidate-storefront-menu");
        revalidateStorefrontMenu();
      }
    }

    await recordCatalogVersionSafe({
      label: `Producto actualizado: ${row.name}`,
      summary: describeProductSnapshotDiff(beforeSnap, snapshotProduct(row)),
      changes: [
        {
          entityType: CatalogEntities.PRODUCT,
          entityId: row.id,
          action: CatalogActions.UPDATE,
          label: `Producto: ${row.name}`,
          beforeData: beforeSnap,
          afterData: snapshotProduct(row),
        },
      ],
    });

    return NextResponse.json({ product: { ...prismaProductToAdmin(row), storefrontCopy: ficha } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error desconocido";
    console.error("[PUT /api/admin/products/[id]]", e);
    const schemaDrift =
      msg.includes("Unknown argument") ||
      msg.includes("does not exist") ||
      msg.includes("column") ||
      msg.includes("ProductFamily");
    return NextResponse.json(
      {
        error: schemaDrift
          ? "No se pudo guardar por un desajuste técnico de la base de datos. Reintenta en unos minutos; si continúa, avisa al equipo con el mensaje completo del aviso."
          : "No se pudo actualizar el producto. Revisa precio, categoría, subcategoría y descripción, e inténtalo de nuevo.",
        ...(process.env.NODE_ENV === "development" && { detail: msg.slice(0, 400) }),
      },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: NextRequest, { params }: RouteCtx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = params;
  try {
    const before = await loadProductSnapshot(id);
    if (!before) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    await prisma.product.delete({ where: { id } });
    await recordCatalogVersionSafe({
      label: `Producto eliminado: ${before.name}`,
      summary: describeProductSnapshotDiff(before, null),
      changes: [
        {
          entityType: CatalogEntities.PRODUCT,
          entityId: id,
          action: CatalogActions.DELETE,
          label: `Producto: ${before.name}`,
          beforeData: before,
          afterData: null,
        },
      ],
    });
    return new NextResponse(null, { status: 204 });
  } catch (e: unknown) {
    const code = (e as { code?: string })?.code;
    if (code === "P2025") {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    console.error("[DELETE /api/admin/products/[id]]", e);
    return NextResponse.json(
      { error: "Error al eliminar producto" },
      { status: 500 }
    );
  }
}
