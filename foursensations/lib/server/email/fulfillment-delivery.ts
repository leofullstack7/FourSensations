import { buildFulfillmentEmail, type FulfillmentEmailPayload } from "./fulfillment-template";

export type FulfillmentDeliveryStatus = "sent" | "failed" | "skipped" | "unchanged";
export type FulfillmentDeliveryDependencies = {
  claim: () => Promise<boolean>;
  isCurrent: () => Promise<boolean>;
  send: (email: ReturnType<typeof buildFulfillmentEmail>) => Promise<{ ok: boolean }>;
  finish: (skipped: boolean) => Promise<void>;
  release: () => Promise<void>;
};

/** Reclamar antes del envío; un fallo deja el aviso pendiente para un próximo intento. */
export async function deliverFulfillmentEmail(payload: FulfillmentEmailPayload, deps: FulfillmentDeliveryDependencies): Promise<FulfillmentDeliveryStatus> {
  if (!await deps.claim()) return "unchanged";
  try {
    if (!await deps.isCurrent()) {
      await deps.finish(true);
      return "skipped";
    }
    if (!await deps.send(buildFulfillmentEmail(payload)).then((result) => result.ok)) throw new Error("No se pudo entregar el aviso");
    await deps.finish(false);
    return "sent";
  } catch (error) {
    console.error("[email] aviso de envío pendiente de reintento", error instanceof Error ? error.message : "Error de envío");
    await deps.release();
    return "failed";
  }
}
