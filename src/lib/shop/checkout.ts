import { z } from "zod";
import type { CatalogProduct } from "../catalog/queries";
import { type CartPlan, planCart } from "../domain/cart";
import { config } from "../config";
import { applyWelcome, type WelcomeState } from "../domain/club";
import type { FreeThresholds } from "../domain/free-shipping";
import {
  freeShippingStatus,
  listSubtotal,
  minOrderRemaining,
  type OrderTotals,
} from "../domain/pricing";
import { quotedShippingChoices } from "../domain/shipping";
import { formatMoney, pluralize } from "./format";
import { type CartCookie, type ShopZone } from "./session";

/**
 * Checkout: arma el pedido a partir del carrito, la zona y la cotización de SM (todo es dropship).
 * Pura. La usan la página (para mostrar) y `createOrder` (para recalcular TODO en el servidor:
 * nunca se confía en precios ni envíos que vengan del navegador).
 */

// ── Formulario ────────────────────────────────────────

const text = (max: number) => z.string().trim().max(max);
const required = (max: number, msg: string) => text(max).min(1, msg);

export const checkoutFormSchema = z.object({
  name: required(120, "Escribí tu nombre y apellido."),
  email: z.string().trim().toLowerCase().max(160).email("Revisá el email."),
  phone: text(30).regex(
    /^[\d\s()+-]{8,30}$/,
    "Revisá el teléfono: solo números, con característica.",
  ),
  locality: required(80, "Escribí la localidad."),
  provinceId: z.coerce.number().int().positive().optional(),
  province: required(60, "Elegí la provincia."),
  street: required(120, "Escribí la calle."),
  number: required(12, "Escribí el número (o «S/N»)."),
  floor: text(40).optional(),
  notes: text(200).optional(),
});
export type CheckoutForm = z.infer<typeof checkoutFormSchema>;

export const paymentMethodSchema = z.enum(["MP", "TRANSFER"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

// ── Envío ─────────────────────────────────────────────

/** Opción de envío cotizada por SM (ver `sm/quote.ts`), sin importar el módulo de servidor. */
export type QuotedOption = {
  code: string;
  label: string;
  toAgency: boolean;
  price: number;
  minDays: number;
  maxDays: number;
};

export type ShippingChoice = {
  code: string;
  label: string;
  detail: string;
  /** Lo que paga el cliente. */
  charged: number;
  /** Lo que paga la tienda (SM). */
  cost: number;
  toAgency: boolean;
};

export type CheckoutLine = {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  source: "DROPSHIP";
};

export type CheckoutPlan = {
  zone: ShopZone;
  plan: CartPlan;
  lines: CheckoutLine[];
  subtotal: number;
  /** Productos del carrito que no entran en el pedido (sin stock para despachar). */
  leftOut: string[];
  freeShipping: boolean;
  choices: ShippingChoice[];
};

function days(min: number, max: number) {
  return min === max ? pluralize(min, "día hábil", "días hábiles") : `${min} a ${max} días hábiles`;
}

/** Nombre al cliente: se elige por `code` (el nombre de SM puede cambiar, docs/04). */
export function shippingLabel(code: string, fallback = "Envío a domicilio"): string {
  if (code === "moova-flex") return "Envío rápido a domicilio";
  if (code.endsWith("-suc")) return "Retiro en sucursal de Correo";
  if (code.startsWith("ca-ep")) return "Correo Expreso a domicilio";
  if (code.startsWith("ca-cp")) return "Correo a domicilio";
  return fallback;
}

function quotedLabel(o: QuotedOption): string {
  return shippingLabel(o.code, o.label);
}

export function buildCheckout(
  cart: CartCookie,
  products: CatalogProduct[],
  zone: ShopZone,
  quoted: QuotedOption[] = [],
  thresholds: FreeThresholds = config.freeShipping,
): CheckoutPlan {
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines = cart.lines.filter((l) => byId.has(l.id));
  const plan = planCart(
    lines.map((l) => ({
      productId: l.id,
      quantity: l.qty,
      product: byId.get(l.id)!.availabilityInput,
    })),
    zone.zone,
  );
  const checkoutLines = plan.items.map((i) => ({
    productId: i.productId,
    name: byId.get(i.productId)!.name,
    quantity: i.quantity,
    unitPrice: byId.get(i.productId)!.price,
    source: i.source,
  }));
  const subtotal = listSubtotal(checkoutLines);
  const freeShipping = freeShippingStatus(subtotal, zone.zone, zone.cp, thresholds).isFree;
  const choices = quotedShippingChoices(quoted, freeShipping).map((o) => ({
    code: o.code,
    label: quotedLabel(o),
    detail:
      (o.toAgency
        ? `Retirás con tu DNI. ${days(o.minDays, o.maxDays)}.`
        : `${days(o.minDays, o.maxDays)}.`) +
      (freeShipping && o.charged > 0 ? " Con tu envío gratis, pagás solo la diferencia." : ""),
    charged: o.charged,
    cost: o.cost,
    toAgency: o.toAgency,
  }));

  return {
    zone,
    plan,
    lines: checkoutLines,
    subtotal,
    leftOut: plan.unavailable.map((u) => byId.get(u.productId)!.name),
    freeShipping,
    choices,
  };
}

/** Mensaje si el pedido no llega a la compra mínima; `null` si llega. */
export function minOrderError(c: Pick<CheckoutPlan, "subtotal">): string | null {
  const remaining = minOrderRemaining(c.subtotal);
  return remaining > 0
    ? `La compra mínima es de ${formatMoney(config.minOrderSubtotal)}. Te faltan ${formatMoney(remaining)}.`
    : null;
}

/** ¿Falta cotizar con SM? (con productos). */
export function needsQuote(c: Pick<CheckoutPlan, "lines">): boolean {
  return c.lines.length > 0;
}

export type CheckoutTotals = OrderTotals & {
  shippingCost: number;
  choice: ShippingChoice;
  /** Bienvenida del Club Tésera (`domain/club.ts`). */
  welcome: WelcomeState;
};

/** Cliente con cuenta: si le toca la bienvenida y el costo de cada producto (para el piso). */
export type ClubContext = { eligible: boolean; costs: Map<string, number | null> };

/**
 * Totales para una opción de envío y un medio de pago. `null` si la opción no existe. Mismo precio
 * con cualquier medio; con `club`, la bienvenida si corresponde y el pedido la banca.
 */
export function checkoutTotals(
  c: CheckoutPlan,
  shippingCode: string,
  method: PaymentMethod,
  club?: ClubContext,
): CheckoutTotals | null {
  const choice = c.choices.find((o) => o.code === shippingCode);
  if (!choice || c.lines.length === 0) return null;
  const { totals, welcome } = applyWelcome({
    eligible: club?.eligible ?? false,
    lines: c.lines.map((l) => ({ ...l, unitCost: club?.costs.get(l.productId) ?? null })),
    paymentMethod: method,
    shippingCharged: choice.charged,
    shippingCost: choice.cost,
  });
  return { ...totals, shippingCost: choice.cost, choice, welcome };
}

/** Para la UI: lo que entra en el envío, "Nombre × cantidad". */
export function shipmentLines(c: CheckoutPlan): string[] {
  return c.lines.map((l) => `${l.name} × ${l.quantity}`);
}
