import { comboArtSrc } from "./combo-art";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { config } from "../config";
import { smProductsPageSchema } from "../sm/schemas";
import { CATEGORIES, categoryBySlug, isCategory, silhouetteFor } from "./categories";
import { BY_REFERENCE, imagesToDownload, storagePath, syncImages } from "./images";
import {
  effectiveMarginPct,
  isConsumableCategory,
  minFixedPrice,
  parseFixedPrice,
  parseMargin,
  parseSelection,
  priceFor,
  referenceCost,
  referenceSuggested,
} from "./curate";
import { mapSmProduct, slugify, uniqueSlug } from "./import";
import { toCatalogProduct } from "./queries";

const fixture = JSON.parse(readFileSync("tests/fixtures/sm/products.json", "utf8"));
const now = new Date("2026-11-25T12:00:00Z");

describe("schema de producto de SM", () => {
  it("valida el ejemplo de la doc oficial", () => {
    const page = smProductsPageSchema.parse(fixture);
    expect(page.data.items).toHaveLength(2);
  });
  it("medidas incompletas (como manda la API real) quedan en null", () => {
    const p = structuredClone(fixture);
    p.data.items[0].dimensionesCm = { largo: null, ancho: null, alto: null };
    p.data.items[1].dimensionesCm = { largo: 15, ancho: null, alto: 5 };
    const [a, b] = smProductsPageSchema.parse(p).data.items;
    expect(a.dimensionesCm).toBeNull();
    expect(b.dimensionesCm).toBeNull();
  });
  it("rechaza estados desconocidos y stock negativo", () => {
    const bad = structuredClone(fixture);
    bad.data.items[0].estado = "raro";
    expect(smProductsPageSchema.safeParse(bad).success).toBe(false);
    bad.data.items[0].estado = "disponible";
    bad.data.items[0].stock = -1;
    expect(smProductsPageSchema.safeParse(bad).success).toBe(false);
  });
});

describe("importación desde SM", () => {
  const [a, b] = smProductsPageSchema.parse(fixture).data.items;

  it("crea un borrador sin publicar y sin categoría", () => {
    const m = mapSmProduct(a, { now });
    expect(m.draft).toEqual({
      slug: "producto-de-ejemplo",
      name: "Producto de ejemplo",
      price: 24_990, // sugerido de SM (con margen daría 24.600)
      category: "sin-categoria",
      brand: "Marca X",
      isConsumable: false,
      published: false,
    });
  });

  it("dos ofertas (dropship y stock) con el costo en pesos enteros", () => {
    const m = mapSmProduct(a, { now });
    expect(m.offers.map((o) => o.mode)).toEqual(["DROPSHIP", "STOCK"]);
    expect(m.offers[0]).toMatchObject({
      supplierSku: "ABC123",
      cost: 18_743,
      stock: 12,
      stockState: "disponible",
      suggested: 24_990,
      syncedAt: now,
      weightGr: 350,
    });
  });

  it("ordena las fotos por `orden`", () => {
    expect(mapSmProduct(a, { now }).images.map((i) => i.sourceUrl.slice(-8))).toEqual([
      "abc.webp",
      "def.webp",
    ]);
  });

  it("tolera campos informativos nulos y guarda la campaña", () => {
    const m = mapSmProduct(b, { now });
    expect(m.draft.brand).toBeNull();
    expect(m.offers[0]).toMatchObject({
      supplierSku: "XYZ 789",
      weightGr: null,
      dimensions: null,
      campaign: { nombre: "Campaña de ejemplo", descuentoPct: 30, hasta: "2026-12-31" },
    });
    expect(m.images).toEqual([]);
  });
});

describe("slugs", () => {
  it("sin tildes ni símbolos", () => {
    expect(slugify("Vibrador Nocturno Ñandú 3.0")).toBe("vibrador-nocturno-nandu-3-0");
    expect(slugify("  ¡Gel!  ")).toBe("gel");
    expect(slugify("a".repeat(100)).length).toBe(80);
  });
  it("si el slug está tomado, agrega el SKU y después un número", () => {
    const taken = new Set(["gel", "gel-abc1"]);
    expect(uniqueSlug("Gel", "ABC1", (s) => taken.has(s))).toBe("gel-abc1-2");
    expect(uniqueSlug("Gel", "Z9", (s) => taken.has(s))).toBe("gel-z9");
    expect(uniqueSlug("Aceite", "Z9", (s) => taken.has(s))).toBe("aceite");
    expect(uniqueSlug("¡¡!!", "Z9", () => false)).toBe("z9");
  });
});

