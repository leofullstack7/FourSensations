import { requireAdminApi } from "@/lib/server/require-admin-api";
import { noStoreJson } from "@/lib/server/no-store-json";
import { ensureFulfillmentEmailSchema } from "@/lib/server/ensure-schema";
import { retryPendingFulfillmentEmails } from "@/lib/server/email/fulfillment-notification";

export async function POST() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  try {
    await ensureFulfillmentEmailSchema();
    return noStoreJson(await retryPendingFulfillmentEmails());
  } catch (error) {
    console.error("[fulfillment] reintento de correos", error);
    return noStoreJson({ error: "No se pudieron reintentar los avisos pendientes" }, { status: 500 });
  }
}
