import { describe, expect, it } from "vitest";
import { applyWelcome, meetsMarginFloor, WELCOME_LABEL, welcomeEligible } from "./club";

// Producto de costo $ 30.000 (+ $ 2.300 de SM por pedido): lista con margen 25 % = 39.375; con 45 % = 45.675.
const line = (unitPrice: number, unitCost: number | null = 30_000) => ({
  unitPrice,
  quantity: 1,
  unitCost,
});

describe("Club Tésera: elegibilidad", () => {
  it("pide el email verificado", () => {
    expect(welcomeEligible({ emailVerified: false, previousOrders: [] })).toBe(false);
    expect(welcomeEligible({ emailVerified: true, previousOrders: [] })).toBe(true);
  });
  it("solo la primera compra: una compra previa o un pendiente con descuento la cortan", () => {
    const e = (status: string, discount = 0) =>
      welcomeEligible({ emailVerified: true, previousOrders: [{ status, discount }] });
    expect(e("PAID")).toBe(false);
    expect(e("DELIVERED")).toBe(false);
    expect(e("CANCELLED")).toBe(true);
    expect(e("CANCELLED", 3_000)).toBe(true);
    expect(e("PENDING_PAYMENT")).toBe(true);
    expect(e("PENDING_PAYMENT", 3_000)).toBe(false);
  });
  it("etiqueta con el porcentaje", () => {
    expect(WELCOME_LABEL).toBe("Bienvenida Club Tésera 10% OFF");
  });
});

describe("Club Tésera: bienvenida", () => {
  const welcome = (over: Partial<Parameters<typeof applyWelcome>[0]> = {}) =>
    applyWelcome({
      eligible: true,
      lines: [line(45_675)],
      paymentMethod: "TRANSFER",
      shippingCharged: 5_000,
      shippingCost: 5_000,
      ...over,
    });

  it("transferencia: 10 % OFF sobre productos, el envío entero", () => {
    expect(welcome()).toEqual({
      welcome: "applied",
      totals: { subtotal: 45_675, discount: 4_567, shippingCharged: 5_000, total: 46_108 },
    });
  });
  it("con Mercado Pago no hay bienvenida: precio de lista", () => {
    expect(welcome({ paymentMethod: "MP" })).toEqual({
      welcome: null,
      totals: { subtotal: 45_675, discount: 0, shippingCharged: 5_000, total: 50_675 },
    });
  });
  it("sin cuenta o con compras previas: precio de lista", () => {
    expect(welcome({ eligible: false })).toMatchObject({ welcome: null, totals: { discount: 0 } });
  });
  it("piso del 15 %: con margen 25 % el pedido quedaría en ~9 % y no se aplica", () => {
    expect(welcome({ lines: [line(39_375)] })).toEqual({
      welcome: "blocked",
      totals: { subtotal: 39_375, discount: 0, shippingCharged: 5_000, total: 44_375 },
    });
  });
  it("sin costo conocido no se puede asegurar el piso", () => {
    expect(welcome({ lines: [line(45_675, null)] })).toMatchObject({ welcome: "blocked" });
    expect(
      meetsMarginFloor({
        paymentMethod: "MP",
        totals: { subtotal: 100_000, discount: 0, shippingCharged: 0, total: 100_000 },
        shippingCost: 0,
        items: [{ quantity: 1, unitCost: null }],
      }),
    ).toBe(false);
  });
});
