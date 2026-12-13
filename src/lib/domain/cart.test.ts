import { describe, expect, it } from "vitest";
import type { ProductLike } from "./availability";
import { freeShippingBase, maxSellable, planCart } from "./cart";

const prod = (stock = 10, mode: "DROPSHIP" | "STOCK" = "DROPSHIP"): ProductLike => ({
  offers: [{ supplier: "SM", mode, stock }],
});

describe("tope de la tarjeta", () => {
  it("el stock DROPSHIP de SM, con el tope por línea; sin oferta DROPSHIP, 0", () => {
    expect(maxSellable(prod(3), 20)).toBe(3);
    expect(maxSellable(prod(50), 20)).toBe(20);
    expect(maxSellable(prod(9, "STOCK"), 20)).toBe(0);
    expect(maxSellable({ offers: [] }, 20)).toBe(0);
  });
});

describe("carrito (todo por dropship)", () => {
  it("AMBA: una entrega de 24 h", () => {
    const plan = planCart([{ productId: "a", quantity: 2, product: prod() }], "AMBA");
    expect(plan).toEqual({
      items: [{ productId: "a", quantity: 2, source: "DROPSHIP" }],
      delivery: "Llega en 24 h",
      unavailable: [],
    });
  });

  it("Interior (Mar del Plata incluido): el plazo es el de la cotización", () => {
    const plan = planCart([{ productId: "a", quantity: 1, product: prod() }], "INTERIOR");
    expect(plan.delivery).toBe("Envío a todo el país");
    expect(plan.items).toEqual([{ productId: "a", quantity: 1, source: "DROPSHIP" }]);
  });

  it("no se parte: si la oferta no cubre la cantidad, la línea queda afuera", () => {
    const plan = planCart(
      [
        { productId: "a", quantity: 11, product: prod(10) },
        { productId: "b", quantity: 1, product: prod(1) },
      ],
      "AMBA",
    );
    expect(plan.items).toEqual([{ productId: "b", quantity: 1, source: "DROPSHIP" }]);
    expect(plan.unavailable).toEqual([{ productId: "a", quantity: 11 }]);
  });

  it("solo ofertas en modo DROPSHIP sirven", () => {
    const plan = planCart([{ productId: "a", quantity: 1, product: prod(9, "STOCK") }], "AMBA");
    expect(plan.items).toEqual([]);
    expect(plan.unavailable).toEqual([{ productId: "a", quantity: 1 }]);
  });

  it("sin ofertas → no disponible", () => {
    const plan = planCart([{ productId: "a", quantity: 1, product: { offers: [] } }], "INTERIOR");
    expect(plan.unavailable).toEqual([{ productId: "a", quantity: 1 }]);
  });

  it("rechaza cantidades inválidas", () => {
    expect(() => planCart([{ productId: "a", quantity: 0, product: prod() }], "AMBA")).toThrow(
      /inválida/,
    );
    expect(() => planCart([{ productId: "a", quantity: 1.5, product: prod() }], "AMBA")).toThrow(
      /inválida/,
    );
  });

  it("carrito vacío", () => {
    expect(planCart([], "AMBA")).toEqual({
      items: [],
      delivery: "Llega en 24 h",
      unavailable: [],
    });
  });
});

describe("base del envío gratis", () => {
  const price = (id: string) => ({ a: 11_900, b: 42_500 })[id] ?? 0;

  it("suma todo lo que se puede vender, a precio de lista", () => {
    const plan = planCart(
      [
        { productId: "a", quantity: 2, product: prod() },
        { productId: "b", quantity: 1, product: prod() },
      ],
      "AMBA",
    );
    expect(freeShippingBase(plan, price)).toBe(66_300);
  });

  it("lo no disponible no cuenta", () => {
    const plan = planCart(
      [
        { productId: "b", quantity: 1, product: prod() },
        { productId: "a", quantity: 1, product: { offers: [] } },
      ],
      "AMBA",
    );
    expect(freeShippingBase(plan, price)).toBe(42_500);
  });

  it("carrito vacío → 0", () => {
    expect(freeShippingBase(planCart([], "AMBA"), price)).toBe(0);
  });
});
