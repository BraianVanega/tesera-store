import { describe, expect, it } from "vitest";
import { config } from "../config";
import { availability, inStock, type ProductLike } from "./availability";
import {
  dropshipOrderCost,
  dropshipOrderMargin,
  freeShippingStatus,
  friendlyPrice,
  listPriceFromCost,
  smListPrice,
  marginPctFor,
  orderTotals,
  percentOff,
} from "./pricing";
import { detectZone, freeShippingKey, isCaba, postalNumber } from "./zone";

describe("zone", () => {
  it("extrae el número del CP", () => {
    expect(postalNumber("7600")).toBe(7600);
    expect(postalNumber("B7600XYZ")).toBe(7600);
    expect(postalNumber("abc")).toBeNull();
  });
  it("CABA por CP", () => {
    expect(isCaba("C1425")).toBe(true);
    expect(isCaba("1824")).toBe(false);
  });
  it("detecta zona con y sin cotización", () => {
    // Mar del Plata es Interior desde el 08/12 (todo por dropship).
    expect(detectZone("7600")).toBe("INTERIOR");
    expect(detectZone("7600", [{ code: "ca-cp-dom" }])).toBe("INTERIOR");
    expect(detectZone("1824", [{ code: "moova-flex" }, { code: "ca-cp-dom" }])).toBe("AMBA");
    expect(detectZone("5000", [{ code: "ca-cp-dom" }])).toBe("INTERIOR");
    expect(detectZone("1425")).toBe("AMBA"); // sin cotización, CABA por CP
    expect(detectZone("1824")).toBe("INTERIOR"); // sin cotización, GBA no se infiere
  });
  it("clave de envío gratis", () => {
    expect(freeShippingKey("INTERIOR", "7600")).toBe("INTERIOR");
    expect(freeShippingKey("AMBA", "1425")).toBe("CABA");
    expect(freeShippingKey("AMBA", "1824")).toBe("GBA");
    expect(freeShippingKey("INTERIOR", "5000")).toBe("INTERIOR");
  });
});

describe("pricing", () => {
  it("lista = costo × (1 + margen) × 1,05, entero", () => {
    expect(listPriceFromCost(10_000, 25)).toBe(13_125);
    expect(listPriceFromCost(18_743, 25)).toBe(24_600);
    expect(listPriceFromCost(10_000, 50)).toBe(15_750);
    expect(listPriceFromCost(10_000, 30, 0)).toBe(13_000);
  });
  it("precio amigable: el …90 más cercano", () => {
    expect(friendlyPrice(7_514)).toBe(7_490);
    expect(friendlyPrice(7_560)).toBe(7_590);
    expect(friendlyPrice(7_590)).toBe(7_590);
    expect(friendlyPrice(149_135)).toBe(149_090);
    expect(friendlyPrice(104_088)).toBe(104_090);
    expect(friendlyPrice(40)).toBe(90);
  });
  it("precio de SM: el sugerido, salvo que el margen dé más; siempre …90", () => {
    expect(smListPrice(17_987, 25, 44_967)).toBe(44_990);
    expect(smListPrice(10_000, 25, 12_000)).toBe(13_090);
    expect(smListPrice(10_000, 25, null)).toBe(13_090);
  });
  it("margen: el del producto, si no el de la categoría, si no el general", () => {
    expect(marginPctFor("vibradores")).toBe(25);
    expect(marginPctFor("lubricantes")).toBe(50);
    expect(marginPctFor("lubricantes", 40)).toBe(40);
    expect(marginPctFor("vibradores", 0)).toBe(0);
  });
  it("descuento en pesos enteros", () => {
    expect(percentOff(10_000, 10)).toBe(1_000);
    expect(percentOff(24_990, 10)).toBe(2_499);
    expect(Number.isInteger(percentOff(12_345, 10))).toBe(true);
  });
  const F = { CABA: 30_000, GBA: 40_000, INTERIOR: null };
  it("envío gratis se calcula sobre lista, con los montos vigentes", () => {
    const s = freeShippingStatus(29_000, "AMBA", "1425", F);
    expect(s).toEqual({ threshold: 30_000, remaining: 1_000, isFree: false });
    expect(freeShippingStatus(30_000, "AMBA", "1425", F).isFree).toBe(true);
    expect(freeShippingStatus(29_999, "AMBA", "1425", F).isFree).toBe(false);
    expect(freeShippingStatus(40_000, "AMBA", "1824", F).isFree).toBe(true);
    // Sin montos: los de respaldo de config.
    expect(freeShippingStatus(0, "INTERIOR", "7600").threshold).toBe(config.freeShipping.INTERIOR);
  });
  it("una zona sin monto no tiene envío gratis", () => {
    const s = freeShippingStatus(500_000, "INTERIOR", "5000", F);
    expect(s.isFree).toBe(false);
    expect(s.threshold).toBeNull();
    expect(freeShippingStatus(60_000, "INTERIOR", "7600", { ...F, INTERIOR: 60_000 }).isFree).toBe(
      true,
    ); // MdP = Interior
  });
  it("descuento solo sobre productos, el envío entero", () => {
    const t = orderTotals({
      lines: [{ unitPrice: 16_000, quantity: 1 }],
      shippingCharged: 2_500,
      discountPct: 10,
    });
    expect(t).toEqual({ subtotal: 16_000, discount: 1_600, shippingCharged: 2_500, total: 16_900 });
  });
  it("sin descuento: lista + envío, con cualquier medio de pago", () => {
    const t = orderTotals({
      lines: [{ unitPrice: 5_000, quantity: 2 }],
      shippingCharged: 7_100,
    });
    expect(t).toEqual({ subtotal: 10_000, discount: 0, shippingCharged: 7_100, total: 17_100 });
  });
});

