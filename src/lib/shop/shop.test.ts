import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "../catalog/queries";
import { formatMoney, pluralize } from "./format";
import {
  EMPTY_CART,
  MAX_CART_LINES,
  MAX_LINE_QTY,
  cartUnits,
  changeQty,
  normalizeCp,
  parseCart,
  parseZone,
  serializeCart,
  serializeZone,
  setQty,
  zoneFromCp,
  zoneLabel,
} from "./session";
import {
  deliveryNote,
  filterCatalog,
  categoryCovers,
  homeCombos,
  homePicks,
  productBadge,
  shippingCopy,
  ambaFreeText,
  stockFirst,
} from "./view";

const product = (p: Partial<CatalogProduct> & { sm?: number } = {}): CatalogProduct => ({
  id: p.id ?? "p1",
  slug: "p",
  name: "Producto",
  description: null,
  price: p.price ?? 54_900,
  category: "succionadores",
  brand: null,
  featured: p.featured ?? false,
  combo: p.combo ?? false,
  images: p.images ?? [],
  silhouette: "sh-glow",
  lowStock: false,
  availabilityInput: { offers: [{ supplier: "SM", mode: "DROPSHIP", stock: p.sm ?? 0 }] },
});

const MDP = { zone: "INTERIOR", cp: "7600" } as const; // Mar del Plata es Interior
const CABA = { zone: "AMBA", cp: "1425" } as const;
const GBA = { zone: "AMBA", cp: "1640" } as const;
const INT = { zone: "INTERIOR", cp: "5000" } as const;

describe("formato", () => {
  it("pesos con punto de miles", () => {
    expect(formatMoney(54_900)).toBe("$\u00a054.900");
    expect(formatMoney(1_234_567)).toBe("$\u00a01.234.567");
    expect(formatMoney(900)).toBe("$\u00a0900");
    expect(formatMoney(-5_490)).toBe("− $\u00a05.490");
  });
  it("plural", () => {
    expect(pluralize(1, "producto", "productos")).toBe("1 producto");
    expect(pluralize(3, "producto", "productos")).toBe("3 productos");
  });
});

describe("cookie de zona", () => {
  it("normaliza el CP", () => {
    expect(normalizeCp(" 7600 ")).toBe("7600");
    expect(normalizeCp("B7600")).toBe("7600");
    expect(normalizeCp("C1425ABC")).toBe("1425");
    expect(normalizeCp("76")).toBeNull();
    expect(normalizeCp("0999")).toBeNull();
    expect(normalizeCp("hola")).toBeNull();
  });
  it("zona por CP (sin cotización: GBA cae en Interior; Mar del Plata es Interior)", () => {
    expect(zoneFromCp("7600")).toEqual(MDP);
    expect(zoneFromCp("1425")).toEqual(CABA);
    expect(zoneFromCp("1640").zone).toBe("INTERIOR");
  });
  it("ida y vuelta, y descarta basura", () => {
    expect(parseZone(serializeZone(MDP))).toEqual(MDP);
    expect(parseZone(undefined)).toBeNull();
    expect(parseZone("MARTE:7600")).toBeNull();
    expect(parseZone("INTERIOR:76")).toBeNull();
    expect(parseZone("MDP:7600")).toBeNull(); // cookie vieja: se vuelve a pedir el CP
  });
  it("etiqueta", () => {
    expect([MDP, CABA, GBA, INT].map(zoneLabel)).toEqual(["Interior", "CABA", "GBA", "Interior"]);
  });
});

describe("cookie de carrito", () => {
  it("ida y vuelta", () => {
    const c = { lines: [{ id: "a", qty: 2 }] };
    expect(parseCart(serializeCart(c))).toEqual(c);
    // Cookie vieja con "todo junto" (MdP): se lee igual y se ignora.
    expect(parseCart(JSON.stringify({ l: [["a", 2]], j: 1 }))).toEqual(c);
  });
  it("cookie vacía, rota o fuera de rango → carrito vacío", () => {
    expect(parseCart(undefined)).toEqual(EMPTY_CART);
    expect(parseCart("{no es json")).toEqual(EMPTY_CART);
    expect(parseCart(JSON.stringify({ l: [["a", 0]], j: 0 }))).toEqual(EMPTY_CART);
    expect(parseCart(JSON.stringify({ l: [["a", MAX_LINE_QTY + 1]], j: 0 }))).toEqual(EMPTY_CART);
  });
  it("sumar, restar, fijar y quitar", () => {
    let c = changeQty(EMPTY_CART, "a", 1);
    c = changeQty(c, "a", 2);
    c = changeQty(c, "b", 1);
    expect(c.lines).toEqual([
      { id: "a", qty: 3 },
      { id: "b", qty: 1 },
    ]);
    expect(cartUnits(c)).toBe(4);
    c = changeQty(c, "a", -3);
    expect(c.lines).toEqual([{ id: "b", qty: 1 }]);
    expect(setQty(c, "b", 99).lines).toEqual([{ id: "b", qty: MAX_LINE_QTY }]);
    expect(setQty(c, "b", 0).lines).toEqual([]);
  });
  it("cambiar una línea no toca las demás", () => {
    const c = {
      lines: [
        { id: "a", qty: 1 },
        { id: "b", qty: 1 },
      ],
    };
    expect(setQty(c, "b", 3).lines).toEqual([
      { id: "a", qty: 1 },
      { id: "b", qty: 3 },
    ]);
    expect(parseCart(serializeCart(c))).toEqual(c);
  });
  it("respeta el tope de líneas", () => {
    const full = {
      lines: Array.from({ length: MAX_CART_LINES }, (_, i) => ({ id: `p${i}`, qty: 1 })),
    };
    expect(changeQty(full, "otro", 1)).toBe(full);
  });
});

