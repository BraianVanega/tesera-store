import { describe, expect, it } from "vitest";
import { comboOffer, COMBO_SKU, expandSmLines, parseComponents, smRecipe } from "./combo";

const offer = (sku: string, stock: number, cost: number, stockState: string | null = null) => ({
  mode: "DROPSHIP" as const,
  supplierSku: sku,
  stock,
  cost,
  stockState,
});

describe("combo: oferta sintética", () => {
  it("stock = combos completos; costo = suma × cantidad", () => {
    const o = comboOffer([
      { quantity: 1, offers: [offer("A", 7, 10_000)] },
      { quantity: 2, offers: [{ ...offer("B", 9, 2_000), mode: "STOCK" }, offer("B", 9, 2_000)] },
    ]);
    expect(o).toEqual({
      supplier: "SM",
      mode: "DROPSHIP",
      stock: 4,
      cost: 14_000,
      supplierSku: COMBO_SKU,
      stockState: "disponible",
    });
  });

  it("un componente agotado agota el combo; bajo stock se avisa", () => {
    expect(comboOffer([{ quantity: 2, offers: [offer("A", 1, 1)] }])?.stockState).toBe("agotado");
    expect(comboOffer([{ quantity: 1, offers: [offer("A", -3, 1)] }])?.stock).toBe(0);
    expect(
      comboOffer([{ quantity: 1, offers: [offer("A", 3, 1, "bajo_stock")] }])?.stockState,
    ).toBe("bajo_stock");
  });

  it("sin componentes o sin oferta dropship → null", () => {
    expect(comboOffer([])).toBeNull();
    expect(
      comboOffer([{ quantity: 1, offers: [{ ...offer("A", 3, 1), mode: "STOCK" }] }]),
    ).toBeNull();
  });
});

describe("combo: líneas para SM", () => {
  const plain = { offers: [offer("A", 1, 1)], components: [] };
  const combo = {
    offers: [],
    components: [
      { quantity: 1, offers: [offer("A", 1, 1)] },
      { quantity: 2, offers: [offer("B", 1, 1)] },
    ],
  };

  it("receta: el SKU propio o las partes del combo", () => {
    expect(smRecipe(plain)).toEqual([{ sku: "A", quantity: 1 }]);
    expect(smRecipe(combo)).toEqual([
      { sku: "A", quantity: 1 },
      { sku: "B", quantity: 2 },
    ]);
    expect(smRecipe({ offers: [], components: [] })).toBeNull();
    expect(smRecipe({ offers: [], components: [{ quantity: 1, offers: [] }] })).toBeNull();
  });

  it("desarma los combos y suma SKUs repetidos; informa productos sin receta", () => {
    const recipes = new Map([
      ["p", smRecipe(plain)],
      ["c", smRecipe(combo)],
      ["x", null],
    ]);
    expect(
      expandSmLines(
        [
          { productId: "c", quantity: 2 },
          { productId: "p", quantity: 1 },
          { productId: "x", quantity: 1 },
          { productId: "?", quantity: 1 },
        ],
        recipes,
      ),
    ).toEqual({
      lines: [
        { sku: "A", quantity: 3 },
        { sku: "B", quantity: 4 },
      ],
      missing: ["x", "?"],
    });
  });
});

describe("combo: componentes escritos a mano", () => {
  it("SKU y cantidad (opcional, acepta x2)", () => {
    expect(parseComponents("C9018 1\n\n  ab-12 x2 \nZZ")).toEqual({
      items: [
        { sku: "C9018", quantity: 1 },
        { sku: "ab-12", quantity: 2 },
        { sku: "ZZ", quantity: 1 },
      ],
      errors: [],
    });
  });

  it("informa líneas inválidas, cantidades fuera de rango y repetidos", () => {
    expect(parseComponents("A 1 2\nB 0\nC 21\nD\nd 3").errors).toEqual([
      'línea 1: escribí "SKU cantidad"',
      "línea 2: cantidad entre 1 y 20",
      "línea 3: cantidad entre 1 y 20",
      "línea 5: SKU repetido d",
    ]);
    expect(parseComponents("  \n").errors).toEqual(["Agregá al menos un producto."]);
  });
});
