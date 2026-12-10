import { describe, expect, it } from "vitest";
import {
  applyWelcome,
  benefitLabel,
  meetsMarginFloor,
  totalsWithBenefit,
  welcomeBenefitFor,
  welcomeEligible,
} from "./club";

// Producto de costo $ 30.000: lista con margen 25 % = 39.375; con 45 % = 45.675; con 60 % = 50.400.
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
  it("solo la primera compra: una compra previa o un pendiente con beneficio la cortan", () => {
    const e = (status: string, benefit: "WELCOME_DISCOUNT" | null = null) =>
      welcomeEligible({ emailVerified: true, previousOrders: [{ status, benefit }] });
    expect(e("PAID")).toBe(false);
    expect(e("DELIVERED")).toBe(false);
    expect(e("CANCELLED")).toBe(true);
    expect(e("PENDING_PAYMENT")).toBe(true);
    expect(e("PENDING_PAYMENT", "WELCOME_DISCOUNT")).toBe(false);
  });
  it("MP → 10 % OFF; transferencia → envío gratis", () => {
    expect(welcomeBenefitFor("MP")).toBe("WELCOME_DISCOUNT");
    expect(welcomeBenefitFor("TRANSFER")).toBe("WELCOME_FREE_SHIPPING");
    expect(benefitLabel("WELCOME_DISCOUNT")).toContain("10% OFF");
    expect(benefitLabel("WELCOME_FREE_SHIPPING")).toContain("envío gratis");
  });
});

describe("Club Tésera: totales", () => {
  it("10 % OFF sobre lista; el envío lo paga el cliente igual", () => {
    expect(
      totalsWithBenefit({
        lines: [line(45_675)],
        paymentMethod: "MP",
        shippingCharged: 5_000,
        benefit: "WELCOME_DISCOUNT",
      }),
    ).toEqual({ subtotal: 45_675, discount: 4_567, shippingCharged: 5_000, total: 46_108 });
  });
  it("transferencia: el 10 % de siempre (no se suma otro) y envío gratis", () => {
    expect(
      totalsWithBenefit({
        lines: [line(45_675)],
        paymentMethod: "TRANSFER",
        shippingCharged: 5_000,
        benefit: "WELCOME_FREE_SHIPPING",
      }),
    ).toEqual({ subtotal: 45_675, discount: 4_567, shippingCharged: 0, total: 41_108 });
  });
});

describe("Club Tésera: piso de margen (15 % de lo cobrado por productos)", () => {
  it("margen 25 %: la bienvenida con tarjeta no entra (~4 %)", () => {
    const r = applyWelcome({
      eligible: true,
      lines: [line(39_375)],
      paymentMethod: "MP",
      shippingCharged: 0,
      shippingCost: 0,
    });
    expect(r).toEqual({
      benefit: null,
      blocked: true,
      totals: { subtotal: 39_375, discount: 0, shippingCharged: 0, total: 39_375 },
    });
  });
  it("margen 45 %: la bienvenida con tarjeta entra (~16 %)", () => {
    const r = applyWelcome({
      eligible: true,
      lines: [line(45_675)],
      paymentMethod: "MP",
      shippingCharged: 5_000,
      shippingCost: 5_000,
    });
    expect(r).toMatchObject({ benefit: "WELCOME_DISCOUNT", totals: { total: 46_108 } });
  });
  it("transferencia: el envío absorbido tiene que entrar en el piso", () => {
    const at = (price: number) =>
      applyWelcome({
        eligible: true,
        lines: [line(price)],
        paymentMethod: "TRANSFER",
        shippingCharged: 5_000,
        shippingCost: 5_000,
      });
    expect(at(45_675)).toMatchObject({ benefit: null, blocked: true }); // ~9 %
    expect(at(50_400)).toMatchObject({
      benefit: "WELCOME_FREE_SHIPPING",
      totals: { shippingCharged: 0, total: 45_360 },
    });
  });
  it("si el envío ya era gratis, la de transferencia no suma nada y no se gasta", () => {
    expect(
      applyWelcome({
        eligible: true,
        lines: [line(50_400)],
        paymentMethod: "TRANSFER",
        shippingCharged: 0,
        shippingCost: 5_000,
      }),
    ).toMatchObject({ benefit: null, blocked: true });
  });
  it("sin bienvenida: los totales de siempre", () => {
    expect(
      applyWelcome({
        eligible: false,
        lines: [line(45_675)],
        paymentMethod: "TRANSFER",
        shippingCharged: 5_000,
        shippingCost: 5_000,
      }),
    ).toEqual({
      benefit: null,
      blocked: false,
      totals: { subtotal: 45_675, discount: 4_567, shippingCharged: 5_000, total: 46_108 },
    });
  });
  it("sin costo conocido no se puede asegurar el piso", () => {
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
