import { prisma } from "@/lib/prisma";
import { sendTransactionalEmail } from "./send";
import { deliverFulfillmentEmail } from "./fulfillment-delivery";
import type { FulfillmentEmailPayload } from "./fulfillment-template";

/** Lease recuperable ante reinicios; las peticiones concurrentes no envían el mismo aviso. */
export async function sendFulfillmentNotification(eventId: string) {
  const event = await prisma.orderFulfillmentEmail.findUnique({ where: { id: eventId } });
  if (!event) return "unchanged" as const;
  const claimedAt = new Date();
  const staleBefore = new Date(claimedAt.getTime() - 5 * 60_000);
  const owned = { id: eventId, claimedAt };
  return deliverFulfillmentEmail(event.payload as unknown as FulfillmentEmailPayload, {
    claim: async () => (await prisma.orderFulfillmentEmail.updateMany({
      where: { id: eventId, sentAt: null, skippedAt: null, OR: [{ claimedAt: null }, { claimedAt: { lt: staleBefore } }] },
      data: { claimedAt, lastError: null },
    })).count === 1,
    isCurrent: async () => Boolean(await prisma.order.findFirst({ where: { id: event.orderId, fulfillmentStage: event.stage, fulfillmentStageAt: event.stageAt } })),
    send: sendTransactionalEmail,
    finish: async (skipped) => { await prisma.orderFulfillmentEmail.updateMany({ where: owned, data: { ...(skipped ? { skippedAt: new Date() } : { sentAt: new Date() }), claimedAt: null, lastError: null } }); },
    release: async () => { await prisma.orderFulfillmentEmail.updateMany({ where: owned, data: { claimedAt: null, lastError: "No se pudo entregar el aviso. Reintentar desde Envíos." } }); },
  });
}

export async function retryPendingFulfillmentEmails() {
  const events = await prisma.orderFulfillmentEmail.findMany({
    where: { sentAt: null, skippedAt: null, OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(Date.now() - 5 * 60_000) } }] },
    orderBy: { createdAt: "asc" }, take: 5, select: { id: true },
  });
  const results = await Promise.all(events.map((event) => sendFulfillmentNotification(event.id)));
  return { sent: results.filter((s) => s === "sent").length, failed: results.filter((s) => s === "failed").length };
}
