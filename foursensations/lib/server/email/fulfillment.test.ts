import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { readShippingAddress } from "@/lib/shipping-address";
import { buildOrderNotificationHtml, orderPayloadForEmail } from "./order-notification";
import { buildFulfillmentEmail, type FulfillmentEmailPayload } from "./fulfillment-template";
import { deliverFulfillmentEmail, type FulfillmentDeliveryDependencies } from "./fulfillment-delivery";

process.env.NEXT_PUBLIC_SITE_URL = "https://foursensations.onrender.com";

const shippingAddress = {
  line1: "Carrera 23 # 48-19, Conjunto Los Jardines",
  line2: "Torre Magnolia, apartamento 1407, acceso por portería norte; timbre 1407B. ".repeat(3),
  neighborhood: "Barrio Palermo", city: "Manizales", region: "Caldas", postalCode: "170004",
  deliveryInstructions: "Entregar en portería; NO dejar en el local de la esquina.",
};
const note = "Llamar antes de llegar. Recibe Ana <portería> & familia.";
const order = {
  reference: "FS-PRUEBA-001", customerName: "Ana Ejemplo", customerEmail: "ana@example.com", customerPhone: "3000000000",
  subtotal: 38000, shipping: 8000, total: 46000, paymentProvider: "MERCADOPAGO", shippingAddress, customerNote: note,
  createdAt: new Date("2026-10-28T18:30:00Z"),
  items: [{ name: "Dulce Renacer", quantity: 2, unitPrice: 19000 }],
};
const address = readShippingAddress(shippingAddress);
assert(address.full.includes(shippingAddress.line2.trim()), "complemento largo completo");
assert(address.full.includes(shippingAddress.neighborhood));
assert(address.full.includes(shippingAddress.deliveryInstructions));
const adminHtml = buildOrderNotificationHtml(orderPayloadForEmail(order));
assert(adminHtml.includes(shippingAddress.line2.trim()));
assert(adminHtml.includes("Ana &lt;portería&gt; &amp; familia."));
assert(adminHtml.includes(shippingAddress.neighborhood));
assert(!adminHtml.includes("<portería>"));
assert.equal(readShippingAddress(null).full, "");
assert.equal(readShippingAddress("Dirección antigua completa").full, "Dirección antigua completa");

const payload: FulfillmentEmailPayload = {
  reference: order.reference, customerName: "Ana <prueba>", customerEmail: order.customerEmail, stage: 3,
  stageAt: "2026-10-28T18:30:00Z", address: address.full,
  items: [{ name: "Dulce Renacer <500 mL>", quantity: 2, description: "Tratamiento Capilar Nutritivo & suavidad", imageUrl: null }],
};
for (const stage of [1, 2, 3, 4, 5] as const) {
  const mail = buildFulfillmentEmail({ ...payload, stage });
  assert(mail.html.includes(`Paso ${stage} de 5`));
  assert(mail.html.includes(shippingAddress.line2.trim()));
  assert(mail.html.includes("Tratamiento Capilar Nutritivo &amp; suavidad"));
  assert(mail.html.includes("Cantidad: 2"));
  assert(mail.html.includes("&lt;500 mL&gt;"));
  assert(mail.html.includes("Ver mi pedido"));
}

async function run() {
  let claimed = false;
  let sent = false;
  let current = true;
  let fail = false;
  let calls = 0;
  let skipped = false;
  const deps: FulfillmentDeliveryDependencies = {
    claim: async () => { if (claimed || sent || skipped) return false; claimed = true; return true; },
    isCurrent: async () => current,
    send: async () => { calls++; return { ok: !fail }; },
    finish: async (skip) => { if (skip) skipped = true; else sent = true; claimed = false; },
    release: async () => { claimed = false; },
  };
  const results = await Promise.all([deliverFulfillmentEmail(payload, deps), deliverFulfillmentEmail(payload, deps)]);
  assert.deepEqual(results.sort(), ["sent", "unchanged"].sort());
  assert.equal(calls, 1, "un único envío bajo concurrencia");
  assert.equal(await deliverFulfillmentEmail(payload, deps), "unchanged");
  sent = false; fail = true;
  assert.equal(await deliverFulfillmentEmail(payload, deps), "failed");
  assert.equal(claimed, false, "el fallo libera el aviso para reintento");
  fail = false;
  assert.equal(await deliverFulfillmentEmail(payload, deps), "sent");
  sent = false; current = false;
  const before = calls;
  assert.equal(await deliverFulfillmentEmail(payload, deps), "skipped");
  assert.equal(calls, before, "no avisar de un estado anterior al actual");
  if (process.argv.includes("--preview")) {
    const dir = resolve(".test-previews");
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, "correo-administrador.html"), adminHtml);
    for (const stage of [1, 2, 3, 4, 5] as const) writeFileSync(resolve(dir, `estado-${stage}.html`), buildFulfillmentEmail({ ...payload, stage }).html);
  }
  console.log("OK: dirección completa, HTML escapado, 5 estados, concurrencia, no duplicados, fallo y reintento, avisos obsoletos.");
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
