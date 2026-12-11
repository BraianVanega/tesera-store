import { z } from "zod";

/**
 * Envío gratis por zona, calculado (Brai, 11/12). Puro, pesos enteros.
 *
 * El monto de cada zona es el mínimo pedido que, pagando la tienda el envío más barato y el cargo
 * de SM, deja al menos `floorPct` de ganancia con el margen típico del catálogo:
 *
 *   monto = (cargo SM + envío) / (margen − piso)   → redondeado hacia arriba a `roundTo`.
 *
 * Se recalcula solo (sync diario y panel), así sigue a las listas de precio y tarifas nuevas.
 */

export const FREE_SHIPPING_KEYS = ["CABA", "GBA", "INTERIOR"] as const;
export type FreeShippingKey = (typeof FREE_SHIPPING_KEYS)[number];
export type FreeThresholds = Record<FreeShippingKey, number | null>;

export type FreeShippingRecord = {
  thresholds: FreeThresholds;
  /** Margen típico usado (%, un decimal). */
  marginPct: number | null;
  /** Envío más barato usado por zona (pesos). */
  costs: Record<FreeShippingKey, number | null>;
  computedAt: string;
};

const amount = z.number().int().positive().nullable();
export const freeShippingRecordSchema = z.object({
  thresholds: z.object({ CABA: amount, GBA: amount, INTERIOR: amount }),
  marginPct: z.number().nullable(),
  costs: z.object({ CABA: amount, GBA: amount, INTERIOR: amount }),
  computedAt: z.string(),
});

/** Lee lo guardado; `null` si falta o no es válido (la tienda usa entonces el respaldo de config). */
export function parseFreeShippingRecord(raw: string | null | undefined): FreeShippingRecord | null {
  if (!raw) return null;
  try {
    const r = freeShippingRecordSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/**
 * Margen típico del catálogo (%): mediana de lo que queda de cada precio después de la comisión
 * de MP y del costo de SM. Se toma el peor caso (pago con MP). `null` sin productos.
 */
export function catalogMarginPct(
  products: { price: number; cost: number }[],
  mpFeePct: number,
): number | null {
  const margins = products
    .filter((p) => p.price > 0)
    .map((p) => (p.price / (1 + mpFeePct / 100) - p.cost) / p.price)
    .sort((a, b) => a - b);
  if (margins.length === 0) return null;
  const mid = Math.floor(margins.length / 2);
  const median = margins.length % 2 ? margins[mid]! : (margins[mid - 1]! + margins[mid]!) / 2;
  return Math.round(median * 1000) / 10;
}

/** Monto de envío gratis para un costo de envío; `null` si el margen no alcanza el piso. */
export function thresholdFor(args: {
  shippingCost: number;
  feePerOrder: number;
  marginPct: number;
  floorPct: number;
  roundTo: number;
}): number | null {
  const room = (args.marginPct - args.floorPct) / 100;
  if (room <= 0) return null;
  const raw = (args.feePerOrder + args.shippingCost) / room;
  return Math.ceil(raw / args.roundTo) * args.roundTo;
}

/**
 * Montos por zona. Si falta el costo de una zona (falló la cotización) o el margen, se conserva el
 * monto anterior: nunca se apaga el envío gratis por un error de SM.
 */
export function computeThresholds(args: {
  marginPct: number | null;
  costs: Record<FreeShippingKey, number | null>;
  previous: FreeThresholds;
  feePerOrder: number;
  floorPct: number;
  roundTo: number;
}): FreeThresholds {
  const out = { ...args.previous };
  for (const key of FREE_SHIPPING_KEYS) {
    const cost = args.costs[key];
    if (cost == null || args.marginPct == null) continue;
    out[key] = thresholdFor({
      shippingCost: cost,
      feePerOrder: args.feePerOrder,
      marginPct: args.marginPct,
      floorPct: args.floorPct,
      roundTo: args.roundTo,
    });
  }
  return out;
}

/** Envío más barato de una cotización (el que se regala); `null` sin opciones. */
export function cheapestPrice(options: { price: number }[]): number | null {
  return options.length ? Math.min(...options.map((o) => o.price)) : null;
}

/** Peor caso entre los CP de referencia de una zona (los que fallaron no cuentan). */
export function zoneCost(prices: (number | null)[]): number | null {
  const ok = prices.filter((p): p is number => p != null);
  return ok.length ? Math.max(...ok) : null;
}

/** Avance hacia el envío gratis (para la barra del antifaz). */
export function freeShippingProgress(base: number, threshold: number) {
  return {
    pct: Math.max(0, Math.min(100, Math.round((base / threshold) * 100))),
    remaining: Math.max(0, threshold - base),
    isFree: base >= threshold,
  };
}