describe("categorías", () => {
  it("las diez de Brai (09/12), con silueta", () => {
    expect(CATEGORIES.map((c) => c.slug)).toEqual([
      "succionadores",
      "vibradores",
      "dildos",
      "anal",
      "para-el",
      "parejas",
      "fetiche-bdsm",
      "lubricantes",
      "cuidado-y-bienestar",
      "lenceria",
    ]);
    expect(isCategory("parejas")).toBe(true);
    expect(isCategory("kits")).toBe(false);
    expect(isCategory("sin-categoria")).toBe(false);
    expect(categoryBySlug("lenceria")?.name).toBe("Lencería");
    expect(silhouetteFor("lubricantes")).toBe("sh-bottle");
    expect(silhouetteFor("otra")).toBe("sh-x");
  });
});

describe("fotos: una sola descarga por URL", () => {
  const imgs = [
    { sourceUrl: "https://cdn.example/a.webp", position: 1 },
    { sourceUrl: "https://cdn.example/b.webp", position: 2 },
    { sourceUrl: "https://cdn.example/a.webp", position: 3 },
  ];

  it("saltea las que ya tenemos y las repetidas", () => {
    expect(imagesToDownload(imgs, ["https://cdn.example/b.webp"])).toEqual([imgs[0]]);
  });

  it("ruta neutra y estable por URL", async () => {
    const p1 = await storagePath("https://cdn.example/a.webp", "image/webp");
    expect(p1).toMatch(/^p\/[0-9a-f]{32}\.webp$/);
    expect(await storagePath("https://cdn.example/a.webp", "image/webp; q=1")).toBe(p1);
    await expect(storagePath("x", "text/html")).rejects.toThrow(/no soportado/);
  });

  it("descarga y sube solo lo que falta; informa fallas sin cortar", async () => {
    const download = vi.fn(async (url: string) => {
      if (url.includes("b.webp")) throw new Error("timeout");
      return { body: new ArrayBuffer(1), contentType: "image/webp" };
    });
    const upload = vi.fn(async (path: string) => `https://blob.example/${path}`);
    const r = await syncImages(
      [...imgs, { sourceUrl: "http://inseguro/c.webp", position: 4 }],
      [],
      { download, upload },
    );
    expect(download).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(r.stored).toEqual([
      { sourceUrl: imgs[0].sourceUrl, url: expect.stringMatching(/^https:\/\/blob/), position: 1 },
    ]);
    expect(r.failed).toEqual([
      { sourceUrl: imgs[1].sourceUrl, error: "timeout" },
      { sourceUrl: "http://inseguro/c.webp", error: "Solo se aceptan URLs https" },
    ]);
  });

  it("por referencia: guarda la URL del proveedor sin descargar ni subir", async () => {
    const r = await syncImages(
      [...imgs, { sourceUrl: "http://inseguro/c.webp", position: 4 }],
      [imgs[1].sourceUrl],
      BY_REFERENCE,
    );
    expect(r.stored).toEqual([
      { sourceUrl: imgs[0].sourceUrl, url: imgs[0].sourceUrl, position: 1 },
    ]);
    expect(r.failed).toEqual([
      { sourceUrl: "http://inseguro/c.webp", error: "Solo se aceptan URLs https" },
    ]);
  });

  it("informa errores que no son Error", async () => {
    const r = await syncImages([imgs[0]], [], {
      download: async () => {
        throw "boom";
      },
      upload: async () => "",
    });
    expect(r.failed[0].error).toBe("boom");
  });
});

