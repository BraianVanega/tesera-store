import { describe, expect, it } from "vitest";
import { freeShippingCap, quotedShippingChoices } from "./shipping";

describe("quotedShippingChoices (SM)", () => {
  // Interior típico: sucursal 7.700, domicilio 10.700, sucursal rápida 11.100, expreso 15.300.
  const opts = [
    { code: "suc", price: 7_700, toAgency: true },
    { code: "dom", price: 10_700, toAgency: false },
    { code: "suc-rap", price: 11_100, toAgency: true },
    { code: "expreso", price: 15_300, toAgency: false },
  ];

  it("sin envío gratis cada opción cuesta lo cotizado", () => {
    expect(quotedShippingChoices(opts, false).map((o) => [o.code, o.charged, o.cost])).toEqual([
      ["suc", 7_700, 7_700],
      ["dom", 10_700, 10_700],
      ["suc-rap", 11_100, 11_100],
      ["expreso", 15_300, 15_300],
    ]);
  });

  it("con envío gratis es gratis también a domicilio; lo más caro paga la diferencia", () => {
    expect(quotedShippingChoices(opts, true).map((o) => [o.code, o.charged, o.cost])).toEqual([
      ["suc", 0, 7_700],
      ["dom", 0, 10_700],
      ["suc-rap", 400, 11_100],
      ["expreso", 4_600, 15_300],
    ]);
  });

  it("hasta cuánto se regala: el domicilio más barato; sin domicilio, la más barata", () => {
    expect(freeShippingCap(opts)).toBe(10_700);
    expect(
      freeShippingCap([
        { price: 6_300, toAgency: true },
        { price: 9_000, toAgency: true },
      ]),
    ).toBe(6_300);
    expect(freeShippingCap([])).toBeNull();
  });

  it("sin opciones devuelve vacío", () => {
    expect(quotedShippingChoices([], true)).toEqual([]);
  });
});
