import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  costChanged,
  DEFAULT_RULE,
  priceFor,
  profitBreakdown,
  rulesFromRows,
  suggestCategory,
} from "../catalog/curate";
import { hasRole, resolveAccess, type PanelUser } from "./access";
import {
  fieldErrors,
  filtersQuery,
  parseCatalogFilters,
  readBulkForm,
  readComboForm,
  readComponentsForm,
  readMarginsForm,
  readProductForm,
  readPricesForm,
  MAX_PRICE_ROWS,
} from "./catalog-forms";

const owner: PanelUser = { id: "u1", email: "brai@example.com", role: "OWNER" };
const operator: PanelUser = { id: "u2", email: "eric@example.com", role: "OPERATOR" };

describe("acceso al panel", () => {
  it("OWNER puede todo; OPERATOR solo lo suyo", () => {
    expect(hasRole("OWNER", "OWNER")).toBe(true);
    expect(hasRole("OWNER", "OPERATOR")).toBe(true);
    expect(hasRole("OPERATOR", "OPERATOR")).toBe(true);
    expect(hasRole("OPERATOR", "OWNER")).toBe(false);
  });

  const deps = (email: string | null | undefined, user: PanelUser | null) => ({
    sessionEmail: async () => email,
    findUser: async (e: string) => (user && user.email === e ? user : null),
  });

  it("sin sesión → login", async () => {
    expect(await resolveAccess("OWNER", deps(null, owner))).toEqual({
      ok: false,
      reason: "no-session",
    });
    expect(await resolveAccess("OWNER", deps(undefined, owner))).toMatchObject({ ok: false });
  });
  it("con sesión: compara el email en minúsculas contra la base", async () => {
    expect(await resolveAccess("OWNER", deps("Brai@Example.com", owner))).toEqual({
      ok: true,
      user: owner,
    });
  });
  it("usuario sacado de la allowlist o rol insuficiente → prohibido", async () => {
    expect(await resolveAccess("OWNER", deps("brai@example.com", null))).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await resolveAccess("OWNER", deps("eric@example.com", operator))).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await resolveAccess("OPERATOR", deps("eric@example.com", operator))).toMatchObject({
      ok: true,
    });
  });
});

describe("reglas de precio desde la base", () => {
  it("las filas pisan la config; lo que falta sale de la config", () => {
    const rules = rulesFromRows([
      { category: DEFAULT_RULE, marginPct: 30 },
      { category: "vibradores", marginPct: 40 },
    ]);
    expect(rules.defaultMarginPct).toBe(30);
    expect(rules.marginPctByCategory.vibradores).toBe(40);
    expect(rules.marginPctByCategory.lubricantes).toBe(50); // de config.listPrice
    expect(rulesFromRows([]).defaultMarginPct).toBe(25);
  });
  it("priceFor usa las reglas que recibe", () => {
    const rules = rulesFromRows([{ category: "vibradores", marginPct: 40 }]);
    const offers = [{ cost: 10_000 }];
    expect(priceFor({ offers, category: "vibradores", marginPct: null }, rules)).toBe(14_700);
    expect(priceFor({ offers, category: "anal", marginPct: null }, rules)).toBe(13_125);
  });
  it("costo nuevo: solo si se conoce el costo con el que se calculó", () => {
    expect(costChanged({ pricedCost: 10_000, offers: [{ cost: 11_000 }] })).toBe(true);
    expect(costChanged({ pricedCost: 10_000, offers: [{ cost: 10_000 }] })).toBe(false);
    expect(costChanged({ pricedCost: null, offers: [{ cost: 11_000 }] })).toBe(false);
    expect(costChanged({ pricedCost: 10_000, offers: [] })).toBe(false);
  });
  it("ganancia con tarjeta, transferencia y dropship", () => {
    expect(profitBreakdown(13_125, [{ cost: 10_000 }])).toEqual({
      card: 2_469, // 13.125 × 0,95 − 10.000
      transfer: 3_125, // mismo precio, sin comisión
      dropship: 169, // − 2.300 de SM
    });
    expect(profitBreakdown(13_125, [])).toBeNull();
  });
  it("categoría sugerida por el nombre de SM", () => {
    expect(suggestCategory("HURRICANE VIBRADOR SUCCIONADOR RECARGABLE USB")).toBe("succionadores");
    expect(suggestCategory("GEL INTIMO NEUTRO 125 ML")).toBe("lubricantes");
    expect(suggestCategory("ANAL PLUG LUNA METAL SMALL GOLDEN")).toBe("anal");
    expect(suggestCategory("BODY DE ENCAJE CRUZADO TALLE UNICO NEGRO")).toBe("lenceria");
    expect(suggestCategory("RABBIT VIBRATOR ECLIPSE")).toBe("vibradores");
    expect(suggestCategory("BONDAGE KIT NEGRO / C9018")).toBe("fetiche-bdsm");
    expect(suggestCategory("ANILLO VIBRADOR RECARGABLE")).toBe("para-el");
    expect(suggestCategory("MASTURBADOR VAGINA REALISTICA")).toBe("para-el");
    expect(suggestCategory("DILDO REALISTICO 18 CM")).toBe("dildos");
    expect(suggestCategory("CINTURON CON DILDO")).toBe("parejas");
    expect(suggestCategory("JUEGO DE DADOS EROTICOS")).toBe("parejas");
    expect(suggestCategory("TOY CLEANER 100 ML")).toBe("cuidado-y-bienestar");
    expect(suggestCategory("PRESERVATIVOS PRIME X3")).toBe("cuidado-y-bienestar");
    expect(suggestCategory("ACEITE PARA MASAJES VAINILLA 60ML")).toBe("cuidado-y-bienestar");
    expect(suggestCategory("MASSAGE CANDLE LATTE - 30 GR")).toBe("cuidado-y-bienestar");
    expect(suggestCategory("MAGIC DUAL ACEITE SENSUAL PARA MASAJES Y LUBRICANTE")).toBe(
      "lubricantes",
    );
    expect(suggestCategory("COCK RINGS SET VALTOR RINGS")).toBe("para-el");
    expect(suggestCategory("BOMBA ROBINETE")).toBe("para-el");
    expect(suggestCategory("REPUESTO FUELLE MEDIANO")).toBeNull();
  });
});