describe("badges (salen de availability)", () => {
  it("sin zona → pide CP y muestra precio; sin stock no se ofrece igual", () => {
    expect(productBadge(product({ sm: 3 }), null)).toEqual({
      kind: "zona",
      text: "Elegí tu zona",
      available: true,
    });
    expect(productBadge(product(), null)).toEqual({
      kind: "no",
      text: "Sin stock por ahora",
      available: false,
    });
  });
  it("todo el país por dropship; sin stock en SM → sin stock", () => {
    expect(productBadge(product({ sm: 3 }), CABA)).toEqual({
      kind: "envio",
      text: "Llega en 24 h",
      available: true,
    });
    expect(productBadge(product({ sm: 3 }), INT)).toMatchObject({
      kind: "envio",
      text: "Envío a todo el país",
    });
    expect(productBadge(product({ sm: 3 }), MDP)).toMatchObject({ text: "Envío a todo el país" });
    expect(productBadge(product(), CABA)).toEqual({
      kind: "no",
      text: "Sin stock por ahora",
      available: false,
    });
  });
});

describe("filtros del catálogo", () => {
  const items = [
    product({ id: "barato", price: 11_900, sm: 2 }),
    product({ id: "medio", price: 29_900, sm: 4 }),
    product({ id: "caro", price: 54_900 }),
  ];
  const ids = (ps: CatalogProduct[]) => ps.map((p) => p.id);

  it("por precio (rango semiabierto)", () => {
    expect(ids(filterCatalog(items, { price: "hasta-20000" }))).toEqual(["barato"]);
    expect(ids(filterCatalog(items, { price: "20000-40000" }))).toEqual(["medio"]);
    expect(ids(filterCatalog(items, { price: "mas-de-40000" }))).toEqual(["caro"]);
  });
  it("sin filtro de precio → todo", () => {
    expect(filterCatalog(items, {})).toBe(items);
  });
});

