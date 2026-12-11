import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "../catalog/queries";
import { buildCartView, productFreeShipping, zoneWhere } from "./cart-view";
import { MAX_LINE_QTY } from "./session";

const p = (id: string, price: number, sm: number): CatalogProduct => ({
  id,
  slug: id,
  name: id,
  description: null,
  price,
  category: "x",
  brand: null,
  featured: false,
  combo: false,
  images: [],
  silhouette: "sh-x",
  lowStock: false,
  availabilityInput: { offers: [{ supplier: "SM", mode: "DROPSHIP", stock: sm }] },
});

const gel = p("gel", 11_900, 20);
const vib = p("vib", 42_500, 8);
const sin = p("sin", 9_900, 0); // sin stock en SM: no se vende
const products = [gel, vib, sin];
const CABA = { zone: "AMBA", cp: "1425" } as const;
const GBA = { zone: "AMBA", cp: "1824" } as const;
const MDP = { zone: "INTERIOR", cp: "7600" } as const;
const cart = (lines: [string, number][]) => ({ lines: lines.map(([id, qty]) => ({ id, qty })) });
const nbsp = (s: string) => s.replace(/\$ /g, "$\u00a0");
const F = { CABA: 30_000, GBA: 40_000, INTERIOR: null };

describe("vista del carrito", () => {
  it("CABA: una entrega de 24 h, sin stock queda afuera, umbral CABA", () => {
    const v = buildCartView(
      cart([
        ["gel", 2],
        ["vib", 1],
        ["sin", 1],
      ]),
      products,
      CABA,
      F,
    );
    expect(v.delivery).toBe("Llega en 24 h");
    expect(v.items.map((i) => [i.product.id, i.quantity])).toEqual([
      ["gel", 2],
      ["vib", 1],
    ]);
    expect(v.unavailable).toEqual([{ product: sin, quantity: 1 }]);
    expect(v.freeShipping).toMatchObject({ kind: "bar", threshold: 30_000, pct: 100 });
    expect(v.freeShipping.text).toBe("¡Listo! Tu pedido tiene envío gratis");
    expect(v.subtotal).toBe(nbsp("$ 66.300"));
    expect(v.units).toBe(4);
    expect(v.canCheckout).toBe(true);
  });

  it("GBA bajo el umbral: cuánto falta", () => {
    const v = buildCartView(cart([["gel", 1]]), products, GBA, F);
    expect(v.freeShipping).toMatchObject({
      kind: "bar",
      base: 11_900,
      threshold: 40_000,
      pct: 30,
      remaining: 28_100,
      isFree: false,
    });
    expect(v.freeShipping.text).toBe(nbsp("Te faltan $ 28.100 para el envío gratis"));
    expect(v.freeShipping.kind === "bar" && v.freeShipping.note).toBe(
      nbsp("Envío gratis desde $ 40.000 en GBA. Se calcula sobre el precio de lista."),
    );
  });

  it("Mar del Plata es Interior: sin monto, sin barra; con monto, barra del resto del país", () => {
    const v = buildCartView(cart([["vib", 1]]), products, MDP, F);
    expect(v.delivery).toBe("Envío a todo el país");
    expect(v.freeShipping).toEqual({
      kind: "none",
      text: "El envío lo pagás según la cotización para tu CP. Lo ves antes de pagar.",
    });
    const withFree = buildCartView(cart([["vib", 1]]), products, MDP, { ...F, INTERIOR: 60_000 });
    expect(withFree.freeShipping).toMatchObject({ kind: "bar", pct: 71, threshold: 60_000 });
    expect(withFree.freeShipping.kind === "bar" && withFree.freeShipping.note).toBe(
      nbsp(
        "Envío gratis desde $ 60.000 en el resto del país. Se calcula sobre el precio de lista.",
      ),
    );
    // Sin montos: los de respaldo de config (el interior también tiene).
    expect(buildCartView(cart([["vib", 1]]), products, MDP).freeShipping.kind).toBe("bar");
    expect(zoneWhere(CABA)).toBe("CABA");
  });

  it("barra de la ficha: el carrito más este producto", () => {
    const inCart = buildCartView(cart([["gel", 1]]), products, GBA, F);
    expect(inCart.listBase).toBe(11_900);
    // Ya está en el carrito: la barra del carrito tal cual.
    expect(productFreeShipping(inCart, gel, GBA, F)).toEqual(inCart.freeShipping);
    // Sumándolo: 11.900 + 42.500 ya pasa los 40.000.
    expect(productFreeShipping(inCart, vib, GBA, F)).toMatchObject({
      isFree: true,
      text: "Con este producto, tu pedido tiene envío gratis",
    });
    const empty = buildCartView(cart([]), products, GBA, F);
    expect(productFreeShipping(empty, gel, GBA, F).text).toBe(
      nbsp("Sumando este producto, te faltan $ 28.100 para el envío gratis"),
    );
    // Zona sin envío gratis: sin barra.
    expect(productFreeShipping(empty, gel, MDP, F).kind).toBe("none");
  });

  it("más unidades que el stock de SM → la línea queda afuera; tope de cantidad", () => {
    const over = buildCartView(cart([["vib", 9]]), products, CABA);
    expect(over.unavailable).toEqual([{ product: vib, quantity: 9 }]);
    expect(over.canCheckout).toBe(false);
    const max = buildCartView(cart([["gel", MAX_LINE_QTY]]), products, CABA);
    expect(max.items[0]!.canAdd).toBe(false);
    expect(buildCartView(cart([["gel", 1]]), products, CABA).items[0]!.canAdd).toBe(true);
  });

  it("descarta productos que ya no están publicados; vacío no se puede pagar", () => {
    const v = buildCartView(cart([["borrado", 1]]), products, CABA);
    expect(v.units).toBe(0);
    expect(v.items).toEqual([]);
    expect(v.canCheckout).toBe(false);
  });

  it("nunca dice 'encargo', 'tanda' ni 'cadete'", () => {
    const v = buildCartView(cart([["gel", 1]]), products, CABA);
    expect(JSON.stringify(v)).not.toMatch(/encargo|tanda|cadete/i);
  });
});