describe("filtros de la lista", () => {
  it("valores válidos pasan; los inválidos vuelven al default", () => {
    expect(
      parseCatalogFilters({
        q: " gel ",
        cat: "lubricantes",
        pub: "si",
        stock: "si",
        costo: "nuevo",
        dest: "si",
        page: "3",
      }),
    ).toEqual({
      q: "gel",
      cat: "lubricantes",
      pub: "si",
      stock: "si",
      costo: "nuevo",
      dest: "si",
      page: 3,
    });
    expect(parseCatalogFilters({ cat: "otra", pub: "x", page: "-1", q: ["a", "b"] })).toEqual({
      q: "a",
      cat: "",
      pub: "",
      stock: "",
      costo: "",
      dest: "",
      page: 1,
    });
  });
  it("arma el query sin vacíos ni la página 1", () => {
    const f = parseCatalogFilters({ q: "gel", pub: "si", page: "2" });
    expect(filtersQuery(f)).toBe("?q=gel&pub=si");
    expect(filtersQuery(f, { page: 2 })).toBe("?q=gel&pub=si&page=2");
    expect(filtersQuery(parseCatalogFilters({}))).toBe("");
  });
});

const productForm = (over: Record<string, string | null> = {}) => {
  const fd = new FormData();
  const base: Record<string, string | null> = {
    id: "p1",
    name: "  Gel neutro  ",
    description: "",
    category: "lubricantes",
    pricing: "margin",
    marginPct: "",
    fixedPrice: "",
    isConsumable: "on",
    published: null,
    ...over,
  };
  for (const [k, v] of Object.entries(base)) if (v != null) fd.set(k, v);
  return fd;
};

describe("tabla de precios", () => {
  const prices = (entries: [string, string][]) => {
    const f = new FormData();
    for (const [k, v] of entries) f.append(k, v);
    return readPricesForm(f);
  };
  it("lee un precio por fila; vacío = sin cambio; ignora otros campos", () => {
    expect(
      prices([
        ["p:a", "$ 18.990"],
        ["p:b", ""],
        ["p:c", "  "],
        ["otro", "5"],
        ["p:", "100"],
      ]),
    ).toEqual({ items: [{ id: "a", fixedPrice: 18_990 }], errors: {} });
  });
  it("marca las filas inválidas sin frenar las demás", () => {
    expect(
      prices([
        ["p:a", "mucho"],
        ["p:b", "auto"],
        ["p:c", "0"],
        ["p:d", "9000"],
      ]),
    ).toEqual({
      items: [{ id: "d", fixedPrice: 9_000 }],
      errors: {
        a: "Precio inválido: un número, ej. 18990.",
        b: "Precio inválido: un número, ej. 18990.",
        c: "Precio inválido: un número, ej. 18990.",
      },
    });
  });
  it("tope de filas por envío", () => {
    const many = Array.from({ length: MAX_PRICE_ROWS + 1 }, (_, i): [string, string] => [
      `p:x${i}`,
      "1000",
    ]);
    expect(prices(many)).toEqual({
      items: [],
      errors: { form: `Máximo ${MAX_PRICE_ROWS} precios por vez.` },
    });
  });
});

