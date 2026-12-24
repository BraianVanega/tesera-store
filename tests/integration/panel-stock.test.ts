/**
 * Stock local del panel contra Postgres real (base de pruebas). Corre solo con TEST_DATABASE_URL.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  listStock,
  recordManualSale,
  recordStockMove,
  voidManualSale,
} from "../../src/lib/panel/stock";
import { manualClients } from "../../src/lib/panel/sales";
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
      'TRUNCATE "AuditLog", "Product", "LocalStock", "ManualSale", "ManualClient", "User" CASCADE',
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
    const sale = await db.manualSale.findFirstOrThrow({ include: { lines: true } });
    expect(sale).toMatchObject({ clientId: null, shipping: 0, note: "amiga", createdBy: user.id });
    expect(sale.lines).toMatchObject([
      { productId: vib.id, quantity: 2, unitPrice: 40_000, unitCost: 18_000 },
    ]);
    expect(await db.stockMovement.findFirstOrThrow({ where: { type: "SALE" } })).toMatchObject({
      quantity: -2,
      note: "Venta manual: amiga",
    });
    expect(await db.auditLog.count({ where: { action: "stock.manual_sale" } })).toBe(1);

    expect(await voidManualSale(db, sale.id, user.id)).toEqual({ ok: true, units: 2 });
    expect(await db.manualSale.count()).toBe(0);
    expect(await db.manualSaleLine.count()).toBe(0);
    expect((await db.localStock.findUniqueOrThrow({ where: { productId: vib.id } })).quantity).toBe(
      3,
    );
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
    expect(await db.manualSale.findFirstOrThrow()).toMatchObject({ note: null });
    expect(await db.manualSaleLine.findFirstOrThrow()).toMatchObject({ unitCost: null });
    expect(await db.stockMovement.findFirstOrThrow({ where: { type: "SALE" } })).toMatchObject({
      note: "Venta manual",
    });
  });

  it("venta con varios productos a un cliente nuevo, con envío; anular devuelve todo", async () => {
    const { user, vib, gel } = await seed();
    await recordStockMove(
      db,
      { kind: "in", productId: vib.id, quantity: 3, unitCost: 18_000 },
      user.id,
    );
    const r = await recordManualSale(
      db,
      {
        lines: [
          { productId: vib.id, quantity: 2, unitPrice: 39_000 },
          { productId: gel.id, quantity: 1, unitPrice: 9_000 },
        ],
        client: { kind: "new", name: "Marta – MdP", phone: "223 555-1234" },
        shipping: 3_500,
      },
      user.id,
    );
    expect(r).toMatchObject({ ok: true, left: [1, 2] });
    const sale = await db.manualSale.findFirstOrThrow({
      include: { lines: { orderBy: { unitPrice: "desc" } }, client: true },
    });
    expect(sale).toMatchObject({ shipping: 3_500, client: { name: "Marta – MdP" } });
    expect(sale.lines).toMatchObject([
      { productId: vib.id, quantity: 2, unitCost: 18_000 },
      { productId: gel.id, quantity: 1, unitCost: null },
    ]);
    // La auditoría no guarda datos del cliente.
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "stock.manual_sale" } });
    expect(JSON.stringify(audit.meta)).not.toContain("Marta");

    // Segunda compra del mismo cliente, elegido de la lista.
    const again = await recordManualSale(
      db,
      {
        lines: [{ productId: gel.id, quantity: 1, unitPrice: 9_000 }],
        client: { kind: "existing", id: sale.clientId! },
        shipping: 0,
        soldAt: new Date("2026-12-24T15:00:00.000Z"),
      },
      user.id,
    );
    expect(again).toMatchObject({ ok: true, left: [1] });
    expect(await manualClients(db)).toEqual([
      {
        id: sale.clientId,
        name: "Marta – MdP",
        phone: "223 555-1234",
        purchases: 2,
        total: 39_000 * 2 + 9_000 + 3_500 + 9_000,
        lastAt: expect.any(Date),
      },
    ]);

    expect(await voidManualSale(db, sale.id, user.id)).toEqual({ ok: true, units: 3 });
    const stock = await db.localStock.findMany({ orderBy: { quantity: "asc" } });
    expect(stock.map((x) => [x.productId, x.quantity])).toEqual([
      [gel.id, 2],
      [vib.id, 3],
    ]);
    expect(await db.stockMovement.count({ where: { type: "RETURN" } })).toBe(2);
    // El cliente queda aunque se anule la venta.
    expect(await db.manualClient.count()).toBe(1);
  });

  it("si un producto no alcanza no se registra nada", async () => {
    const { user, vib, gel } = await seed();
    const r = await recordManualSale(
      db,
      {
        lines: [
          { productId: gel.id, quantity: 1, unitPrice: 9_000 },
          { productId: vib.id, quantity: 1, unitPrice: 39_000 },
        ],
        client: { kind: "new", name: "Ana" },
        shipping: 0,
      },
      user.id,
    );
    expect(r).toEqual({ ok: false, error: "De Vibrador hay 0 en mano: no alcanza." });
    expect((await db.localStock.findUniqueOrThrow({ where: { productId: gel.id } })).quantity).toBe(
      3,
    );
    expect(await db.manualSale.count()).toBe(0);
    expect(await db.manualClient.count()).toBe(0);
    expect(await db.stockMovement.count({ where: { type: "SALE" } })).toBe(0);

    const base = { lines: [{ productId: gel.id, quantity: 1, unitPrice: 1 }], shipping: 0 };
    expect(
      await recordManualSale(db, { ...base, client: { kind: "existing", id: "nope" } }, user.id),
    ).toEqual({ ok: false, error: "Ese cliente ya no existe." });
    expect(
      await recordManualSale(
        db,
        {
          ...base,
          lines: [{ productId: "nope", quantity: 1, unitPrice: 1 }],
          client: { kind: "cf" },
        },
        user.id,
      ),
    ).toEqual({ ok: false, error: "No existe ese producto." });
  });
});
