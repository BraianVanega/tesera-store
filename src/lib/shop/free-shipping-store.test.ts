import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { config } from "../config";
import {
  FREE_SHIPPING_STATE_KEY,
  loadFreeShippingRecord,
  loadFreeThresholds,
  recalcFreeShipping,
} from "./free-shipping-store";

/** Base falsa: solo lo que usa el módulo. */
function fakeDb(state: Record<string, string> = {}, products: unknown[] = []) {
  const db = {
    syncState: {
      findUnique: async ({ where }: { where: { key: string } }) =>
        where.key in state ? { key: where.key, value: state[where.key] } : null,
      upsert: async ({ where, update }: { where: { key: string }; update: { value: string } }) => {
        state[where.key] = update.value;
      },
    },
    product: { findMany: async () => products },
  };
  return { db: db as unknown as PrismaClient, state };
}

const products = [
  { price: 10_500, offers: [{ cost: 7_000 }, { cost: 7_500 }] }, // 28,6 %
  { price: 21_000, offers: [{ cost: 14_000 }] }, // 28,6 %
  { price: 9_000, offers: [] }, // sin stock fresco: no cuenta
];
const prices: Record<string, number> = {
  "1425": 5_800,
  "1704": 6_300,
  "7600": 7_700,
  "5000": 8_000,
};
const quote = async (cp: string) => {
  if (!(cp in prices)) throw new Error("SM caído");
  // Se regala hasta el domicilio más barato: la sucursal (más barata) y el expreso no cuentan.
  return {
    options: [
      { price: prices[cp]! + 3_000, toAgency: false },
      { price: prices[cp]!, toAgency: false },
      { price: prices[cp]! - 1_000, toAgency: true },
    ],
  };
};

describe("montos de envío gratis guardados", () => {
  it("sin nada guardado (o roto) se usan los de respaldo", async () => {
    expect(await loadFreeThresholds(fakeDb().db)).toEqual(config.freeShipping);
    const broken = fakeDb({ [FREE_SHIPPING_STATE_KEY]: "{no" });
    expect(await loadFreeShippingRecord(broken.db)).toBeNull();
  });

  it("recalcula con el catálogo y las cotizaciones; guarda y se lee de vuelta", async () => {
    const { db, state } = fakeDb({}, products);
    const now = new Date("2026-12-11T09:00:00Z");
    const r = await recalcFreeShipping(db, quote, { now, fixedAmount: null });
    expect(r.marginPct).toBe(28.6);
    // Interior: 7600 y 5000 cotizan, 2000 falla → el más caro de los que respondieron.
    expect(r.costs).toEqual({ CABA: 5_800, GBA: 6_300, INTERIOR: 8_000 });
    expect(r.failedCps).toEqual(["2000"]);
    expect(r.thresholds).toEqual({ CABA: 45_000, GBA: 50_000, INTERIOR: 60_000 });
    expect(r.previous).toEqual(config.freeShipping);
    expect(state[FREE_SHIPPING_STATE_KEY]).toBeDefined();
    expect(await loadFreeThresholds(db)).toEqual(r.thresholds);
    expect((await loadFreeShippingRecord(db))!.computedAt).toBe(now.toISOString());
  });

  it("con el monto fijo de config, el recálculo diario no lo mueve", async () => {
    const { db } = fakeDb({}, products);
    await recalcFreeShipping(db, quote);
    const fixed = config.freeShippingRule.fixedAmount;
    expect(await loadFreeThresholds(db)).toEqual({ CABA: fixed, GBA: fixed, INTERIOR: fixed });
  });

  it("con dryRun no guarda; sin cotizaciones conserva los montos anteriores", async () => {
    const { db, state } = fakeDb({}, products);
    const down = async () => {
      throw new Error("SM caído");
    };
    const r = await recalcFreeShipping(db, down, { dryRun: true, fixedAmount: null });
    expect(r.thresholds).toEqual(config.freeShipping);
    expect(r.failedCps).toHaveLength(5);
    expect(state).toEqual({});
  });
});
