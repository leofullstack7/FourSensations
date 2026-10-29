import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/server/require-admin-api";
import { noStoreJson } from "@/lib/server/no-store-json";
import { ensureStoreSchemaExtras, ensureFulfillmentEmailSchema } from "@/lib/server/ensure-schema";
import { clampFulfillmentStage } from "@/lib/fulfillment-kanban";
import { Prisma } from "@prisma/client";
import { readShippingAddress } from "@/lib/shipping-address";
import { getCatalogProductCopy } from "@/lib/catalog-product-copy";
import { sendFulfillmentNotification } from "@/lib/server/email/fulfillment-notification";
import type { FulfillmentEmailPayload } from "@/lib/server/email/fulfillment-template";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: { id: string } };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const id = ctx.params?.id?.trim();
  if (!id) return noStoreJson({ error: "Pedido inválido" }, { status: 400 });

  const body = (await req.json().catch(() => null)) as { stage?: unknown } | null;
  const stage = clampFulfillmentStage(body?.stage);
  if (body?.stage == null || !Number.isInteger(Number(body.stage)) || Number(body.stage) !== stage) {
    return noStoreJson({ error: "Fase inválida (1–5)" }, { status: 400 });
  }

  try {
    await ensureStoreSchemaExtras();
    await ensureFulfillmentEmailSchema();
    const result = await prisma.$transaction(async (tx) => {
      // Serializar dos movimientos simultáneos del mismo pedido.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id }, include: { items: true } });
      if (!order) return null;
      if (order.fulfillmentStage === stage) {
        const event = await tx.orderFulfillmentEmail.findUnique({ where: { orderId_stageAt: { orderId: id, stageAt: order.fulfillmentStageAt } } });
        return { updated: order, eventId: event?.id };
      }
      const now = new Date(Math.max(Date.now(), order.fulfillmentStageAt.getTime() + 1));
      const products = await tx.product.findMany({ where: { id: { in: order.items.flatMap((i) => i.productId ? [i.productId] : []) } }, select: { id: true, name: true, description: true } });
      const updated = await tx.order.update({ where: { id }, data: { fulfillmentStage: stage, fulfillmentStageAt: now } });
      const payload: FulfillmentEmailPayload = {
        reference: order.reference, customerName: order.customerName, customerEmail: order.customerEmail,
        stage, stageAt: now.toISOString(), address: readShippingAddress(order.shippingAddress).full,
        items: order.items.map((item) => {
          const product = products.find((p) => p.id === item.productId);
          const copy = getCatalogProductCopy(product?.name || item.name);
          return { name: item.name, quantity: item.quantity, imageUrl: item.imageUrl,
            description: copy?.tagline || product?.description?.replace(/<[^>]*>/g, "").slice(0, 180) || "Uno de tus favoritos de Four Sensations.",
          };
        }),
      };
      const event = await tx.orderFulfillmentEmail.create({ data: { orderId: id, stage, stageAt: now, payload: payload as unknown as Prisma.InputJsonValue } });
      return { updated, eventId: event.id };
    }, { maxWait: 10_000, timeout: 20_000 });
    if (!result) return noStoreJson({ error: "Pedido no encontrado" }, { status: 404 });
    const { updated, eventId } = result;
    let emailStatus = "unchanged";
    try { if (eventId) emailStatus = await sendFulfillmentNotification(eventId); }
    catch (error) { emailStatus = "failed"; console.error("[fulfillment] aviso pendiente", error); }
    return noStoreJson({
      id: updated.id,
      fulfillmentStage: clampFulfillmentStage(updated.fulfillmentStage),
      fulfillmentStageAt: updated.fulfillmentStageAt.toISOString(),
      emailStatus,
    });
  } catch (e) {
    console.error("[PATCH /api/admin/orders/:id/fulfillment]", e);
    return noStoreJson({ error: "No se pudo actualizar la fase" }, { status: 500 });
  }
}
