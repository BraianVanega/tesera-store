import type { CatalogProduct } from "../catalog/queries";
import { freeShippingBase, planCart } from "../domain/cart";
import { freeShippingStatus, listSubtotal, transferDiscount } from "../domain/pricing";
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
  freeShipping:
    | { kind: "bar"; text: string; note: string; base: number; threshold: number; pct: number }
    | { kind: "none"; text: string };
  subtotal: string;
  discount: string;
  totalTransfer: string;
  totalList: string;
  canCheckout: boolean;
};

export function buildCartView(
  cart: CartCookie,
  products: CatalogProduct[],
  zone: ShopZone,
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
  const discount = transferDiscount(subtotal);

  return {
    units: lines.reduce((a, l) => a + l.qty, 0),
    delivery: plan.delivery,
    items,
    unavailable: plan.unavailable.map((u) => ({
      product: byId.get(u.productId)!,
      quantity: u.quantity,
    })),
    freeShipping: freeShippingView(freeShippingBase(plan, price), zone),
    subtotal: formatMoney(subtotal),
    discount: formatMoney(discount),
    totalTransfer: formatMoney(subtotal - discount),
    totalList: formatMoney(subtotal),
    canCheckout: plan.items.length > 0,
  };
}

function freeShippingView(base: number, zone: ShopZone): CartView["freeShipping"] {
  const s = freeShippingStatus(base, zone.zone, zone.cp);
  if (s.threshold === null) {
    return {
      kind: "none",
      text: "El envío lo pagás según la cotización para tu CP. Lo ves antes de pagar.",
    };
  }
  return {
    kind: "bar",
    text: s.isFree
      ? "¡Listo! Tu pedido tiene envío gratis"
      : `Te faltan ${formatMoney(s.remaining!)} para el envío gratis`,
    note: `Envío gratis desde ${formatMoney(s.threshold)} en ${zoneLabel(zone)}. Se calcula sobre el precio de lista.`,
    base: Math.min(base, s.threshold),
    threshold: s.threshold,
    pct: Math.min(100, Math.round((base / s.threshold) * 100)),
  };
}
