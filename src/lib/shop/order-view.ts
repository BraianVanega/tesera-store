import { ORDER_STATUS_LABEL, type OrderStatus } from "../orders/transitions";
import { config } from "../config";
import { shippingLabel } from "./checkout";
import { formatMoney, pluralize } from "./format";

/**
 * Página del pedido (/pedido/[code]): confirmación + seguimiento (design/reference/
 * Tienda-Confirmacion y Tienda-Seguimiento). Pura. Todo sale por dropship en un solo envío.
 */

export type OrderForView = {
  code: string;
  status: OrderStatus;
  paymentMethod: "MP" | "TRANSFER";
  subtotal: number;
  discount: number;
  shippingCharged: number;
  total: number;
  paymentDueAt: Date | null;
  paymentProofUrl: string | null;
  trackingCode: string | null;
  shippingCode: string | null;
  items: { name: string; quantity: number }[];
  /** Último estado de pago informado por MP (si hay). */
  lastMpStatus: string | null;
  /** Beneficio del Club Tésera aplicado (si hay). */
  benefit?: "WELCOME_DISCOUNT" | "WELCOME_FREE_SHIPPING" | null;
};

export type Step = { label: string; note: string; state: "done" | "now" | "todo" };

export type OrderView = {
  title: string;
  lead: string;
  badge: { cls: "b-ok" | "b-hoy" | "b-plazo" | "b-no"; text: string };
  /** Bloque de transferencia pendiente (monto, timer, datos, comprobante). */
  transfer: { amount: string; dueAt: string; proofSent: boolean } | null;
  /** Estado de MP mientras el pedido está pendiente. */
  mp: "waiting" | "rejected" | "ticket" | null;
  cancelled: boolean;
  steps: Step[];
  lines: string[];
  delivery: string;
  trackingCode: string | null;
  totals: { k: string; v: string }[];
  total: string;
};

const ORDER_FLOW: OrderStatus[] = ["PENDING_PAYMENT", "PAID", "FULFILLING", "SHIPPED", "DELIVERED"];
const ORDER_NOTE: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Esperamos tu pago para seguir.",
  PAID: "Recibimos tu pago.",
  FULFILLING: "Armamos tu caja neutra.",
  SHIPPED: "Va en camino.",
  DELIVERED: "Tu pedido llegó.",
  CANCELLED: "",
};
function steps<S extends string>(
  flow: S[],
  at: number,
  label: (s: S) => string,
  note: (s: S) => string,
): Step[] {
  return flow.map((s, i) => ({
    label: label(s),
    note: i === at ? note(s) : i < at ? "Listo" : "",
    state: i < at ? "done" : i === at ? "now" : "todo",
  }));
}

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function buildOrderView(o: OrderForView): OrderView {
  const cancelled = o.status === "CANCELLED";
  const pending = o.status === "PENDING_PAYMENT";
  const transferPending = pending && o.paymentMethod === "TRANSFER";
  const mp: OrderView["mp"] =
    pending && o.paymentMethod === "MP"
      ? o.lastMpStatus === "rejected" || o.lastMpStatus === "cancelled"
        ? "rejected"
        : o.lastMpStatus === "pending" || o.lastMpStatus === "in_process"
          ? "ticket"
          : "waiting"
      : null;

  const at = ORDER_FLOW.indexOf(o.status);
  const lines = o.items.map((i) => `${i.name} × ${i.quantity}`);

  const title = cancelled
    ? "Pedido cancelado"
    : transferPending
      ? "Falta tu transferencia"
      : mp === "rejected"
        ? "El pago no se aprobó"
        : pending
          ? "Estamos esperando tu pago"
          : o.status === "DELIVERED"
            ? "Tu pedido llegó"
            : o.status === "PAID"
              ? "¡Listo, recibimos tu pedido!"
              : "Tu pedido está en marcha";

  const lead = cancelled
    ? "Cancelamos el pedido. Si ya pagaste, escribinos con el comprobante."
    : transferPending
      ? "Reservamos tu pedido por 24 h. Cuando veamos el pago, lo despachamos."
      : mp === "rejected"
        ? "Mercado Pago no aprobó el pago. Podés intentar de nuevo con otro medio."
        : mp === "ticket"
          ? "Pagá el ticket en Rapipago o Pago Fácil antes de que venza. Reservamos tu pedido hasta entonces."
          : mp === "waiting"
            ? "Si ya pagaste, en unos minutos se actualiza esta página."
            : "Cada novedad te llega con un asunto neutro. Sin nombres de producto.";

  const badge: OrderView["badge"] = cancelled
    ? { cls: "b-no", text: "Cancelado" }
    : pending
      ? { cls: "b-plazo", text: ORDER_STATUS_LABEL.PENDING_PAYMENT }
      : o.status === "DELIVERED"
        ? { cls: "b-ok", text: ORDER_STATUS_LABEL.DELIVERED }
        : { cls: "b-hoy", text: ORDER_STATUS_LABEL[o.status] };

  const totals = [
    { k: "Subtotal", v: formatMoney(o.subtotal) },
    ...(o.discount
      ? [
          {
            k:
              o.benefit === "WELCOME_DISCOUNT"
                ? "Bienvenida Club Tésera"
                : `Transferencia ${config.transferDiscountPct}% OFF`,
            v: formatMoney(-o.discount),
          },
        ]
      : []),
    {
      k: o.benefit === "WELCOME_FREE_SHIPPING" ? "Envío (bienvenida Club Tésera)" : "Envío",
      v: o.shippingCharged ? formatMoney(o.shippingCharged) : "Gratis",
    },
  ];

  return {
    title,
    lead,
    badge,
    transfer:
      transferPending && o.paymentDueAt
        ? {
            amount: formatMoney(o.total),
            dueAt: o.paymentDueAt.toISOString(),
            proofSent: Boolean(o.paymentProofUrl),
          }
        : null,
    mp,
    cancelled,
    steps: cancelled
      ? []
      : steps(
          ORDER_FLOW,
          at,
          (s) => ORDER_STATUS_LABEL[s],
          (s) => ORDER_NOTE[s],
        ),
    lines,
    delivery: o.shippingCode ? shippingLabel(o.shippingCode) : "",
    trackingCode: o.trackingCode,
    totals,
    total: formatMoney(o.total),
  };
}

/** "vence el 27 de noviembre, 14:05" (hora de Argentina). */
export function formatDue(iso: string): string {
  return dateFmt.format(new Date(iso));
}

export function itemsCount(o: Pick<OrderForView, "items">): string {
  return pluralize(
    o.items.reduce((a, i) => a + i.quantity, 0),
    "producto",
    "productos",
  );
}
