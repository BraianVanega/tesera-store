import { formatMoney } from "../shop/format";

/**
 * Emails al cliente (docs/07): asunto y remitente neutros, cuerpo mínimo y sin nombres de
 * producto. El detalle se ve en la página del pedido (con token). Puro: arma el mensaje.
 */

export type OrderEmailKind = "transfer" | "paid" | "shipped";

export type OrderEmailData = {
  code: string;
  total: number;
  paymentDueAt: Date | null;
  trackingCode: string | null;
  /** URL absoluta de /pedido/[code]?t=token. */
  orderUrl: string;
};

export type OrderEmail = { subject: string; text: string; html: string };

const dueFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function orderEmail(kind: OrderEmailKind, d: OrderEmailData): OrderEmail {
  const lines: string[] =
    kind === "transfer"
      ? [
          `Reservamos tu pedido ${d.code}. Falta la transferencia de ${formatMoney(d.total)}` +
            (d.paymentDueAt ? `, antes del ${dueFmt.format(d.paymentDueAt)}.` : "."),
          "Los datos para transferir y el lugar para mandar el comprobante están en tu pedido.",
        ]
      : kind === "paid"
        ? [
            `Recibimos el pago de tu pedido ${d.code}. Ya lo estamos preparando.`,
            "Te avisamos cuando salga.",
          ]
        : [
            `Tu pedido ${d.code} va en camino.`,
            ...(d.trackingCode ? [`Código de seguimiento: ${d.trackingCode}.`] : []),
          ];
  const subject = kind === "shipped" ? "Novedades de tu compra" : `Tu pedido ${d.code}`;
  const cta = "Ver mi pedido";
  const text = [...lines, "", `${cta}: ${d.orderUrl}`, "", "Gracias."].join("\n");
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:16px;line-height:1.5;color:#1d1a17;max-width:520px">',
    ...lines.map((l) => `<p style="margin:0 0 12px">${escape(l)}</p>`),
    `<p style="margin:20px 0"><a href="${escape(d.orderUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#1d1a17;color:#fff;text-decoration:none;font-weight:600">${cta}</a></p>`,
    '<p style="margin:0;color:#6b645d">Gracias.</p>',
    "</div>",
  ].join("");
  return { subject, text, html };
}
