import { describe, expect, it } from "vitest";
import { config } from "../config";
import {
  allocateByValue,
  dropshipOrderMargin,
  percentOf,
  restockUnitCosts,
  unitCostWithShipping,
} from "./pricing";
import { isCaba, isMdp } from "./zone";

describe("prorrateo del envío semanal (por valor)", () => {
  it("reparte proporcional al valor y suma exacto", () => {
    expect(
      allocateByValue(
        [
          { value: 3_000, quantity: 1 },
          { value: 1_000, quantity: 1 },
        ],
        4_000,
      ),
    ).toEqual([3_000, 1_000]);
    const r = allocateByValue(
      [
        { value: 1, quantity: 1 },
        { value: 1, quantity: 1 },
        { value: 1, quantity: 1 },
      ],
      100,
    );
    expect(r.reduce((a, b) => a + b, 0)).toBe(100);
    expect(r.every(Number.isInteger)).toBe(true);
  });
  it("si nada tiene valor, reparte por cantidad", () => {
    expect(
      allocateByValue(
        [
          { value: 0, quantity: 3 },
          { value: 0, quantity: 1 },
        ],
        400,
      ),
    ).toEqual([300, 100]);
  });
  it("casos borde", () => {
    expect(allocateByValue([], 500)).toEqual([]);
    expect(allocateByValue([{ value: 10, quantity: 1 }], 0)).toEqual([0]);
    expect(() => allocateByValue([{ value: 0, quantity: 0 }], 10)).toThrow(/base/);
    expect(() => allocateByValue([{ value: 1, quantity: 1 }], -1)).toThrow(/Total/);
    expect(() => allocateByValue([{ value: 1, quantity: 1 }], 1.5)).toThrow(/Total/);
  });
  it("costo unitario con envío, en pesos enteros", () => {
    expect(unitCostWithShipping(2_000, 1_000, 3)).toBe(2_333);
    expect(() => unitCostWithShipping(2_000, 1_000, 0)).toThrow(/Cantidad/);
  });
});

describe("bordes", () => {
  it("margen de un pedido vacío no divide por cero", () => {
    expect(dropshipOrderMargin([]).marginPct).toBe(0);
  });
  it("CP inválido no es MdP ni CABA", () => {
    expect(isMdp("")).toBe(false);
    expect(isCaba("abc")).toBe(false);
  });
});

describe("textos al cliente", () => {
  it("ningún plazo dice 'encargo'", () => {
    for (const t of Object.values(config.delivery))
      expect(t.toLowerCase()).not.toContain("encargo");
  });
});

describe("porcentaje redondeado", () => {
  it("redondea a pesos", () => {
    expect(percentOf(100_001, 40)).toBe(40_000);
    expect(percentOf(3, 50)).toBe(2);
    expect(percentOf(0, 40)).toBe(0);
  });
});

describe("flete de una compra repartido en el costo por unidad", () => {
  it("por valor, con el neto con decimales y sin acumular", () => {
    const lines = [
      { netUnitCost: 2_353.33, quantity: 3 }, // 7.060 de valor
      { netUnitCost: 10_000, quantity: 1 }, // 10.000
      { netUnitCost: 1_500, quantity: 2 }, // 3.000
    ];
    const costs = restockUnitCosts(lines, 20_000);
    // 20.000 × 7.060/20.060 = 7.039 → +2.346 c/u; 9.970 → +9.970; 2.991 → +1.496 c/u
    expect(costs).toEqual([4_700, 19_970, 2_996]);
    expect(restockUnitCosts(lines, 0)).toEqual([2_353, 10_000, 1_500]);
  });
});
