import { config, type Zone } from "../config";
import type { FreeThresholds } from "./free-shipping";
import { freeShippingKey } from "./zone";

/** Único lugar donde se redondea dinero. Siempre pesos enteros. */
const round = (n: number) => Math.round(n);

/** Margen (%) de un producto: el propio, si no el de su categoría, si no el general. */
export function marginPctFor(
  category: string,
  own: number | null = null,
  rules: {
    defaultMarginPct: number;
    marginPctByCategory: Record<string, number>;
  } = config.listPrice,
): number {
  return own ?? rules.marginPctByCategory[category] ?? rules.defaultMarginPct;
}

/** Precio de lista a partir del costo del proveedor: costo × (1 + margen) × (1 + comisión MP). */
export function listPriceFromCost(
  cost: number,
  marginPct: number,
  mpFeePct: number = config.listPrice.mpFeePct,
): number {
  return round(cost * (1 + marginPct / 100) * (1 + mpFeePct / 100));
}

/**
 * Precio "amigable" (Brai, 18/12): el número terminado en 90 más cercano (7.514 → 7.490,
 * 7.560 → 7.590, 149.135 → 149.090). Nunca menos de 90.
 */
export function friendlyPrice(amount: number): number {
  return Math.max(90, round((amount - 90) / 100) * 100 + 90);
}

/**
 * Precio de lista de un producto de SM (Brai, 18/12): el precio público sugerido de SM, salvo que
 * el margen dé más (costo alto), redondeado con `friendlyPrice`. Sin sugerido, el del margen.
 * La comisión de MP sale de adentro del sugerido (el costo de SM ronda el 40–55 % del sugerido).
 */
export function smListPrice(cost: number, marginPct: number, suggested: number | null): number {
  return friendlyPrice(Math.max(listPriceFromCost(cost, marginPct), suggested ?? 0));
}

/**
 * Descuento en pesos de un `pct` % sobre un subtotal a lista. Desde el 11/12 no hay descuento
 * general por transferencia: solo la bienvenida del Club Tésera (`domain/club.ts`).
 */
export function percentOff(subtotalList: number, pct: number): number {
  return subtotalList - round(subtotalList * (1 - pct / 100));
}

export type DropshipLine = { listPrice: number; costoCliente: number; quantity: number };

/** Costo de un pedido dropship: Σ costoCliente×cant + cargo de acondicionamiento POR PEDIDO (el envío va aparte). */
export function dropshipOrderCost(
  lines: DropshipLine[],
  fee = config.smDropshipFeePerOrder,
): number {
  return lines.reduce((acc, l) => acc + l.costoCliente * l.quantity, 0) + fee;
}

/**
 * Margen de un pedido dropship (pesos) y su % sobre el subtotal de lista.
 * `mpFeePct`: comisión efectiva de MP que absorbe la tienda (el +5 % de la lista la cubre; ver docs/05).
 * No incluye envío absorbido ni el abono mensual.
 */
export function dropshipOrderMargin(lines: DropshipLine[], mpFeePct = 5) {
  const revenue = lines.reduce((acc, l) => acc + l.listPrice * l.quantity, 0);
  const cost = dropshipOrderCost(lines);
  const mpFee = round((revenue * mpFeePct) / 100);
  const margin = revenue - cost - mpFee;
  return { revenue, cost, mpFee, margin, marginPct: revenue > 0 ? (margin / revenue) * 100 : 0 };
}

export type CartLine = { unitPrice: number; quantity: number };

/** Subtotal a PRECIO DE LISTA (base del envío gratis y del descuento). */
export function listSubtotal(lines: CartLine[]): number {
  return lines.reduce((acc, l) => acc + l.unitPrice * l.quantity, 0);
}

/** Compra mínima: cuánto falta (0 si llega). Sobre lista, antes del descuento y sin envío. */
export function minOrderRemaining(
  subtotalList: number,
  min: number = config.minOrderSubtotal,
): number {
  return Math.max(0, min - subtotalList);
}

export type ShippingQuote = {
  threshold: number | null;
  remaining: number | null; // cuánto falta para envío gratis (null si la zona no tiene)
  isFree: boolean;
};

/** Estado de la barra de envío gratis. El umbral se calcula sobre lista, antes del descuento. */
export function freeShippingStatus(
  subtotalList: number,
  zone: Zone,
  cp: string,
  thresholds: FreeThresholds = config.freeShipping,
): ShippingQuote {
  const threshold = thresholds[freeShippingKey(zone, cp)];
  if (threshold === null) return { threshold: null, remaining: null, isFree: false };
  return {
    threshold,
    remaining: Math.max(0, threshold - subtotalList),
    isFree: subtotalList >= threshold,
  };
}