describe("ficha del producto", () => {
  it("margen vacío = el de la categoría; un solo modo de precio", () => {
    const r = readProductForm(productForm({ fixedPrice: "8990" }));
    expect(r.success && r.data).toEqual({
      id: "p1",
      name: "Gel neutro",
      description: null,
      category: "lubricantes",
      marginPct: null,
      fixedPrice: null,
      isConsumable: true,
      published: false,
      featured: false,
    });
  });
  it("precio fijo", () => {
    const r = readProductForm(
      productForm({
        pricing: "fixed",
        fixedPrice: "$ 8.990",
        marginPct: "40",
        published: "on",
        featured: "on",
      }),
    );
    expect(r.success && r.data).toMatchObject({
      fixedPrice: 8_990,
      marginPct: null,
      published: true,
      featured: true,
    });
  });
  it("margen propio", () => {
    const r = readProductForm(productForm({ marginPct: "40%" }));
    expect(r.success && r.data.marginPct).toBe(40);
  });
  it("errores por campo", () => {
    const r = readProductForm(productForm({ name: "x", category: "otra" }));
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(fieldErrors(r.error)).toEqual({
        name: "El nombre es muy corto.",
        category: "Elegí una categoría.",
      });
    }
    // La validación cruzada (modo de precio) corre cuando el resto del formulario es válido.
    const f = readProductForm(productForm({ pricing: "fixed", fixedPrice: "" }));
    expect(!f.success && fieldErrors(f.error)).toEqual({ fixedPrice: "Poné el precio, ej. 8990." });
    const m = readProductForm(productForm({ marginPct: "mucho" }));
    expect(!m.success && fieldErrors(m.error).marginPct).toBe(
      "Margen inválido: un número de 0 a 999.",
    );
    const fd = productForm();
    fd.delete("description");
    fd.delete("marginPct");
    fd.delete("fixedPrice");
    expect(readProductForm(fd).success).toBe(true);
  });
});

describe("errores", () => {
  it("un error sin campo va a 'form'", () => {
    const e = new z.ZodError([{ code: "custom", path: [], message: "Algo falló.", input: null }]);
    expect(fieldErrors(e)).toEqual({ form: "Algo falló." });
  });
});

describe("acciones en lote y márgenes", () => {
  it("lote: ids + acción (+ categoría si corresponde)", () => {
    const fd = new FormData();
    fd.append("ids", "a");
    fd.append("ids", "b");
    fd.set("action", "category");
    fd.set("category", "anal");
    expect(readBulkForm(fd).data).toEqual({
      action: "category",
      ids: ["a", "b"],
      category: "anal",
    });
    fd.set("action", "publish");
    expect(readBulkForm(fd).data).toEqual({ action: "publish", ids: ["a", "b"] });
    fd.set("action", "feature");
    expect(readBulkForm(fd).data).toEqual({ action: "feature", ids: ["a", "b"] });
    const empty = new FormData();
    empty.set("action", "publish");
    expect(readBulkForm(empty).success).toBe(false);
  });
  it("márgenes: enteros de 0 a 300 para cada categoría y el general", () => {
    const fd = new FormData();
    for (const k of [
      DEFAULT_RULE,
      "succionadores",
      "vibradores",
      "anal",
      "lubricantes",
      "lenceria",
      "parejas",
    ]) {
      fd.set(k, "25");
    }
    expect(readMarginsForm(fd).data?.lubricantes).toBe(25);
    fd.set("parejas", "301");
    fd.set("anal", "2.5");
    const bad = readMarginsForm(fd);
    expect(!bad.success && fieldErrors(bad.error)).toEqual({
      anal: "Sin decimales.",
      parejas: "Máximo 300 %.",
    });
  });
});

describe("combos", () => {
  const form = (v: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, x] of Object.entries(v)) fd.set(k, x);
    return fd;
  };

  it("alta: nombre, categoría y componentes", () => {
    const r = readComboForm(
      form({ name: " Combo noche ", category: "parejas", components: "A1 1\nB2 x2" }),
    );
    expect(r.data).toEqual({
      name: "Combo noche",
      category: "parejas",
      components: [
        { sku: "A1", quantity: 1 },
        { sku: "B2", quantity: 2 },
      ],
    });
    const bad = readComboForm(new FormData());
    expect(!bad.success && fieldErrors(bad.error)).toEqual({
      name: "Invalid input: expected string, received undefined",
      category: "Elegí una categoría.",
      components: "Agregá al menos un producto.",
    });
  });

  it("componentes de un combo existente", () => {
    expect(readComponentsForm(form({ id: "c1", components: "A1 3" })).data).toEqual({
      id: "c1",
      components: [{ sku: "A1", quantity: 3 }],
    });
    expect(readComponentsForm(new FormData()).success).toBe(false);
    const bad = readComponentsForm(form({ id: "c1", components: "A1 0" }));
    expect(!bad.success && fieldErrors(bad.error)).toEqual({
      components: "línea 1: cantidad entre 1 y 20",
    });
  });
});