describe("producto de catálogo", () => {
  const row = {
    id: "p1",
    slug: "gel-base-agua",
    name: "Gel base agua",
    description: null,
    price: 11_900,
    marginPct: null,
    fixedPrice: null,
    pricedCost: null,
    category: "lubricantes",
    brand: null,
    isConsumable: true,
    published: true,
    featured: false,
    createdAt: now,
    updatedAt: now,
    images: [],
    offers: [
      {
        id: "o1",
        productId: "p1",
        supplier: "SM" as const,
        supplierSku: "S1",
        mode: "DROPSHIP" as const,
        cost: 5_000,
        stock: 2,
        stockState: "bajo_stock",
        suggested: null,
        campaign: null,
        weightGr: null,
        dimensions: null,
        vatPct: null,
        syncedAt: now,
      },
    ],
    components: [] as Parameters<typeof toCatalogProduct>[0]["components"],
  };

  it("arma la entrada de availability con las ofertas de SM (el stock propio no cuenta)", () => {
    const p = toCatalogProduct(row, now);
    expect(p.availabilityInput).toEqual({
      offers: [{ supplier: "SM", mode: "DROPSHIP", stock: 2 }],
    });
    expect(p.silhouette).toBe("sh-bottle");
    expect(p.lowStock).toBe(true);
  });

  it("oferta de SM vieja (sync caído) → sin stock y sin 'últimas unidades'", () => {
    const later = new Date(now.getTime() + (config.sm.staleHours + 1) * 3_600_000);
    const p = toCatalogProduct(row, later);
    expect(p.availabilityInput.offers).toEqual([{ supplier: "SM", mode: "DROPSHIP", stock: 0 }]);
    expect(p.lowStock).toBe(false);
  });

  it("combo: stock y fotos de los componentes; sin fotos propias usa las de ellos", () => {
    const part = (id: string, stock: number, img: string) => ({
      ...row,
      id,
      images: [{ id: `i-${id}`, productId: id, url: img, sourceUrl: null, position: 1 }],
      offers: [{ ...row.offers[0]!, id: `o-${id}`, productId: id, supplierSku: id, stock }],
    });
    const combo = {
      ...row,
      id: "c1",
      offers: [],
      components: [
        { comboId: "c1", productId: "a", quantity: 1, product: part("a", 5, "/a.jpg") },
        { comboId: "c1", productId: "b", quantity: 2, product: part("b", 5, "/b.jpg") },
      ],
    };
    const p = toCatalogProduct(combo, now);
    expect(p.availabilityInput.offers).toEqual([{ supplier: "SM", mode: "DROPSHIP", stock: 2 }]);
    expect(p.lowStock).toBe(true);
    expect(p.images).toEqual([
      { url: comboArtSrc("c1", ["i-a", "i-b"]), position: 1 },
      { url: "/img/i-a", position: 2 },
      { url: "/img/i-b", position: 3 },
    ]);
    expect(p.images[0]!.url).toMatch(/^\/img\/combo\/c1\/[a-z0-9]+$/);

    const own = toCatalogProduct(
      {
        ...combo,
        images: [
          {
            id: "x",
            productId: "c1",
            url: "/c.jpg",
            sourceUrl: null,
            position: 1,
          },
        ],
      },
      now,
    );
    expect(own.images).toEqual([{ url: "/img/x", position: 1 }]);

    const broken = toCatalogProduct(
      {
        ...combo,
        components: [
          { ...combo.components[0]!, product: { ...part("a", 5, "/a.jpg"), offers: [] } },
        ],
      },
      now,
    );
    expect(broken.availabilityInput.offers).toEqual([]);

    // Partes sin fotos: sin imagen armada (queda la silueta).
    const noPhotos = toCatalogProduct(
      {
        ...combo,
        components: [
          { ...combo.components[0]!, product: { ...part("a", 5, "/a.jpg"), images: [] } },
        ],
      },
      now,
    );
    expect(noPhotos.images).toEqual([]);
  });
});