describe("orden del catálogo", () => {
  const ids = (ps: CatalogProduct[]) => ps.map((p) => p.id);
  const items = [
    product({ id: "a", sm: 0 }),
    product({ id: "b", sm: 3, featured: true }),
    product({ id: "c", sm: 0, featured: true }),
    product({ id: "d", sm: 1 }),
    product({ id: "e", sm: 2, featured: true }),
  ];

  it("sin stock al final, sin cambiar el orden dentro de cada grupo", () => {
    expect(ids(stockFirst(items))).toEqual(["b", "d", "e", "a", "c"]);
  });
  it("home: solo con stock, destacados primero y se completa con el resto", () => {
    expect(ids(homePicks(items, 4))).toEqual(["b", "e", "d"]);
    expect(ids(homePicks(items, 2))).toEqual(["b", "e"]);
    expect(homePicks([product({ sm: 0, featured: true })], 4)).toEqual([]);
  });
  it("home, pestaña principal: solo los destacados con stock", () => {
    expect(ids(homePicks(items, 4, true))).toEqual(["b", "e"]);
    // Si ningún destacado tiene stock, se completa igual que en las pestañas.
    expect(
      ids(
        homePicks(
          items.filter((p) => !p.featured),
          4,
          true,
        ),
      ),
    ).toEqual(["d"]);
  });
  it("portada de categoría: la elegida, si no un destacado con stock, si no uno con stock", () => {
    const img = (id: string) => [{ url: `/img/${id}`, position: 1 }];
    const ps = [
      product({ id: "s1", sm: 0, images: img("s1") }),
      product({ id: "s2", sm: 2, images: img("s2") }),
      product({ id: "s3", sm: 2, featured: true, images: img("s3") }),
      product({ id: "c", sm: 2, combo: true, featured: true, images: img("c") }),
      product({ id: "v1", sm: 0, images: img("v1") }),
    ].map((p) => (p.id.startsWith("v") ? { ...p, category: "vibradores" } : p));
    expect(categoryCovers(ps, {})).toEqual({ succionadores: "/img/s3", vibradores: "/img/v1" });
    expect(categoryCovers(ps, { succionadores: "p" })).toMatchObject({ succionadores: "/img/s1" });
    expect(categoryCovers(ps.slice(0, 2), {})).toMatchObject({ succionadores: "/img/s2" });
    expect(categoryCovers([], {})).toEqual({});
  });
  it("combos con stock", () => {
    const combos = [
      product({ id: "c1", combo: true, sm: 3 }),
      product({ id: "c2", combo: true }),
      product({ id: "x", sm: 3 }),
    ];
    expect(ids(homeCombos(combos, 4))).toEqual(["c1"]);
  });
  it("combos en el orden elegido; los que no están en la lista, después", () => {
    const c = (id: string, slug: string) => ({ ...product({ id, combo: true, sm: 3 }), slug });
    const list = [
      c("nuevo", "combo-nuevo"),
      c("el", "combo-para-el-masturbador"),
      c("g", "combo-punto-g-vibrador"),
      c("frio", "combo-frio-y-calor-geles"),
      c("otro", "combo-otro"),
    ];
    const order = ["combo-frio-y-calor", "combo-punto-g", "combo-para-el"];
    expect(ids(homeCombos(list, 8, order))).toEqual(["frio", "g", "el", "nuevo", "otro"]);
    expect(ids(homeCombos(list, 2, order))).toEqual(["frio", "g"]);
    expect(homeCombos(list, 8).map((p) => p.slug)).toEqual([
      "combo-frio-y-calor-geles",
      "combo-punto-g-vibrador",
      "combo-para-el-masturbador",
      "combo-nuevo",
      "combo-otro",
    ]);
  });
});

describe("textos de envío", () => {
  it("montos vigentes según zona", () => {
    const F = { CABA: 30_000, GBA: 40_000, INTERIOR: 60_000 };
    expect(shippingCopy(null, F).title).toBe("envío gratis según tu zona");
    expect(shippingCopy(MDP, F).title).toBe("gratis desde $\u00a060.000");
    expect(shippingCopy(CABA, F).title).toBe("gratis desde $\u00a030.000");
    expect(shippingCopy(GBA, F).title).toBe("gratis desde $\u00a040.000");
    expect(shippingCopy(CABA, F).text).toMatch(
      /desde \$\u00a030\.000 en CABA y desde \$\u00a040\.000 en GBA/,
    );
    // Sin monto en la zona.
    const none = { CABA: null, GBA: 40_000, INTERIOR: null };
    expect(shippingCopy(INT, none).title).toBe("envíos a todo el país");
    expect(shippingCopy(CABA, none).title).toBe("llega en 24 h");
    expect(ambaFreeText({ CABA: null, GBA: null, INTERIOR: 1 })).toBe("");
    expect(deliveryNote(productBadge(product({ sm: 2 }), INT), INT, none).text).toMatch(
      /^Pagás el costo/,
    );
    expect(deliveryNote(productBadge(product({ sm: 2 }), INT), INT, F).text).toMatch(
      /^Gratis desde \$\u00a060\.000/,
    );
    // Sin montos: los de respaldo de config.
    expect(shippingCopy(GBA).title).toContain("50.000");
  });
  it("caja de envío de la ficha", () => {
    const note = (p: CatalogProduct, z: Parameters<typeof productBadge>[1]) =>
      deliveryNote(productBadge(p, z), z).title;
    expect(note(product(), null)).toBe("Elegí tu zona para ver el envío");
    expect(note(product(), INT)).toBe("Sin stock por ahora");
    expect(note(product({ sm: 2 }), MDP)).toBe("Envío a todo el país");
    expect(note(product({ sm: 2 }), CABA)).toBe("Llega en 24 h");
    expect(note(product({ sm: 2 }), INT)).toBe("Envío a todo el país");
  });
  it("nunca dice 'encargo' ni 'recargo' de cara al cliente", () => {
    const all = [null, MDP, CABA, GBA, INT].flatMap((z) => [
      ...Object.values(shippingCopy(z)),
      ...[product({ sm: 1 }), product()].flatMap((p) =>
        Object.values(deliveryNote(productBadge(p, z), z)),
      ),
    ]);
    expect(all.join(" ")).not.toMatch(/encargo|recargo|inter[eé]s|cadete|mar del plata/i);
  });
});
