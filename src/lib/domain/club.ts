import { config } from "../config";
import {
  type CartLine,
  type OrderTotals,
  orderProfit,
  orderTotals,
  transferDiscount,
} from "./pricing";

/**
 * Club Tésera (Brai, 09/12): beneficio de bienvenida en la primera compra de una cuenta.
 * - Pagando con Mercado Pago: 10 % OFF (`config.club.welcomeDiscountPct`).
 * - Pagando por transferencia: el 10 % de siempre + envío gratis (la tienda absorbe el envío).
 * No es acumulable: nunca se suman dos descuentos. Y solo se aplica si el pedido sigue dejando al
 * menos `config.minDropshipMarginPct` de ganancia sobre lo cobrado por productos. Puro.
 */

export type Benefit = "WELCOME_DISCOUNT" | "WELCOME_FREE_SHIPPING";
export type PaymentMethod = "MP" | "TRANSFER";

/** Estados que cuentan como compra hecha (la bienvenida es para la primera). */
const BOUGHT = new Set(["PAID", "FULFILLING", "SHIPPED", "DELIVERED"]);

/**
 * ¿Le corresponde la bienvenida? Cuenta con email verificado y sin compras previas (por la cuenta,
 * su email o su teléfono) ni otro pedido pendiente que ya la use.
 */
export function welcomeEligible(args: {
  emailVerified: boolean;
  previousOrders: { status: string; benefit: Benefit | null }[];
}): boolean {
  if (!args.emailVerified) return false;
  return !args.previousOrders.some(
    (o) => BOUGHT.has(o.status) || (o.status === "PENDING_PAYMENT" && o.benefit !== null),
  );
}

export function welcomeBenefitFor(method: PaymentMethod): Benefit {
  return method === "MP" ? "WELCOME_DISCOUNT" : "WELCOME_FREE_SHIPPING";
}

/** Totales con un beneficio aplicado (sin chequear el piso de margen). */
export function totalsWithBenefit(args: {
  lines: CartLine[];
  paymentMethod: PaymentMethod;
  shippingCharged: number;
  benefit: Benefit;
}): OrderTotals {
  if (args.benefit === "WELCOME_FREE_SHIPPING") {
    return orderTotals({ ...args, shippingCharged: 0 });
  }
  const base = orderTotals({ ...args, paymentMethod: "MP" });
  const discount = transferDiscount(base.subtotal, config.club.welcomeDiscountPct);
  return { ...base, discount, total: base.subtotal - discount + base.shippingCharged };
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

export type WelcomeResult =
  | { benefit: Benefit; totals: OrderTotals }
  /** `blocked`: le correspondía pero el pedido quedaría bajo el piso (o no suma nada). */
  | { benefit: null; totals: OrderTotals; blocked: boolean };

/**
 * Totales del pedido para un cliente: con la bienvenida si le corresponde y el pedido la banca;
 * si no, los de siempre. Envío gratis con transferencia no suma nada si el envío ya era gratis.
 */
export function applyWelcome(args: {
  eligible: boolean;
  lines: (CartLine & { unitCost: number | null })[];
  paymentMethod: PaymentMethod;
  shippingCharged: number;
  shippingCost: number;
}): WelcomeResult {
  const plain = orderTotals(args);
  if (!args.eligible) return { benefit: null, totals: plain, blocked: false };
  const benefit = welcomeBenefitFor(args.paymentMethod);
  if (benefit === "WELCOME_FREE_SHIPPING" && args.shippingCharged === 0) {
    return { benefit: null, totals: plain, blocked: true };
  }
  const totals = totalsWithBenefit({ ...args, benefit });
  const ok = meetsMarginFloor({
    paymentMethod: args.paymentMethod,
    totals,
    shippingCost: args.shippingCost,
    items: args.lines.map((l) => ({ quantity: l.quantity, unitCost: l.unitCost })),
  });
  return ok ? { benefit, totals } : { benefit: null, totals: plain, blocked: true };
}

/** Texto del beneficio para la UI (nunca se presenta como recargo para los demás). */
export function benefitLabel(b: Benefit): string {
  return b === "WELCOME_DISCOUNT"
    ? `Bienvenida al Club Tésera: ${config.club.welcomeDiscountPct}% OFF`
    : "Bienvenida al Club Tésera: envío gratis";
}
