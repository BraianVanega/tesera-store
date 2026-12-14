import { revocationCode } from "../domain/revocation";
import { formatMoney } from "../shop/format";

/**
 * Emails al cliente (docs/07): asunto y remitente neutros, cuerpo mínimo y sin nombres de
 * producto. El detalle se ve en la página del pedido (con token). Puro: arma el mensaje.
 */

export type OrderEmailKind = "transfer" | "paid" | "shipped" | "revocation";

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

/** Cuerpo común: párrafos + un botón. Neutro, sin imágenes ni nombres de producto. */
export function simpleEmail(
  subject: string,
  lines: string[],
  cta: string,
  url: string,
): OrderEmail {
  const text = [...lines, "", `${cta}: ${url}`, "", "Gracias."].join("\n");
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:16px;line-height:1.5;color:#1d1a17;max-width:520px">',
    ...lines.map((l) => `<p style="margin:0 0 12px">${escape(l)}</p>`),
    `<p style="margin:20px 0"><a href="${escape(url)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#1d1a17;color:#fff;text-decoration:none;font-weight:600">${cta}</a></p>`,
    '<p style="margin:0;color:#6b645d">Gracias.</p>',
    "</div>",
  ].join("");
  return { subject, text, html };
}

export function orderEmail(kind: OrderEmailKind, d: OrderEmailData): OrderEmail {
  const lines: string[] =
    kind === "transfer"
      ? [
          `Reservamos tu pedido ${d.code}. Falta la transferencia de ${formatMoney(d.total)}` +
            (d.paymentDueAt ? `, antes del ${dueFmt.format(d.paymentDueAt)}.` : "."),
          "Los datos para transferir y el WhatsApp para mandar el comprobante están en tu pedido.",
        ]
      : kind === "paid"
        ? [
            `Recibimos el pago de tu pedido ${d.code}. Ya lo estamos preparando.`,
            "Te avisamos cuando salga.",
          ]
        : kind === "shipped"
          ? [
              `Tu pedido ${d.code} va en camino.`,
              ...(d.trackingCode ? [`Código de seguimiento: ${d.trackingCode}.`] : []),
            ]
          : [
              `Recibimos tu pedido de arrepentimiento de la compra ${d.code}.`,
              `Tu código de trámite es ${revocationCode(d.code)}.`,
              "Te escribimos dentro de las 24 h para coordinar la devolución, sin costo para vos.",
            ];
  const subject =
    kind === "shipped"
      ? "Novedades de tu compra"
      : kind === "revocation"
        ? "Recibimos tu solicitud"
        : `Tu pedido ${d.code}`;
  return simpleEmail(subject, lines, "Ver mi pedido", d.orderUrl);
}

// ── Cuenta (Club Tésera) ─────────────────────────────

export type AccountEmailKind = "verify" | "reset" | "stock";

/**
 * Emails de la cuenta. Asuntos neutros («Tu acceso», «Novedades de tu cuenta»); el aviso de stock
 * no nombra el producto: se ve en la cuenta, con sesión.
 */
export function accountEmail(kind: AccountEmailKind, url: string): OrderEmail {
  if (kind === "verify") {
    return simpleEmail(
      "Confirmá tu email",
      [
        "Confirmá tu email para activar tu cuenta del Club Tésera.",
        "Si no creaste una cuenta, ignorá este mensaje.",
      ],
      "Confirmar email",
      url,
    );
  }
  if (kind === "reset") {
    return simpleEmail(
      "Tu acceso",
      [
        "Pediste elegir una contraseña nueva. El link vence en una hora y se usa una sola vez.",
        "Si no fuiste vos, ignorá este mensaje: tu contraseña sigue igual.",
      ],
      "Elegir contraseña",
      url,
    );
  }
  return simpleEmail(
    "Novedades de tu cuenta",
    ["Volvió a haber stock de algo que estabas esperando."],
    "Ver mi cuenta",
    url,
  );
}

// ── Avisos internos (a Brai, no al cliente) ──────────────

export type SignupNotice = { name: string | null; email: string; totalAccounts: number };

/**
 * Aviso a Brai de una cuenta nueva del Club Tésera (Brai, 13/12). Va a `NOTIFY_EMAIL`, nunca al
 * cliente. Asunto neutro igual: puede verse en la bandeja o en una notificación del celular.
 */
export function signupNoticeEmail(n: SignupNotice): OrderEmail {
  const lines = [
    "Se registró una cuenta nueva en el Club Tésera.",
    `Nombre: ${n.name || "sin nombre"}`,
    `Email: ${n.email}`,
    n.totalAccounts === 1 ? "Es la primera cuenta." : `Ya son ${n.totalAccounts} cuentas.`,
  ];
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:16px;line-height:1.5;color:#1d1a17;max-width:520px">',
    ...lines.map((l) => `<p style="margin:0 0 12px">${escape(l)}</p>`),
    "</div>",
  ].join("");
  return { subject: "Nueva cuenta en el club", text: lines.join("\n"), html };
}
