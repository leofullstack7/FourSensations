import { FULFILLMENT_STAGES, type FulfillmentStageId } from "@/lib/fulfillment-kanban";
import { EMAIL_FONT_BODY, EMAIL_FONT_DISPLAY, EMAIL_GOOGLE_FONTS, escapeHtml, formatColombiaDateTime } from "@/lib/server/email/templates";
import { WHATSAPP_BUSINESS_DISPLAY, WHATSAPP_BUSINESS_DIGITS } from "@/lib/storefront-contact";

export type FulfillmentEmailPayload = {
  reference: string;
  customerName: string;
  customerEmail: string;
  stage: FulfillmentStageId;
  stageAt: string;
  address: string;
  items: { name: string; quantity: number; description: string; imageUrl: string | null }[];
};

export function buildFulfillmentEmail(payload: FulfillmentEmailPayload) {
  const stage = FULFILLMENT_STAGES.find((s) => s.id === payload.stage);
  if (!stage) throw new Error("Estado de envío inválido");
  const esc = escapeHtml;
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://foursensations.onrender.com").replace(/\/$/, "");
  const items = payload.items.map((item) => {
    const image = item.imageUrl && /^https?:\/\//.test(item.imageUrl) ? item.imageUrl : item.imageUrl?.startsWith("/") && !item.imageUrl.startsWith("//") ? site + item.imageUrl : null;
    return `<tr><td style="padding:16px 0;border-bottom:1px solid #f5e4ef;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      ${image ? `<td width="64" style="vertical-align:top;padding-right:12px;"><img src="${esc(image)}" width="56" height="56" alt="" style="display:block;border-radius:12px;object-fit:cover;"/></td>` : ""}
      <td style="word-break:break-word;overflow-wrap:anywhere;"><strong style="font-size:15px;color:#5a245f;">${esc(item.name)}</strong>
      <p style="margin:5px 0;font-size:13px;line-height:1.6;color:#7a5564;">${esc(item.description)}</p>
      <span style="font-size:12px;color:#9b6b9e;">Cantidad: ${item.quantity}</span></td></tr></table></td></tr>`;
  }).join("");
  const progress = FULFILLMENT_STAGES.map((s) => `<td style="padding:3px;width:20%;"><div style="height:6px;background:${s.id <= payload.stage ? "#9b6bba" : "#eee3f1"};border-radius:4px;"></div></td>`).join("");
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>${EMAIL_GOOGLE_FONTS}</head>
  <body style="margin:0;background:#fdeff4;font-family:${EMAIL_FONT_BODY};color:#5a245f;">
  <div style="display:none;max-height:0;overflow:hidden;">Pedido ${esc(payload.reference)}: ${esc(stage.title)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fdeff4;padding:28px 12px;"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;">
  <tr><td style="text-align:center;padding:8px 0 22px;"><p style="margin:0;font-size:28px;font-weight:800;font-family:${EMAIL_FONT_DISPLAY};">Four Sensations</p><p style="font-size:10px;letter-spacing:2px;color:#9b6b9e;">EL CLUB DE LOS CABELLOS PERFECTOS</p></td></tr>
  <tr><td style="background:#fff;border:1px solid #f0d4e0;border-radius:20px;padding:28px 24px;text-align:center;">
    <p style="margin:0 0 12px;font-size:12px;color:#9b6b9e;">ACTUALIZACIÓN DE TU PEDIDO · ${esc(payload.reference)}</p>
    <h1 style="margin:0;font-family:${EMAIL_FONT_DISPLAY};font-size:30px;line-height:1.25;color:#5a245f;">${esc(stage.title)}</h1>
    <p style="margin:16px 0 8px;font-size:16px;font-weight:700;">¡Hola, ${esc(payload.customerName.trim().split(/\s+/)[0] || "Four Girl")}!</p>
    <p style="margin:0;font-size:15px;line-height:1.7;color:#7a5564;">${esc(stage.body)}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;"><tr>${progress}</tr></table>
    <p style="margin:10px 0 0;font-size:11px;color:#9b6b9e;">Paso ${payload.stage} de 5 · ${esc(formatColombiaDateTime(payload.stageAt))}</p>
  </td></tr>
  <tr><td style="padding-top:16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #f0d4e0;border-radius:20px;"><tr><td style="padding:22px 24px;">
    <h2 style="margin:0;font-size:17px;">Tus nuevas obsesiones 💗</h2><p style="margin:8px 0;color:#7a5564;font-size:13px;">Estos son los favoritos que acompañan tu pedido:</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items}</table>
    <p style="font-size:12px;line-height:1.7;word-break:break-word;white-space:pre-wrap;"><strong>Dirección de entrega</strong><br/>${esc(payload.address || "Consulta los datos de tu pedido en tu cuenta.")}</p>
  </td></tr></table></td></tr>
  <tr><td style="padding:24px;text-align:center;"><a href="${esc(site)}/cuenta/pedidos" style="display:inline-block;padding:14px 24px;background:#8a5fb0;color:#fff;text-decoration:none;border-radius:24px;font-weight:800;">Ver mi pedido</a>
    <p style="font-size:15px;line-height:1.7;">Gracias por dejarnos ser parte de tu rutina.<br/>Cada favorito lleva un poquito de la magia del Club. 🎀</p>
    <p style="font-size:12px;color:#7a5564;">¿Necesitas ayuda? <a href="https://wa.me/${WHATSAPP_BUSINESS_DIGITS}" style="color:#8a5fb0;">${esc(WHATSAPP_BUSINESS_DISPLAY)}</a></p>
    <p style="font-size:10px;color:#9b6b9e;">Four Sensations · Manizales, Colombia</p></td></tr>
  </table></td></tr></table></body></html>`;
  return { to: payload.customerEmail, subject: `${stage.title} · Pedido ${payload.reference}`, html };
}
