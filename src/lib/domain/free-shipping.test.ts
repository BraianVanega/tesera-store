import { describe, expect, it } from "vitest";
import {
  catalogMarginPct,
  computeThresholds,
  freeShippingProgress,
  parseFreeShippingRecord,
  thresholdFor,
  zoneCost,
} from "./free-shipping";

const rule = { feePerOrder: 2_300, floorPct: 10, roundTo: 5_000 };

describe("envío gratis calculado", () => {
  it("margen típico: mediana después de la comisión de MP", () => {
    // 10.500 con 5 % de MP → 10.000 netos; costo 7.000 → 28,6 %.
    expect(catalogMarginPct([{ price: 10_500, cost: 7_000 }], 5)).toBe(28.6);
    // Par: promedio de los dos del medio.
    expect(
      catalogMarginPct(
        [
          { price: 10_500, cost: 9_000 }, // 13,3 %
          { price: 10_500, cost: 7_000 }, // 28,6 %
          { price: 10_500, cost: 6_000 }, // 38,1 %
          { price: 10_500, cost: 1_000 }, // 85,7 %
        ],
        5,
      ),
    ).toBe(33.3);
    expect(catalogMarginPct([], 5)).toBeNull();
    expect(catalogMarginPct([{ price: 0, cost: 1 }], 5)).toBeNull();
  });

  it("monto = (cargo SM + envío) / (margen − piso), redondeado hacia arriba", () => {
    // (2.300 + 5.800) / 0,18 = 45.000 justo.
    expect(thresholdFor({ ...rule, shippingCost: 5_800, marginPct: 28 })).toBe(45_000);
    // (2.300 + 7.700) / 0,175 = 57.143 → 60.000.
    expect(thresholdFor({ ...rule, shippingCost: 7_700, marginPct: 27.5 })).toBe(60_000);
    // El margen no supera el piso: sin envío gratis.
    expect(thresholdFor({ ...rule, shippingCost: 5_800, marginPct: 10 })).toBeNull();
  });

  it("por zona; si falta un costo o el margen, conserva el monto anterior", () => {
    const previous = { CABA: 30_000, GBA: 40_000, INTERIOR: null };
    expect(
      computeThresholds({
        ...rule,
        marginPct: 28,
        costs: { CABA: 5_800, GBA: null, INTERIOR: 7_700 },
        previous,
      }),
    ).toEqual({ CABA: 45_000, GBA: 40_000, INTERIOR: 60_000 });
    expect(
      computeThresholds({
        ...rule,
        marginPct: null,
        costs: { CABA: 5_800, GBA: 6_300, INTERIOR: 7_700 },
        previous,
      }),
    ).toEqual(previous);
  });

  it("monto fijo: el mismo en todas las zonas, sin importar margen ni costos", () => {
    expect(
      computeThresholds({
        ...rule,
        marginPct: null,
        costs: { CABA: 5_800, GBA: null, INTERIOR: 11_200 },
        previous: { CABA: 50_000, GBA: 65_000, INTERIOR: 80_000 },
        fixedAmount: 40_000,
      }),
    ).toEqual({ CABA: 40_000, GBA: 40_000, INTERIOR: 40_000 });
  });

  it("cotizaciones: la opción más barata; en la zona, el CP más caro", () => {
    expect(zoneCost([7_700, null, 8_000])).toBe(8_000);
    expect(zoneCost([null])).toBeNull();
  });

  it("avance de la barra", () => {
    expect(freeShippingProgress(30_000, 60_000)).toEqual({
      pct: 50,
      remaining: 30_000,
      isFree: false,
    });
    expect(freeShippingProgress(90_000, 60_000)).toEqual({ pct: 100, remaining: 0, isFree: true });
  });

  it("lo guardado se valida; si no sirve, null", () => {
    const ok = {
      thresholds: { CABA: 45_000, GBA: 50_000, INTERIOR: null },
      marginPct: 27.5,
      costs: { CABA: 5_800, GBA: 6_300, INTERIOR: null },
      computedAt: "2026-12-11T20:00:00.000Z",
    };
    expect(parseFreeShippingRecord(JSON.stringify(ok))).toEqual(ok);
    expect(parseFreeShippingRecord(null)).toBeNull();
    expect(parseFreeShippingRecord("{roto")).toBeNull();
    expect(parseFreeShippingRecord(JSON.stringify({ ...ok, thresholds: { CABA: -1 } }))).toBeNull();
  });
});
