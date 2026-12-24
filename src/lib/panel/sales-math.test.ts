import { describe, expect, it } from "vitest";
import {
  expensesForMonth,
  manualSaleTotals,
  manualSalesSummary,
  monthKey,
  monthLabel,
  monthRange,
  parseMonth,
  settlement,
  shiftMonth,
} from "./sales-math";

describe("ventas · meses", () => {
  const now = new Date("2026-12-01T02:00:00Z"); // 30/11 23:00 en Argentina
  it("lee el mes de la URL o usa el actual de Argentina", () => {
    expect(parseMonth("2026-10", now)).toEqual({ year: 2026, month: 10 });
    expect(parseMonth(undefined, now)).toEqual({ year: 2026, month: 11 });
    expect(parseMonth("2026-13", now)).toEqual({ year: 2026, month: 11 });
    expect(parseMonth("2026-00", now)).toEqual({ year: 2026, month: 11 });
    expect(parseMonth(["2026-10"], now)).toEqual({ year: 2026, month: 11 });
  });
  it("navega, nombra y arma el rango en hora de Argentina", () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(monthKey({ year: 2026, month: 3 })).toBe("2026-03");
    expect(monthLabel({ year: 2026, month: 12 })).toBe("diciembre 2026");
    expect(monthRange({ year: 2026, month: 12 })).toEqual({
      from: new Date("2026-12-01T03:00:00Z"),
      to: new Date("2027-01-01T03:00:00Z"),
    });
  });
});

describe("ventas · liquidación", () => {
  it("descuenta los fijos y reparte la neta", () => {
    expect(settlement(150_001, [{ amount: 50_000 }], 40)).toEqual({
      fixedCosts: 50_000,
      net: 100_001,
      operator: 40_000,
      owner: 60_001,
      missingForBreakEven: 0,
    });
  });
  it("sin cubrir los fijos: el operador no cobra y se ve cuánto falta", () => {
    expect(settlement(20_000, [{ amount: 50_000 }, { amount: 1_000 }], 40)).toEqual({
      fixedCosts: 51_000,
      net: -31_000,
      operator: 0,
      owner: -31_000,
      missingForBreakEven: 31_000,
    });
  });
});

describe("ventas · gastos del mes", () => {
  const e = (date: string, recurring = false, endedAt: string | null = null) => ({
    amount: 1,
    date: new Date(date),
    recurring,
    endedAt: endedAt ? new Date(endedAt) : null,
  });
  it("sueltos en su mes; fijos desde que empiezan hasta la baja", () => {
    const dec = { year: 2026, month: 12 };
    const list = [
      e("2026-12-01T03:00:00Z"), // 1/12 00:00 en Argentina: cuenta
      e("2026-12-01T02:59:00Z"), // 30/11 en Argentina: no
      e("2026-11-10T15:00:00Z", true), // fijo desde noviembre: cuenta
      e("2027-01-02T15:00:00Z", true), // fijo desde enero: no
      e("2026-10-10T15:00:00Z", true, "2026-11-20T15:00:00Z"), // dado de baja en noviembre: no
      e("2026-10-10T15:00:00Z", true, "2026-12-15T15:00:00Z"), // baja en diciembre: cuenta
    ];
    expect(expensesForMonth(list, dec)).toEqual([list[0], list[2], list[5]]);
  });
});

describe("ventas manuales (stock propio)", () => {
  it("ingreso y ganancia; sin costo no suma ganancia", () => {
    expect(
      manualSalesSummary([
        {
          shipping: 3_500,
          lines: [
            { quantity: 2, unitPrice: 10_000, unitCost: 6_000 },
            { quantity: 1, unitPrice: 5_000, unitCost: null },
          ],
        },
        { shipping: 0, lines: [{ quantity: 1, unitPrice: 7_000, unitCost: 3_000 }] },
      ]),
    ).toEqual({ revenue: 35_500, shipping: 3_500, profit: 12_000, unknown: 1 });
  });
  it("una venta: productos, total con envío y ganancia sin el envío", () => {
    expect(
      manualSaleTotals({
        shipping: 3_500,
        lines: [
          { quantity: 3, unitPrice: 9_000, unitCost: 4_000 },
          { quantity: 1, unitPrice: 2_000, unitCost: null },
        ],
      }),
    ).toEqual({ products: 29_000, total: 32_500, profit: 15_000, unknown: 1 });
  });
  it("sin ventas → todo en cero", () => {
    expect(manualSalesSummary([])).toEqual({ revenue: 0, shipping: 0, profit: 0, unknown: 0 });
  });
});