export type OrderTotals = {
  subtotal: number;
  discount: number;
  shippingCharged: number;
  total: number;
};

/**
 * Totales del pedido. `shippingCharged` ya viene calculado (`domain/shipping.ts`): lo que paga el
 * cliente por el envío. Mismo precio con cualquier medio de pago; `discountPct` (la bienvenida del
 * club) se aplica solo a los productos, nunca al envío.
 */
export function orderTotals(args: {
  lines: CartLine[];
  shippingCharged: number;
  discountPct?: number;
}): OrderTotals {
  const subtotal = listSubtotal(args.lines);
  const discount = args.discountPct ? percentOff(subtotal, args.discountPct) : 0;
  return {
    subtotal,
    discount,
    shippingCharged: args.shippingCharged,
    total: subtotal - discount + args.shippingCharged,
  };
}

/**
 * Prorratea un costo (ej. envío del pedido semanal) entre líneas, proporcional a su valor
 * (docs/12: "parte del envío prorrateada por valor"). Reparte por resto mayor para que la suma
 * dé exactamente `total` en pesos enteros. Si todas las líneas valen 0, reparte por cantidad.
 */
export function allocateByValue(
  lines: { value: number; quantity: number }[],
  total: number,
): number[] {
  if (lines.length === 0) return [];
  if (!Number.isInteger(total) || total < 0) throw new Error(`Total inválido: ${total}`);
  const totalValue = lines.reduce((a, l) => a + l.value, 0);
  const weights = totalValue > 0 ? lines.map((l) => l.value) : lines.map((l) => l.quantity);
  const weightSum = weights.reduce((a, w) => a + w, 0);
  if (weightSum <= 0) throw new Error("No hay base para prorratear");
  const exact = weights.map((w) => (total * w) / weightSum);
  const floors = exact.map(Math.floor);
  let rest = total - floors.reduce((a, f) => a + f, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (rest === 0) break;
    floors[i] += 1;
    rest -= 1;
  }
  return floors;
}

/** Costo unitario de una línea de compra = costo neto + su parte del envío / cantidad. */
export function unitCostWithShipping(
  netUnitCost: number,
  shippingShare: number,
  quantity: number,
): number {
  if (!Number.isInteger(quantity) || quantity <= 0)
    throw new Error(`Cantidad inválida: ${quantity}`);
  return round(netUnitCost + shippingShare / quantity);
}

/** Pasa un monto con decimales (ej. `costoCliente: 18742.50` de SM) a pesos enteros. */
export function toPesos(amount: number): number {
  return round(amount);
}

/** `pct` % de un monto, redondeado a pesos (liquidación, comisiones). */
export function percentOf(amount: number, pct: number): number {
  return round((amount * pct) / 100);
}

/**
 * Costo por unidad de cada línea de una compra con el flete repartido por valor (docs/12).
 * `netUnitCost` es lo que se pagó por unidad (con decimales de SM); el flete se suma a cada
 * línea según lo que pesa en la compra. Siempre parte del costo neto: recalcular no acumula.
 */
export function restockUnitCosts(
  lines: { netUnitCost: number; quantity: number }[],
  shipping: number,
): number[] {
  const shares = allocateByValue(
    lines.map((l) => ({ value: l.netUnitCost * l.quantity, quantity: l.quantity })),
    shipping,
  );
  return lines.map((l, i) => unitCostWithShipping(l.netUnitCost, shares[i], l.quantity));
}

export type ProfitInput = {
  paymentMethod: "MP" | "TRANSFER";
  total: number;
  shippingCost: number;
  items: { quantity: number; unitCost: number | null }[];
};

/**
 * Ganancia estimada de un pedido: total cobrado − comisión de MP (si pagó con MP) − costo de la
 * mercadería − envío que nos cobran − cargo de SM por pedido dropship. Sin costo conocido → null.
 */
export function orderProfit(
  o: ProfitInput,
  fees: { mpFeePct: number; smDropshipFee: number },
): number | null {
  let goods = 0;
  for (const i of o.items) {
    if (i.unitCost == null) return null;
    goods += i.quantity * i.unitCost;
  }
  const mp = o.paymentMethod === "MP" ? Math.round((o.total * fees.mpFeePct) / 100) : 0;
  const sm = o.items.length ? fees.smDropshipFee : 0; // todo sale por dropship de SM
  return o.total - mp - goods - o.shippingCost - sm;
}
