import { describe, expect, it } from "vitest";
import { StockError, assertValidMovement, quantityFromMovements } from "./inventory";

describe("movimientos", () => {
  it("recalcula el stock sumando movimientos", () => {
    expect(quantityFromMovements([])).toBe(0);
    expect(
      quantityFromMovements([
        { type: "IN", quantity: 5 },
        { type: "SALE", quantity: -2 },
        { type: "RETURN", quantity: 1 },
        { type: "ADJUST", quantity: -1 },
        { type: "ADJUST", quantity: 2 },
      ]),
    ).toBe(5);
  });

  it("rechaza signos incorrectos, ceros y decimales", () => {
    expect(() => assertValidMovement({ type: "IN", quantity: -1 })).toThrow(StockError);
    expect(() => assertValidMovement({ type: "RETURN", quantity: -1 })).toThrow(StockError);
    expect(() => assertValidMovement({ type: "SALE", quantity: 1 })).toThrow(StockError);
    expect(() => assertValidMovement({ type: "ADJUST", quantity: 0 })).toThrow(StockError);
    expect(() => assertValidMovement({ type: "IN", quantity: 1.5 })).toThrow(StockError);
  });

  it("nunca deja el stock en negativo", () => {
    expect(() =>
      quantityFromMovements([
        { type: "IN", quantity: 1 },
        { type: "SALE", quantity: -2 },
      ]),
    ).toThrow(/negativo/);
  });
});
