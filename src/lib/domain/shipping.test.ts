import { describe, expect, it } from "vitest";
import { quotedShippingChoices } from "./shipping";

describe("quotedShippingChoices (SM)", () => {
  const opts = [
    { code: "ca-cp-dom", price: 13_303 },
    { code: "moova-flex", price: 7_085 },
    { code: "ca-cp-suc", price: 8_270 },
  ];

  it("sin envío gratis cada opción cuesta lo cotizado", () => {
    expect(quotedShippingChoices(opts, false)).toEqual([
      { code: "ca-cp-dom", price: 13_303, charged: 13_303, cost: 13_303 },
      { code: "moova-flex", price: 7_085, charged: 7_085, cost: 7_085 },
      { code: "ca-cp-suc", price: 8_270, charged: 8_270, cost: 8_270 },
    ]);
  });

  it("con envío gratis la más barata va en 0 y las demás pagan la diferencia", () => {
    expect(quotedShippingChoices(opts, true).map((o) => [o.code, o.charged, o.cost])).toEqual([
      ["ca-cp-dom", 6_218, 13_303],
      ["moova-flex", 0, 7_085],
      ["ca-cp-suc", 1_185, 8_270],
    ]);
  });

  it("sin opciones devuelve vacío", () => {
    expect(quotedShippingChoices([], true)).toEqual([]);
  });
});
