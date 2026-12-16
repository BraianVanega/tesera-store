import type { CatalogProduct } from "../catalog/queries";
import { freeShippingBase, planCart } from "../domain/cart";
import { config } from "../config";
import { type FreeThresholds, freeShippingProgress } from "../domain/free-shipping";
import { freeShippingStatus, listSubtotal, minOrderRemaining } from "../domain/pricing";
import { formatMoney } from "./format";
import { type CartCookie, MAX_LINE_QTY, type ShopZone, zoneLabel } from "./session";

/**
 * Vista del carrito: una sola entrega por dropship, unidades no disponibles, barra de envío
 * gratis y totales a partir del dominio (planCart, pricing). Pura: la página solo la renderiza.
 */

export type CartItemView = {
  product: CatalogProduct;
  quantity: number;
  canAdd: boolean;
  lineTotal: string;
  unitPrice: string;
};

export type CartView = {
  units: number;
  /** Plazo de la entrega según la zona ("Llega en 24 h", "Envío a todo el país"). */
  delivery: string;
  items: CartItemView[];
  unavailable: { product: CatalogProduct; quantity: number }[];
  freeShipping: FreeShippingView;
  /** Base del envío gratis (precio de lista de lo que entra en el pedido). */
  listBase: number;
  subtotal: string;
  /** Si no llega a la compra mínima: cuánto falta y por qué. */
  minOrder: { text: string; note: string } | null;
  canCheckout: boolean;
};

/** Barra del antifaz: cuánto falta para el envío gratis en la zona. */
export type FreeShippingView =
  | {
      kind: "bar";
      text: string;
      note: string;
      base: number;
      threshold: number;
      pct: number;
      remaining: number;
      isFree: boolean;
    }
  | { kind: "none"; text: string };

export function buildCartView(
  cart: CartCookie,
  products: CatalogProduct[],
  zone: ShopZone,
  thresholds: FreeThresholds = config.freeShipping,
): CartView {
  const byId = new Map(products.map((p) => [p.id, p]));
  // Lo que ya no está publicado se descarta en silencio.
  const lines = cart.lines.filter((l) => byId.has(l.id));
  const plan = planCart(
    lines.map((l) => ({
      productId: l.id,
      quantity: l.qty,
      product: byId.get(l.id)!.availabilityInput,
    })),
    zone.zone,
  );
  const price = (id: string) => byId.get(id)!.price;

  const items = plan.items.map((it) => {
    const p = byId.get(it.productId)!;
    return {
      product: p,
      quantity: it.quantity,
      canAdd: it.quantity < MAX_LINE_QTY,
      lineTotal: formatMoney(p.price * it.quantity),
      unitPrice: formatMoney(p.price),
    };
  });

  const sellable = plan.items.map((i) => ({ unitPrice: price(i.productId), quantity: i.quantity }));
  const subtotal = listSubtotal(sellable);
  const missing = items.length > 0 ? minOrderRemaining(subtotal) : 0;

  return {
    units: lines.reduce((a, l) => a + l.qty, 0),
    delivery: plan.delivery,
    items,
    unavailable: plan.unavailable.map((u) => ({
      product: byId.get(u.productId)!,
      quantity: u.quantity,
    })),
    freeShipping: freeShippingView(freeShippingBase(plan, price), zone, thresholds),
    listBase: freeShippingBase(plan, price),
    subtotal: formatMoney(subtotal),
    minOrder:
      missing > 0
        ? {
            text: `Te faltan ${formatMoney(missing)} para la compra mínima`,
            note: `La compra mínima es de ${formatMoney(config.minOrderSubtotal)}, sin contar el envío.`,
          }
        : null,
    canCheckout: plan.items.length > 0 && missing === 0,
  };
}

export function freeShippingView(
  base: number,
  zone: ShopZone,
  thresholds: FreeThresholds,
): FreeShippingView {
  const s = freeShippingStatus(base, zone.zone, zone.cp, thresholds);
  if (s.threshold === null) {
    return {
      kind: "none",
      text: "El envío lo pagás según la cotización para tu CP. Lo ves antes de pagar.",
    };
  }
  const p = freeShippingProgress(base, s.threshold);
  return {
    kind: "bar",
    text: p.isFree
      ? "¡Listo! Tu pedido tiene envío gratis"
      : `Te faltan ${formatMoney(p.remaining)} para el envío gratis`,
    note: `Envío gratis desde ${formatMoney(s.threshold)} en ${zoneWhere(zone)}. Se calcula sobre el precio de lista.`,
    base: Math.min(base, s.threshold),
    threshold: s.threshold,
    pct: p.pct,
    remaining: p.remaining,
    isFree: p.isFree,
  };
}

/** "CABA", "GBA" o "el resto del país" (para textos: "en …"). */
export function zoneWhere(zone: ShopZone): string {
  const label = zoneLabel(zone);
  return label === "Interior" ? "el resto del país" : label;
}
