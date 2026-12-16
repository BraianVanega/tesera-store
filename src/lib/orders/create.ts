import { Prisma, type PrismaClient } from "@prisma/client";
import { isWelcomeEligible, saveFromCheckout, type SessionCustomer } from "../account/service";
import { listPublishedByIds } from "../catalog/queries";
import { config } from "../config";
import {
  buildCheckout,
  checkoutTotals,
  minOrderError,
  type CheckoutForm,
  type PaymentMethod,
  type QuotedOption,
} from "../shop/checkout";
import { loadFreeThresholds } from "../shop/free-shipping-store";
import type { CartCookie, ShopZone } from "../shop/session";
import { loadSmRecipes } from "../sm/recipes";
import { orderCode, trackingToken } from "./code";

/**
 * Crea el pedido `PENDING_PAYMENT` (docs/03, docs/05). Recalcula TODO en el servidor: productos
 * frescos, disponibilidad, precios de la base y envío de la cotización de checkout. Del navegador
 * solo se toman los datos de entrega, la opción de envío (`code`) y el medio de pago.
 *
 * Todo es dropship (Brai, 08/12): no hay stock propio que reservar. El despacho a SM se dispara
 * recién en `PAID` (`markPaid`).
 */

export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutError";
  }
}

export type CreateOrderInput = {
  cart: CartCookie;
  zone: ShopZone;
  form: CheckoutForm;
  method: PaymentMethod;
  shippingCode: string;
  /** Cotización de CHECKOUT (con calle y número). Obligatoria. */
  quote?: { quoteId: string | null; options: QuotedOption[]; agencyId?: string };
  /** Cliente del Club Tésera con sesión (opcional): vincula el pedido y evalúa la bienvenida. */
  customer?: SessionCustomer | null;
  /** Guardar los datos de entrega en la cuenta. */
  saveToAccount?: boolean;
  now?: Date;
};

export type CreatedOrder = {
  id: string;
  code: string;
  trackingToken: string;
  total: number;
  method: PaymentMethod;
  paymentDueAt: Date;
};

export function paymentDueAt(method: PaymentMethod, now: Date): Date {
  const hours = method === "TRANSFER" ? config.transferHoldHours : config.mpHoldHours;
  return new Date(now.getTime() + hours * 3_600_000);
}

export async function createOrder(
  db: PrismaClient,
  input: CreateOrderInput,
): Promise<CreatedOrder> {
  const now = input.now ?? new Date();
  const products = await listPublishedByIds(
    db,
    input.cart.lines.map((l) => l.id),
  );
  // Envío gratis con los montos vigentes de la base (nunca lo que mostró el navegador).
  const checkout = buildCheckout(
    input.cart,
    products,
    input.zone,
    input.quote?.options ?? [],
    await loadFreeThresholds(db),
  );
  if (checkout.lines.length === 0) {
    throw new CheckoutError("Tu pedido quedó vacío: los productos ya no están disponibles.");
  }
  const belowMin = minOrderError(checkout);
  if (belowMin) throw new CheckoutError(belowMin);
  // Costo al momento (para la liquidación y el piso de la bienvenida): el de la oferta DROPSHIP
  // de SM (combo: sus partes).
  const { costs } = await loadSmRecipes(
    db,
    checkout.lines.map((l) => l.productId),
  );
  const cost = (productId: string) => costs.get(productId) ?? null;
  const f = input.form;
  const customer = input.customer ?? null;
  const eligible = customer
    ? await isWelcomeEligible(db, customer, { email: f.email, phone: f.phone })
    : false;

  const totals = checkoutTotals(
    checkout,
    input.shippingCode,
    input.method,
    customer ? { eligible, costs } : undefined,
  );
  if (!totals) throw new CheckoutError("Elegí una opción de envío.");

  const quote = input.quote;
  if (!quote?.quoteId) {
    throw new CheckoutError("No pudimos confirmar el envío. Probá de nuevo en un momento.");
  }
  if (totals.choice.toAgency && !quote.agencyId) {
    throw new CheckoutError("Elegí la sucursal donde vas a retirar.");
  }

  const due = paymentDueAt(input.method, now);

  const pending = await db.order.count({
    where: {
      status: "PENDING_PAYMENT",
      createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) },
      OR: [{ customerEmail: f.email }, { customerPhone: f.phone }],
    },
  });
  if (pending >= config.maxPendingOrdersPerContact) {
    throw new CheckoutError(
      "Ya tenés pedidos esperando el pago. Pagá alguno o esperá a que venzan para hacer otro.",
    );
  }

  for (let attempt = 0; ; attempt++) {
    const code = orderCode();
    const token = trackingToken();
    try {
      const order = await db.order.create({
        data: {
          code,
          trackingToken: token,
          paymentMethod: input.method,
          status: "PENDING_PAYMENT",
          zone: input.zone.zone,
          subtotal: totals.subtotal,
          discount: totals.discount,
          shippingCharged: totals.shippingCharged,
          shippingCost: totals.shippingCost,
          total: totals.total,
          paymentDueAt: due,
          customerName: f.name,
          customerPhone: f.phone,
          customerEmail: f.email,
          street: f.street,
          streetNumber: f.number,
          floor: f.floor || null,
          locality: f.locality,
          postalCode: input.zone.cp,
          provinceId: f.provinceId ?? null,
          province: f.province,
          deliveryNotes: f.notes || null,
          shippingCode: input.shippingCode,
          quoteId: quote.quoteId,
          agencyId: quote.agencyId ?? null,
          customerId: customer?.id ?? null,
          items: {
            create: checkout.lines.map((l) => ({
              productId: l.productId,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              source: l.source,
              unitCost: cost(l.productId),
            })),
          },
        },
        select: { id: true },
      });
      if (customer && input.saveToAccount) {
        await saveFromCheckout(db, customer.id, f, input.zone.cp);
      }
      return {
        id: order.id,
        code,
        trackingToken: token,
        total: totals.total,
        method: input.method,
        paymentDueAt: due,
      };
    } catch (e) {
      // Choque de código (improbable): se reintenta con otro.
      if (attempt < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        continue;
      }
      throw e;
    }
  }
}
