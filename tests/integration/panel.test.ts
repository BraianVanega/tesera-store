/**
 * Catálogo del panel contra Postgres real (base de pruebas, se vacía en cada test).
 * Corre solo con TEST_DATABASE_URL.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMargins,
  bulkApply,
  createCombo,
  getAdminProduct,
  listAdminProducts,
  previewMargins,
  savePrice,
  savePrices,
  saveProduct,
  setComboComponents,
} from "../../src/lib/panel/catalog";
import { listPublishedByIds } from "../../src/lib/catalog/queries";
import { parseCatalogFilters, type ProductForm } from "../../src/lib/panel/catalog-forms";
import { createPrisma } from "../../src/lib/prisma";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("catálogo del panel (integración)", () => {
  let db: PrismaClient;
  const now = new Date();
  const margins = {
    _default: 25,
    succionadores: 25,
    vibradores: 25,
    anal: 25,
    lubricantes: 50,
    lenceria: 25,
    parejas: 25,
  };

  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "AuditLog", "ComboItem", "Product", "SupplierOffer", "LocalStock", "PricingRule", "User" CASCADE',
    );
    await db.pricingRule.createMany({
      data: Object.entries(margins).map(([category, marginPct]) => ({ category, marginPct })),
    });
  });

  const offer = (sku: string, cost: number, stock = 10) => ({
    supplier: "SM" as const,
    supplierSku: sku,
    mode: "DROPSHIP" as const,
    cost,
    stock,
    stockState: stock ? "disponible" : "agotado",
    syncedAt: now,
  });

  async function seed() {
    const user = await db.user.create({ data: { email: "brai@example.com", role: "OWNER" } });
    const gel = await db.product.create({
      data: {
        slug: "prime-gel",
        name: "PRIME GEL NATURAL 50 GRA",
        price: 9_181,
        pricedCost: 5_829,
        category: "lubricantes",
        isConsumable: true,
        published: true,
        offers: { create: [offer("PR-GEL", 5_829)] },
      },
    });
    const draft = await db.product.create({
      data: {
        slug: "rabbit",
        name: "RABBIT VIBRATOR ECLIPSE",
        price: 100_000,
        category: "sin-categoria",
        offers: { create: [offer("FT-880287", 76_918, 0)] },
      },
    });
    const fixed = await db.product.create({
      data: {
        slug: "plug",
        name: "ANAL PLUG LUNA",
        price: 9_990,
        fixedPrice: 9_990,
        pricedCost: 6_000,
        category: "anal",
        published: true,
        offers: { create: [offer("FT-570362", 6_662)] }, // SM subió el costo
      },
    });
    return { user, gel, draft, fixed };
  }

  const form = (over: Partial<ProductForm> & { id: string }): ProductForm => ({
    name: "PRIME GEL NATURAL 50 GRA",
    description: null,
    category: "lubricantes",
    marginPct: null,
    fixedPrice: null,
    isConsumable: true,
    published: true,
    featured: false,
    ...over,
  });

  it("lista con búsqueda por nombre o SKU, filtros y aviso de costo nuevo", async () => {
    const { fixed } = await seed();
    const all = await listAdminProducts(db, parseCatalogFilters({}));
    expect(all.total).toBe(3);
    expect(all.rows.map((r) => r.published)).toEqual([true, true, false]); // publicados primero

    const bySku = await listAdminProducts(db, parseCatalogFilters({ q: "ft-880" }));
    expect(bySku.rows.map((r) => r.name)).toEqual(["RABBIT VIBRATOR ECLIPSE"]);
    expect(bySku.rows[0].suggested).toBe("vibradores");

    const drafts = await listAdminProducts(db, parseCatalogFilters({ pub: "no" }));
    expect(drafts.total).toBe(1);
    const inStock = await listAdminProducts(db, parseCatalogFilters({ stock: "si" }));
    expect(inStock.total).toBe(2);
    const lub = await listAdminProducts(db, parseCatalogFilters({ cat: "lubricantes" }));
    expect(lub.rows[0].profit).toBe(2_893); // 9.181 × 0,95 − 5.829

    const changed = await listAdminProducts(db, parseCatalogFilters({ costo: "nuevo" }));
    expect(changed.rows.map((r) => r.id)).toEqual([fixed.id]);
    expect(changed.rows[0]).toMatchObject({ costChanged: true, fixed: true });
  });

  it("ficha: precio fijo, auditoría y costo de referencia", async () => {
    const { user, gel } = await seed();
    const r = await saveProduct(
      db,
      form({ id: gel.id, fixedPrice: 8_990, name: "Prime Gel natural 50 g" }),
      user.id,
    );
    expect(r).toEqual({ ok: true, price: 8_990 });
    const p = await db.product.findUniqueOrThrow({ where: { id: gel.id } });
    expect(p).toMatchObject({
      price: 8_990,
      fixedPrice: 8_990,
      pricedCost: 5_829,
      name: "Prime Gel natural 50 g",
    });

    const [log] = await db.auditLog.findMany({ where: { entityId: gel.id } });
    expect(log).toMatchObject({ userId: user.id, action: "product.update", entity: "Product" });
    expect(log.meta).toEqual({
      name: { from: "PRIME GEL NATURAL 50 GRA", to: "Prime Gel natural 50 g" },
      fixedPrice: { from: null, to: 8_990 },
      price: { from: 9_181, to: 8_990 },
    });

    // Guardar sin cambios no deja otro registro.
    await saveProduct(
      db,
      form({ id: gel.id, fixedPrice: 8_990, name: "Prime Gel natural 50 g" }),
      user.id,
    );
    expect(await db.auditLog.count()).toBe(1);

    const view = await getAdminProduct(db, gel.id);
    expect(view).toMatchObject({
      cost: 5_829,
      minPrice: 6_136,
      categoryMargin: 50,
      suggested: "lubricantes",
    });
    expect(await getAdminProduct(db, "no-existe")).toBeNull();
  });

  it("ficha: rechaza un precio que pierde plata y un producto que no existe", async () => {
    const { user, gel } = await seed();
    const low = await saveProduct(db, form({ id: gel.id, fixedPrice: 6_000 }), user.id);
    expect(low).toMatchObject({ ok: false, field: "fixedPrice" });
    const zero = await saveProduct(db, form({ id: gel.id, marginPct: 0 }), user.id);
    expect(zero).toMatchObject({ ok: false, field: "marginPct" }); // 5.829 × 1,05 < 5.829 / 0,95
    expect((await db.product.findUniqueOrThrow({ where: { id: gel.id } })).price).toBe(9_181);
    expect(await db.auditLog.count()).toBe(0);
    expect(await saveProduct(db, form({ id: "nope" }), user.id)).toMatchObject({ ok: false });
  });

  it("precio rápido desde la lista: solo toca el precio, con el mismo mínimo y auditoría", async () => {
    const { user, gel } = await seed();
    const before = await db.product.findUniqueOrThrow({ where: { id: gel.id } });
    expect(await savePrice(db, { id: gel.id, marginPct: 80, fixedPrice: null }, user.id)).toEqual({
      ok: true,
      price: 10_990, // 5.829 × 1,80 × 1,05 = 11.017 → …90
    });
    const after = await db.product.findUniqueOrThrow({ where: { id: gel.id } });
    expect(after).toMatchObject({
      price: 10_990,
      marginPct: 80,
      fixedPrice: null,
      name: before.name,
      category: before.category,
      published: before.published,
      featured: before.featured,
    });
    const [log] = await db.auditLog.findMany({ where: { entityId: gel.id } });
    expect(log.meta).toEqual({
      marginPct: { from: null, to: 80 },
      price: { from: 9_181, to: 10_990 },
    });
    const listed = await listAdminProducts(db, parseCatalogFilters({ q: before.name }));
    expect(listed.rows[0]).toMatchObject({ marginPct: 80, fixedPrice: null, minPrice: 6_136 });

    expect(
      await savePrice(db, { id: gel.id, marginPct: null, fixedPrice: 6_000 }, user.id),
    ).toMatchObject({ ok: false, field: "fixedPrice" });
    expect(await savePrice(db, { id: "nope", marginPct: null, fixedPrice: null }, user.id)).toEqual(
      {
        ok: false,
        error: "Ese producto ya no existe.",
      },
    );
  });

  it("tabla de precios: guarda los válidos, el que pierde plata no frena a los demás", async () => {
    const { user, gel, draft } = await seed();
    const r = await savePrices(
      db,
      [
        { id: gel.id, fixedPrice: 12_990 },
        { id: draft.id, fixedPrice: 1_000 }, // por debajo del mínimo
        { id: "nope", fixedPrice: 5_000 },
      ],
      user.id,
    );
    expect(r.saved).toEqual([gel.id]);
    expect(Object.keys(r.errors).sort()).toEqual([draft.id, "nope"].sort());
    expect(r.errors[draft.id]).toMatch(/perdés plata/);
    expect(await db.product.findUniqueOrThrow({ where: { id: gel.id } })).toMatchObject({
      price: 12_990,
      fixedPrice: 12_990,
      marginPct: null,
    });
    expect(await db.auditLog.count()).toBe(1);
  });

  it("lote: categoría sugerida recalcula el precio; no publica sin categoría", async () => {
    const { user, gel, draft } = await seed();
    const pub = await bulkApply(db, { action: "publish", ids: [draft.id, gel.id] }, user.id);
    expect(pub).toEqual({ updated: 0, skipped: ["RABBIT VIBRATOR ECLIPSE: no tiene categoría"] });

    const cat = await bulkApply(db, { action: "suggested", ids: [draft.id] }, user.id);
    expect(cat.updated).toBe(1);
    expect(await db.product.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({
      category: "vibradores",
      price: 100_990, // 76.918 × 1,25 × 1,05 = 100.955 → …90
      pricedCost: 76_918,
      isConsumable: false,
    });

    expect((await bulkApply(db, { action: "publish", ids: [draft.id] }, user.id)).updated).toBe(1);
    const off = await bulkApply(db, { action: "unpublish", ids: [draft.id, gel.id] }, user.id);
    expect(off.updated).toBe(2);
    const moved = await bulkApply(
      db,
      { action: "category", ids: [gel.id], category: "parejas" },
      user.id,
    );
    expect(moved.updated).toBe(1);
    expect(await db.product.findUniqueOrThrow({ where: { id: gel.id } })).toMatchObject({
      category: "parejas",
      isConsumable: false,
      price: 7_690, // 5.829 × 1,25 × 1,05 = 7.651 → …90
    });
    expect(await db.auditLog.count()).toBe(5);

    const feat = await bulkApply(db, { action: "feature", ids: [gel.id, draft.id] }, user.id);
    expect(feat.updated).toBe(2);
    expect((await bulkApply(db, { action: "feature", ids: [gel.id] }, user.id)).updated).toBe(0);
    const featured = await listAdminProducts(db, { ...parseCatalogFilters({}), dest: "si" });
    expect(featured.rows.map((r) => r.featured)).toEqual([true, true]);
    expect((await bulkApply(db, { action: "unfeature", ids: [draft.id] }, user.id)).updated).toBe(
      1,
    );
    expect((await listAdminProducts(db, { ...parseCatalogFilters({}), dest: "si" })).total).toBe(1);
  });

  it("márgenes: vista previa y aplicar sin tocar precios fijos", async () => {
    const { user, gel, fixed } = await seed();
    const next = { ...margins, lubricantes: 40 };
    expect(await previewMargins(db, next)).toEqual({ total: 2, published: 1 }); // gel y el borrador
    const r = await applyMargins(db, next, user.id);
    expect(r.repriced).toBe(2);
    expect((await db.product.findUniqueOrThrow({ where: { id: gel.id } })).price).toBe(8_590); // 5.829 × 1,4 × 1,05 = 8.569 → …90
    expect((await db.product.findUniqueOrThrow({ where: { id: fixed.id } })).price).toBe(9_990);
    expect(
      (await db.pricingRule.findUniqueOrThrow({ where: { category: "lubricantes" } })).marginPct,
    ).toBe(40);
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "pricing.rules" } });
    expect(log.meta).toMatchObject({ after: { lubricantes: 40 }, repriced: 2 });
    expect(await previewMargins(db, next)).toEqual({ total: 0, published: 0 });
  });

  it("combo: alta sin publicar, precio por margen, stock y costo de las partes", async () => {
    const { user, gel } = await seed();
    const bad = await createCombo(
      db,
      { name: "Combo", category: "parejas", components: [{ sku: "NOPE", quantity: 1 }] },
      user.id,
    );
    expect(bad).toEqual({ ok: false, error: "No están en SM: NOPE." });

    const r = await createCombo(
      db,
      {
        name: "Combo noche",
        category: "parejas",
        components: [
          { sku: "pr-gel", quantity: 2 },
          { sku: "FT-570362", quantity: 1 },
        ],
      },
      user.id,
    );
    if (!r.ok) throw new Error(r.error);
    const cost = 5_829 * 2 + 6_662;
    const admin = await getAdminProduct(db, r.id);
    expect(admin).toMatchObject({ isCombo: true, cost, offer: { supplierSku: "COMBO", stock: 5 } });
    expect(admin!.product).toMatchObject({
      published: false,
      slug: "combo-noche",
      pricedCost: cost,
    });
    expect(admin!.components.map((c) => `${c.sku} ${c.quantity}`).sort()).toEqual([
      "FT-570362 1",
      "PR-GEL 2",
    ]);
    expect(admin!.product.price).toBeGreaterThan(cost);

    // Mismo nombre → otro slug; dos SKUs del mismo producto, no.
    const again = await createCombo(
      db,
      { name: "Combo noche", category: "parejas", components: [{ sku: "PR-GEL", quantity: 1 }] },
      user.id,
    );
    expect(again.ok && (await db.product.findUnique({ where: { id: again.id } }))?.slug).toBe(
      "combo-noche-combo",
    );

    // La lista del panel lo muestra como combo.
    const list = await listAdminProducts(db, parseCatalogFilters({ q: "combo noche" }));
    expect(list.rows[0]).toMatchObject({ sku: "COMBO", cost });

    // En la tienda (publicado): stock del componente que menos alcanza.
    await db.product.update({ where: { id: r.id }, data: { published: true } });
    const [shop] = await listPublishedByIds(db, [r.id]);
    expect(shop!.availabilityInput.offers).toEqual([
      { supplier: "SM", mode: "DROPSHIP", stock: 5 },
    ]);

    // Cambiar componentes recalcula el precio por margen.
    const before = admin!.product.price;
    expect(
      await setComboComponents(
        db,
        { id: r.id, components: [{ sku: "PR-GEL", quantity: 1 }] },
        user.id,
      ),
    ).toEqual({ ok: true, id: r.id });
    const after = await getAdminProduct(db, r.id);
    expect(after!.cost).toBe(5_829);
    expect(after!.product.price).toBeLessThan(before);

    // Precio fijo por debajo del mínimo con los productos nuevos → no deja.
    await saveProduct(
      db,
      form({
        id: r.id,
        name: "Combo noche",
        category: "parejas",
        fixedPrice: 10_000,
        isConsumable: false,
      }),
      user.id,
    );
    expect(
      await setComboComponents(
        db,
        { id: r.id, components: [{ sku: "FT-570362", quantity: 2 }] },
        user.id,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await setComboComponents(
        db,
        { id: gel.id, components: [{ sku: "PR-GEL", quantity: 1 }] },
        user.id,
      ),
    ).toEqual({ ok: false, error: "Ese combo ya no existe." });
    expect(
      await setComboComponents(db, { id: r.id, components: [{ sku: "X", quantity: 1 }] }, user.id),
    ).toEqual({ ok: false, error: "No están en SM: X." });
    expect(await db.auditLog.count({ where: { action: { startsWith: "combo." } } })).toBe(3);
  });
});
