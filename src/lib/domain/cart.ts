import { config, type Zone } from "../config";
import type { ProductLike } from "./availability";

/**
 * Armado del carrito: todo sale por dropship de SM en una sola entrega (Brai, 08/12). Una línea
 * entra si la oferta DROPSHIP cubre la cantidad; si no, queda como no disponible (no se parte).
 *
 * El stock de SM no es el real (tope 20, docs/04): se usa como límite conservador.
 */

export type CartInputLine = { productId: string; quantity: number; product: ProductLike };

export type PlannedItem = { productId: string; quantity: number; source: "DROPSHIP" };

export type CartPlan = {
  /** Una entrada por producto. Cada una es un OrderItem. */
  items: PlannedItem[];
  /** Plazo de la entrega según la zona. */
  delivery: string;
  /** Unidades que no se pueden vender (no entran al pedido). */
  unavailable: { productId: string; quantity: number }[];
};

function dropshipStock(p: ProductLike): number {
  return Math.max(0, ...p.offers.filter((o) => o.mode === "DROPSHIP").map((o) => o.stock));
}

/**
 * Cuántas unidades de un producto se pueden pedir: el stock DROPSHIP de SM, con el tope por línea
 * del carrito. Lo usa el "−  n  +" de la tarjeta para no ofrecer más de lo que se puede vender.
 */
export function maxSellable(p: ProductLike, cap: number): number {
  return Math.min(cap, dropshipStock(p));
}

export function planCart(lines: CartInputLine[], zone: Zone): CartPlan {
  const items: PlannedItem[] = [];
  const unavailable: CartPlan["unavailable"] = [];

  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error(`Cantidad inválida para ${line.productId}: ${line.quantity}`);
    }
    if (dropshipStock(line.product) >= line.quantity) {
      items.push({ productId: line.productId, quantity: line.quantity, source: "DROPSHIP" });
    } else {
      unavailable.push({ productId: line.productId, quantity: line.quantity });
    }
  }

  const delivery = zone === "AMBA" ? config.delivery.AMBA : config.delivery.INTERIOR;
  return { items, delivery, unavailable };
}

/**
 * Subtotal A LISTA sobre el que se mide el envío gratis (docs/02, Tienda-Carrito): todo lo que se
 * puede vender. Las unidades no disponibles no cuentan.
 */
export function freeShippingBase(plan: CartPlan, listPrice: (productId: string) => number): number {
  return plan.items.reduce((acc, i) => acc + listPrice(i.productId) * i.quantity, 0);
}
