/**
 * Costos del panel contra Postgres real (base de pruebas). Corre solo con TEST_DATABASE_URL.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyCostAction, loadCosts, monthExpenses } from "../../src/lib/panel/costs";
import { createPrisma } from "../../src/lib/prisma";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("costos del panel (integración)", () => {
  let db: PrismaClient;
  let userId: string;
  const dec = { year: 2026, month: 12 };
  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "AuditLog", "Expense", "RestockOrder", "RestockLine", "StockMovement", "LocalStock", "Product", "User" CASCADE',
    );
    userId = (await db.user.create({ data: { email: "brai@example.com", role: "OWNER" } })).id;
  });

  it("flete de una compra: reparte por valor en el costo por unidad y recalcular no acumula", async () => {
    const mk = (slug: string) =>
      db.product.create({ data: { slug, name: slug, price: 9_990, category: "lubricantes" } });
    const [a, b] = await Promise.all([mk("a"), mk("b")]);
    const restock = await db.restockOrder.create({
      data: {
        supplier: "SM",
        supplierRef: "100071718",
        status: "RECIBIDO",
        lines: {
          create: [
            {
              code: "A",
              description: "A",
              productId: a.id,
              qtyOrdered: 3,
              listPrice: 1,
              discountPct: 0,
              lineTotal: 7_060,
              netUnitCost: 2_353.33,
            },
            {
              code: "B",
              description: "B",
              productId: b.id,
              qtyOrdered: 1,
              listPrice: 1,
              discountPct: 0,
              lineTotal: 10_000,
              netUnitCost: 10_000,
            },
            {
              code: "X",
              description: "sin vincular",
              qtyOrdered: 2,
              listPrice: 1,
              discountPct: 0,
              lineTotal: 3_000,
              netUnitCost: 1_500,
            },
          ],
        },
      },
    });
    for (const [p, q, c] of [
      [a, 3, 2_353],
      [b, 1, 10_000],
    ] as const) {
      await db.localStock.create({ data: { productId: p.id, quantity: q } });
      await db.stockMovement.create({
        data: { productId: p.id, type: "IN", quantity: q, unitCost: c, restockId: restock.id },
      });
    }
    const cost = async (id: string) =>
      (await db.stockMovement.findFirstOrThrow({ where: { productId: id } })).unitCost;

    const r = await applyCostAction(
      db,
      { intent: "freight", restockId: restock.id, amount: 20_000 },
      userId,
    );
    expect(r.ok).toBe(true);
    // 20.000 × 7.060/17.060 = 8.277 → +2.759 c/u; 11.723 → +11.723 (la línea sin vincular no cuenta)
    expect(await cost(a.id)).toBe(5_112);
    expect(await cost(b.id)).toBe(21_723);
    expect(
      (await db.restockOrder.findUniqueOrThrow({ where: { id: restock.id } })).shippingCost,
    ).toBe(20_000);

    await applyCostAction(db, { intent: "freight", restockId: restock.id, amount: 0 }, userId);
    expect(await cost(a.id)).toBe(2_353);
    expect(await db.auditLog.count({ where: { action: "restock.shipping" } })).toBe(2);

    expect(
      await applyCostAction(db, { intent: "freight", restockId: "nope", amount: 1 }, userId),
    ).toMatchObject({ ok: false });
    const empty = await db.restockOrder.create({ data: { supplier: "SM", supplierRef: "2" } });
    expect(
      await applyCostAction(db, { intent: "freight", restockId: empty.id, amount: 1 }, userId),
    ).toEqual({
      ok: false,
      message: "La compra no tiene productos vinculados.",
    });
    expect((await loadCosts(db, dec)).restocks).toHaveLength(2);
  });

  it("gastos: fijo mensual, suelto, baja y borrado", async () => {
    const add = (o: object) =>
      applyCostAction(
        db,
        { intent: "add", category: "OTRO", recurring: false, ...o } as never,
        userId,
      );
    await add({
      category: "FEE_SM",
      amount: 50_000,
      date: new Date("2026-11-01T15:00:00Z"),
      recurring: true,
    });
    await add({ amount: 3_000, date: new Date("2026-12-03T15:00:00Z"), note: "cinta" });
    await add({ amount: 9_999, date: new Date("2026-11-20T15:00:00Z") });

    const c = await loadCosts(db, dec);
    expect(c.recurring.map((e) => e.amount)).toEqual([50_000]);
    expect(c.oneOff.map((e) => e.note)).toEqual(["cinta"]);
    expect(c.total).toBe(53_000);

    const fee = c.recurring[0];
    const end = await applyCostAction(
      db,
      { intent: "end", id: fee.id },
      userId,
      new Date("2026-12-10T15:00:00Z"),
    );
    expect(end.ok).toBe(true);
    expect(await applyCostAction(db, { intent: "end", id: fee.id }, userId)).toMatchObject({
      ok: false,
    });
    expect((await monthExpenses(db, dec)).map((e) => e.amount).sort()).toEqual([3_000, 50_000]); // cuenta diciembre
    expect(await monthExpenses(db, { year: 2027, month: 1 })).toEqual([]); // ya no en enero

    expect((await applyCostAction(db, { intent: "delete", id: c.oneOff[0].id }, userId)).ok).toBe(
      true,
    );
    expect(
      await applyCostAction(db, { intent: "delete", id: c.oneOff[0].id }, userId),
    ).toMatchObject({ ok: false });
    expect(await db.auditLog.count({ where: { entity: "Expense" } })).toBe(5);
  });
});