describe("curado del catálogo", () => {
  it("lee la selección copiada (tab, ; o ,) con margen opcional", () => {
    const { lines, errors } = parseSelection(
      "# comentario\nA1\tvibradores\nB2;lubricantes;40%\n\nC3,anal,default\nD4    parejas    \n",
    );
    expect(errors).toEqual([]);
    expect(lines).toEqual([
      { sku: "A1", category: "vibradores", marginPct: null },
      { sku: "B2", category: "lubricantes", marginPct: 40 },
      { sku: "C3", category: "anal", marginPct: null },
      { sku: "D4", category: "parejas", marginPct: null },
    ]);
  });
  it("informa líneas inválidas sin cortar", () => {
    const { lines, errors } = parseSelection(
      "\tanal\nA1\tjuguetes\nA2\tanal\tmucho\nA3\tanal\nA3\tparejas",
    );
    expect(lines.map((l) => l.sku)).toEqual(["A3"]);
    expect(errors).toEqual([
      "línea 1: falta el SKU",
      'línea 2: categoría desconocida "juguetes"',
      'línea 3: margen inválido "mucho"',
      "línea 5: SKU repetido A3",
    ]);
  });
  it("margen: vacío o default = el de la categoría", () => {
    expect(parseMargin("")).toBeNull();
    expect(parseMargin("default")).toBeNull();
    expect(parseMargin(" 35 % ")).toBe(35);
    expect(parseMargin("-5")).toBeUndefined();
  });
  it("precio según categoría y margen propio, con el menor costo de SM", () => {
    const offers = [{ cost: 10_000 }, { cost: 12_000 }];
    expect(priceFor({ offers, category: "vibradores", marginPct: null })).toBe(13_090);
    expect(priceFor({ offers, category: "lubricantes", marginPct: null })).toBe(15_790);
    expect(priceFor({ offers, category: "lubricantes", marginPct: 30 })).toBe(13_690);
    expect(priceFor({ offers: [], category: "anal", marginPct: null })).toBeNull();
    expect(referenceCost([])).toBeNull();
  });
  it("precio fijo: gana sobre el margen", () => {
    const offers = [{ cost: 5_829 }];
    expect(priceFor({ offers, category: "lubricantes", marginPct: 30, fixedPrice: 8_990 })).toBe(
      8_990,
    );
    expect(priceFor({ offers, category: "lubricantes", marginPct: null, fixedPrice: null })).toBe(
      9_190,
    );
  });
  it("precio público sugerido de SM: es el piso del precio con margen (Brai, 18/12)", () => {
    // Costo 40 % del sugerido (juguetes): con 70 % de margen daría 17.850; gana el sugerido.
    const offers = [{ cost: 10_000, suggested: 24_990 }];
    expect(priceFor({ offers, category: "vibradores", marginPct: 70 })).toBe(24_990);
    expect(priceFor({ offers, category: "vibradores", marginPct: 150 })).toBe(26_290);
    // Sugerido sin terminar en 90 → el …90 más cercano.
    expect(
      priceFor({
        offers: [{ cost: 5_000, suggested: 10_716 }],
        category: "lenceria",
        marginPct: null,
      }),
    ).toBe(10_690);
    // El precio fijo sigue ganando.
    expect(priceFor({ offers, category: "vibradores", marginPct: null, fixedPrice: 19_990 })).toBe(
      19_990,
    );
    expect(referenceSuggested([{ suggested: null }, { suggested: 9_000 }])).toBe(9_000);
    expect(referenceSuggested([{}])).toBeNull();
  });
  it("lee el precio fijo", () => {
    expect(parseFixedPrice("8990")).toBe(8_990);
    expect(parseFixedPrice("$ 8.990")).toBe(8_990);
    expect(parseFixedPrice("auto")).toBeNull();
    expect(parseFixedPrice("0")).toBeUndefined();
    expect(parseFixedPrice("8,99")).toBeUndefined();
  });
  it("mínimo = costo + comisión de MP; margen real ya descontado MP", () => {
    expect(minFixedPrice([{ cost: 9_500 }])).toBe(10_000);
    expect(minFixedPrice([])).toBeNull();
    expect(effectiveMarginPct(10_000, [{ cost: 9_500 }])).toBe(0);
    expect(effectiveMarginPct(8_990, [{ cost: 5_829 }])).toBe(46.5);
    expect(effectiveMarginPct(8_990, [])).toBeNull();
  });
  it("solo lubricantes es consumible", () => {
    expect(isConsumableCategory("lubricantes")).toBe(true);
    expect(isConsumableCategory("cuidado-y-bienestar")).toBe(true);
    expect(isConsumableCategory("parejas")).toBe(false);
  });
});