describe("dropship cost", () => {
  it("el cargo de $2.300 es por pedido, no por unidad", () => {
    expect(dropshipOrderCost([{ listPrice: 9_000, costoCliente: 2_000, quantity: 1 }])).toBe(4_300);
    expect(dropshipOrderCost([{ listPrice: 9_000, costoCliente: 2_000, quantity: 3 }])).toBe(8_300);
  });
  it("margen del pedido descuenta costo y comisión", () => {
    const m = dropshipOrderMargin([{ listPrice: 9_000, costoCliente: 2_000, quantity: 1 }]);
    expect(m.cost).toBe(4_300);
    expect(m.mpFee).toBe(450);
    expect(m.margin).toBe(4_250);
  });
});

describe("availability", () => {
  it("inStock: hay oferta DROPSHIP con stock", () => {
    expect(inStock({ offers: [{ supplier: "SM", mode: "DROPSHIP", stock: 1 }] })).toBe(true);
    expect(inStock({ offers: [{ supplier: "SM", mode: "DROPSHIP", stock: 0 }] })).toBe(false);
    expect(inStock({ offers: [{ supplier: "SM", mode: "STOCK", stock: 9 }] })).toBe(false);
  });
  const base: ProductLike = { offers: [{ supplier: "SM", mode: "DROPSHIP", stock: 5 }] };
  it("todo el país por DROPSHIP, con plazos distintos", () => {
    expect(availability(base, "AMBA")).toEqual({
      available: true,
      source: "DROPSHIP",
      delivery: "Llega en 24 h",
    });
    expect(availability(base, "INTERIOR")).toEqual({
      available: true,
      source: "DROPSHIP",
      delivery: "Envío a todo el país",
    });
  });
  it("sin oferta DROPSHIP con stock → no disponible", () => {
    expect(availability({ offers: [] }, "AMBA")).toEqual({ available: false });
    expect(
      availability({ offers: [{ supplier: "SM", mode: "DROPSHIP", stock: 0 }] }, "INTERIOR"),
    ).toEqual({ available: false });
    expect(availability({ offers: [{ supplier: "SM", mode: "STOCK", stock: 9 }] }, "AMBA")).toEqual(
      { available: false },
    );
  });
});
