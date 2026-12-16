import type { PrismaClient } from "@prisma/client";
import { freeShippingCap } from "../domain/shipping";
import { config } from "../config";
import {
  catalogMarginPct,
  computeThresholds,
  FREE_SHIPPING_KEYS,
  type FreeShippingKey,
  type FreeShippingRecord,
  type FreeThresholds,
  parseFreeShippingRecord,
  zoneCost,
} from "../domain/free-shipping";

/**
 * Montos de envío gratis guardados en `SyncState` (sin migración). Los calcula
 * `recalcFreeShipping` (sync diario de SM y panel); la tienda los lee con `getFreeShipping()`.
 */

export const FREE_SHIPPING_STATE_KEY = "shipping.freeThresholds";

export async function loadFreeShippingRecord(db: PrismaClient): Promise<FreeShippingRecord | null> {
  const row = await db.syncState.findUnique({ where: { key: FREE_SHIPPING_STATE_KEY } });
  return parseFreeShippingRecord(row?.value);
}

/** Montos vigentes: los calculados, o el respaldo de config si todavía no hay. */
export async function loadFreeThresholds(db: PrismaClient): Promise<FreeThresholds> {
  return (await loadFreeShippingRecord(db))?.thresholds ?? config.freeShipping;
}

/** Cotizador mínimo que necesita el recálculo (el de SM en producción; uno falso en los tests). */
export type ReferenceQuoter = (
  cp: string,
) => Promise<{ options: { price: number; toAgency: boolean }[] }>;

/** Precio y costo de SM de cada producto publicado con stock (sin combos: sus partes ya cuentan). */
async function catalogPrices(db: PrismaClient, now: Date) {
  const since = new Date(now.getTime() - config.sm.staleHours * 3_600_000);
  const rows = await db.product.findMany({
    where: { published: true, components: { none: {} } },
    select: {
      price: true,
      offers: {
        where: { supplier: "SM", mode: "DROPSHIP", stock: { gt: 0 }, syncedAt: { gte: since } },
        select: { cost: true },
      },
    },
  });
  return rows
    .filter((r) => r.offers.length > 0)
    .map((r) => ({ price: r.price, cost: Math.min(...r.offers.map((o) => o.cost)) }));
}

/**
 * Recalcula los montos con el margen típico del catálogo y lo que cuesta hoy el envío más barato
 * a los CP de referencia. Una cotización que falla no cuenta (la zona conserva su monto).
 * Con `dryRun` no guarda nada; `fixedAmount: null` fuerza el cálculo aunque config tenga monto fijo.
 */
export async function recalcFreeShipping(
  db: PrismaClient,
  quote: ReferenceQuoter,
  opts: { now?: Date; dryRun?: boolean; fixedAmount?: number | null } = {},
): Promise<FreeShippingRecord & { previous: FreeThresholds; failedCps: string[] }> {
  const now = opts.now ?? new Date();
  const rule = config.freeShippingRule;
  const [previous, products] = await Promise.all([loadFreeThresholds(db), catalogPrices(db, now)]);
  const marginPct = catalogMarginPct(products, config.listPrice.mpFeePct);

  const failedCps: string[] = [];
  const priceFor = async (cp: string) => {
    try {
      // Lo que se regala: hasta el domicilio más barato (domain/shipping.ts).
      return freeShippingCap((await quote(cp)).options);
    } catch {
      failedCps.push(cp);
      return null;
    }
  };
  const costs = {} as Record<FreeShippingKey, number | null>;
  for (const key of FREE_SHIPPING_KEYS) {
    costs[key] = zoneCost(await Promise.all(rule.referenceCps[key].map(priceFor)));
  }

  const record: FreeShippingRecord = {
    thresholds: computeThresholds({
      marginPct,
      costs,
      previous,
      feePerOrder: config.smDropshipFeePerOrder,
      floorPct: rule.floorPct,
      roundTo: rule.roundTo,
      fixedAmount: opts.fixedAmount === undefined ? rule.fixedAmount : opts.fixedAmount,
    }),
    marginPct,
    costs,
    computedAt: now.toISOString(),
  };
  if (!opts.dryRun) {
    const value = JSON.stringify(record);
    await db.syncState.upsert({
      where: { key: FREE_SHIPPING_STATE_KEY },
      create: { key: FREE_SHIPPING_STATE_KEY, value },
      update: { value },
    });
  }
  return { ...record, previous, failedCps };
}
