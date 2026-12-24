/**
 * Stock local del panel contra Postgres real (base de pruebas). Corre solo con TEST_DATABASE_URL.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listStock, recordStockMove, voidManualSale } from "../../src/lib/panel/stock";
import { createPrisma } from "../../src/lib/prisma";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("stock del panel (integración)", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "AuditLog", "Product", "LocalStock", "ManualSale", "User" CASCADE',
    );
  });

  async function seed() {
    const user = await db.user.create({ data: { email: "eric@example.com", role: "OPERATOR" } });
    const gel = await db.product.create({
      data: {
        slug: "gel",
        name: "Gel",
        price: 11_900,
        category: "lubricantes",
        published: true,
        localStock: { create: { quantity: 3 } },
      },
    });
    const vib = await db.product.create({
      data: { slug: "vib", name: "Vibrador", price: 42_500, category: "vibradores" },
    });
    return { user, gel, vib };
  }

  it("entrada en un producto sin stock: crea el stock, el movimiento y la auditoría", async () => {
    const { user, vib } = await seed();
    expect((await listStock(db, { q: "", ver: "con" })).map((r) => r.name)).toEqual(["Gel"]);
    const r = await recordStockMove(
      db,
      { kind: "in", productId: vib.id, quantity: 4, unitCost: 18_000 },
      user.id,
    );
    expect(r).toEqual({ ok: true, quantity: 4 });
    const rows = await listStock(db, { q: "vib", ver: "con" });
    expect(rows).toEqual([
      {
        id: vib.id,
        name: "Vibrador",
        price: 42_500,
        quantity: 4,
        lastCost: 18_000,
        listCost: null,
      },
    ]);
    const log = await db.auditLog.findFirstOrThrow({ where: { entityId: vib.id } });
    expect(log).toMatchObject({
      action: "stock.in",
      userId: user.id,
      meta: { from: 0, to: 4, unitCost: 18_000 },
    });
    const m = await db.stockMovement.findFirstOrThrow({ where: { productId: vib.id } });
    expect(m).toMatchObject({ type: "IN", quantity: 4, unitCost: 18_000, createdBy: user.id });
  });

  it("conteo: ajusta por la diferencia y sin cambios no registra", async () => {
    const { user, gel } = await seed();
    expect(
      await recordStockMove(
        db,
        { kind: "count", productId: gel.id, count: 3, note: "conteo" },
        user.id,
      ),
    ).toEqual({ ok: true, quantity: 3 });
    expect(await db.stockMovement.count()).toBe(0);

    const r = await recordStockMove(
      db,
      { kind: "count", productId: gel.id, count: 2, note: "se rompió" },
      user.id,
    );
    expect(r).toEqual({ ok: true, quantity: 2 });
    const m = await db.stockMovement.findFirstOrThrow({ where: { productId: gel.id } });
    expect(m).toMatchObject({ type: "ADJUST", quantity: -1, note: "se rompió", unitCost: null });
    const [row] = await listStock(db, { q: "", ver: "con" });
    expect(row).toMatchObject({ quantity: 2, lastCost: null });
    expect(await db.auditLog.count({ where: { action: "stock.adjust" } })).toBe(1);
  });

  it("todos los productos, ordenados con stock primero; producto inexistente", async () => {
    const { user } = await seed();
    const all = await listStock(db, { q: "", ver: "todos" });
    expect(all.map((r) => [r.name, r.quantity])).toEqual([
      ["Gel", 3],
      ["Vibrador", 0],
    ]);
    expect(
      await recordStockMove(db, { kind: "in", productId: "nope", quantity: 1 }, user.id),
    ).toEqual({ ok: false, error: "No existe ese producto." });
  });

  it("venta manual: descuenta stock, guarda precio y último costo; anular devuelve las unidades", async () => {
    const { user, vib } = await seed();
    await recordStockMove(
      db,
      { kind: "in", productId: vib.id, quantity: 3, unitCost: 18_000 },
      user.id,
    );
    expect(
      await recordStockMove(
        db,
        { kind: "sale", productId: vib.id, quantity: 4, unitPrice: 40_000 },
        user.id,
      ),
    ).toEqual({ ok: false, error: "Hay 3 en mano: no alcanza." });

    const r = await recordStockMove(
      db,
      { kind: "sale", productId: vib.id, quantity: 2, unitPrice: 40_000, note: "amiga" },
      user.id,
    );
    expect(r).toEqual({ ok: true, quantity: 1 });
    const sale = await db.manualSale.findFirstOrThrow();
    expect(sale).toMatchObject({
      productId: vib.id,
      quantity: 2,
      unitPrice: 40_000,
      unitCost: 18_000,
      note: "amiga",
      createdBy: user.id,
    });
    expect(await db.stockMovement.findFirstOrThrow({ where: { type: "SALE" } })).toMatchObject({
      quantity: -2,
      note: "Venta manual: amiga",
    });
    expect(await db.auditLog.count({ where: { action: "stock.manual_sale" } })).toBe(1);

    expect(await voidManualSale(db, sale.id, user.id)).toEqual({ ok: true, quantity: 3 });
    expect(await db.manualSale.count()).toBe(0);
    expect(await db.stockMovement.findFirstOrThrow({ where: { type: "RETURN" } })).toMatchObject({
      quantity: 2,
      note: "Venta manual anulada",
    });
    expect(await voidManualSale(db, sale.id, user.id)).toEqual({
      ok: false,
      error: "Esa venta ya no existe.",
    });
  });

  it("venta manual con fecha de otro día (desde Ventas)", async () => {
    const { user, gel } = await seed();
    const soldAt = new Date("2026-12-20T15:00:00.000Z");
    expect(
      await recordStockMove(
        db,
        { kind: "sale", productId: gel.id, quantity: 1, unitPrice: 39_000, soldAt },
        user.id,
      ),
    ).toEqual({ ok: true, quantity: 2 });
    expect((await db.manualSale.findFirstOrThrow()).soldAt).toEqual(soldAt);
  });

  it("venta manual sin costo cargado ni nota", async () => {
    const { user, gel } = await seed();
    expect(
      await recordStockMove(
        db,
        { kind: "sale", productId: gel.id, quantity: 1, unitPrice: 9_000 },
        user.id,
      ),
    ).toEqual({ ok: true, quantity: 2 });
    expect(await db.manualSale.findFirstOrThrow()).toMatchObject({ unitCost: null, note: null });
    expect(await db.stockMovement.findFirstOrThrow({ where: { type: "SALE" } })).toMatchObject({
      note: "Venta manual",
    });
  });
});
