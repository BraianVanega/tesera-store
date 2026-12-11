import { config } from "../config";
import { type CartLine, type OrderTotals, orderProfit, orderTotals } from "./pricing";

/**
 * Club Tésera (Brai, 11/12): bienvenida de `config.club.welcomeDiscountPct` % OFF en la primera
 * compra de una cuenta con email verificado, solo pagando por transferencia. Se aplica únicamente
 * si el pedido sigue dejando al menos `config.minDropshipMarginPct` de ganancia. Puro.
 */

export type PaymentMethod = "MP" | "TRANSFER";

/** Estados que cuentan como compra hecha (la bienvenida es para la primera). */
const BOUGHT = new Set(["PAID", "FULFILLING", "SHIPPED", "DELIVERED"]);

/**
 * ¿Le corresponde la bienvenida? Email verificado, sin compras previas (por la cuenta, su email o
 * su teléfono) ni otro pedido pendiente que ya la use (el único descuento que existe es este).
 */
export function welcomeEligible(args: {
  emailVerified: boolean;
  previousOrders: { status: string; discount: number }[];
}): boolean {
  if (!args.emailVerified) return false;
  return !args.previousOrders.some(
    (o) => BOUGHT.has(o.status) || (o.status === "PENDING_PAYMENT" && o.discount > 0),
  );
}

/** ¿El pedido deja al menos `minPct` de ganancia sobre lo cobrado por productos? */
export function meetsMarginFloor(
  args: {
    paymentMethod: PaymentMethod;
    totals: OrderTotals;
    shippingCost: number;
    items: { quantity: number; unitCost: number | null }[];
  },
  minPct = config.minDropshipMarginPct,
): boolean {
  const profit = orderProfit(
    {
      paymentMethod: args.paymentMethod,
      total: args.totals.total,
      shippingCost: args.shippingCost,
      items: args.items,
    },
    { mpFeePct: config.listPrice.mpFeePct, smDropshipFee: config.smDropshipFeePerOrder },
  );
  if (profit == null) return false; // sin costo conocido no se puede asegurar el piso
  const goods = args.totals.total - args.totals.shippingCharged;
  return profit * 100 >= goods * minPct;
}

/**
 * - `applied`: bienvenida aplicada.
 * - `blocked`: le correspondía (transferencia, cuenta sin compras) pero el pedido quedaría bajo
 *   el piso de ganancia.
 * - `null`: no corresponde.
 */
export type WelcomeState = "applied" | "blocked" | null;

/** Totales del pedido con la bienvenida si corresponde y el pedido la banca. */
export function applyWelcome(args: {
  eligible: boolean;
  lines: (CartLine & { unitCost: number | null })[];
  paymentMethod: PaymentMethod;
  shippingCharged: number;
  shippingCost: number;
}): { totals: OrderTotals; welcome: WelcomeState } {
  const plain = orderTotals(args);
  if (!args.eligible || args.paymentMethod !== "TRANSFER") return { totals: plain, welcome: null };
  const totals = orderTotals({ ...args, discountPct: config.club.welcomeDiscountPct });
  const ok = meetsMarginFloor({
    paymentMethod: args.paymentMethod,
    totals,
    shippingCost: args.shippingCost,
    items: args.lines.map((l) => ({ quantity: l.quantity, unitCost: l.unitCost })),
  });
  return ok ? { totals, welcome: "applied" } : { totals: plain, welcome: "blocked" };
}

/** Texto del descuento en resúmenes, pedidos y emails. */
export const WELCOME_LABEL = `Bienvenida Club Tésera ${config.club.welcomeDiscountPct}% OFF`;
