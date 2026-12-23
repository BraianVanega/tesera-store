import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { NpDoc } from "../../src/lib/panel/np-parse";
import { confirmRestock, paymentDue, previewRestock } from "../../src/lib/panel/restock";
import { createPrisma } from "../../src/lib/prisma";

const url = process.env.TEST_DATABASE_URL;

const doc: NpDoc = {
  supplierRef: "100073003",
  issuedAt: "2026-12-11",
  paymentTerms: "CUENTA CORRIENTE 4 DIAS",
  net: 12_000,
  total: 12_000,
  lines: [
    {
      code: "BI-006031",
      description: "BALA VIBRADORA",
      qty: 2,
      listPrice: 10_000,
      internalTax: 0,
      discountPct: 50,
      lineTotal: 10_000,
    },
    {
      code: "MS24",
      description: "MISS V ROLL ON PARA PEZONES",
      qty: 1,
      listPrice: 4_000,
      internalTax: 0,
      discountPct: 50,
      lineTotal: 2_000,
    },
  ],
};

describe.skipIf(!url)("compras desde la Nota de Pedido (integración)", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "AuditLog", "RestockOrder", "Product", "LocalStock", "User" CASCADE',
    );
  });

  async function seed() {
    const user = await db.user.create({ data: { email: "brai@example.com", role: "OWNER" } });
    const bala = await db.product.create({
      data: {
        slug: "bala",
        name: "Bala vibradora",
        price: 35_690,
        category: "vibradores",
        published: true,
        localStock: { create: { quantity: 1 } },
        offers: {
          create: {
            supplier: "SM",
            supplierSku: "bi-006031",
            mode: "DROPSHIP",
            cost: 14_269,
            stock: 10,
            syncedAt: new Date(),
          },
        },
      },
    });
    return { user, bala };
  }

  it("vista previa: cruza por código, reparte el envío y cuenta los nuevos", async () => {
    const { bala } = await seed();
    const p = await previewRestock(db, doc, 1_200);
    expect(p).toMatchObject({ units: 3, newProducts: 1, alreadyLoaded: false, shipping: 1_200 });
    expect(p.lines[0]).toMatchObject({
      productId: bala.id,
      productName: "Bala vibradora",
      inHand: 1,
      netUnitCost: 5_000,
      unitCost: 5_500, // 1.000 de los 1.200 de envío, entre 2
    });
    expect(p.lines[1]).toMatchObject({ productId: null, netUnitCost: 2_000, unitCost: 2_200 });
  });

  it("carga: compra recibida, stock con costo, producto nuevo sin publicar; una sola vez", async () => {
    const { user, bala } = await seed();
    const r = await confirmRestock(db, doc, 1_200, user.id);
    expect(r).toMatchObject({ ok: true, units: 3, created: 1 });

    const restock = await db.restockOrder.findFirstOrThrow({ include: { lines: true } });
    expect(restock).toMatchObject({
      supplierRef: "100073003",
      status: "RECIBIDO",
      shippingCost: 1_200,
      total: 12_000,
      paymentTerms: "CUENTA CORRIENTE 4 DIAS",
    });
    expect(restock.paymentDueAt).toEqual(paymentDue("2026-12-11", "CUENTA CORRIENTE 4 DIAS"));
    expect(restock.lines.map((l) => [l.code, l.qtyReceived, Number(l.netUnitCost)])).toEqual([
      ["BI-006031", 2, 5_000],
      ["MS24", 1, 2_000],
    ]);

    expect(
      (await db.localStock.findUniqueOrThrow({ where: { productId: bala.id } })).quantity,
    ).toBe(3);
    const nuevo = await db.product.findFirstOrThrow({
      where: { name: "MISS V ROLL ON PARA PEZONES" },
      include: { localStock: true },
    });
    expect(nuevo).toMatchObject({ published: false, price: 3_990, fixedPrice: 3_990 });
    expect(nuevo.localStock?.quantity).toBe(1);
    const moves = await db.stockMovement.findMany({ where: { restockId: restock.id } });
    expect(moves.map((m) => [m.quantity, m.unitCost]).sort()).toEqual([
      [1, 2_200],
      [2, 5_500],
    ]);
    expect(await db.auditLog.count({ where: { action: "restock.import" } })).toBe(1);

    expect(await confirmRestock(db, doc, 0, user.id)).toEqual({
      ok: false,
      error: "La Nota de Pedido 100073003 ya estaba cargada.",
    });
  });

  it("vencimiento: fecha de ingreso + días del plazo", () => {
    expect(paymentDue("2026-12-11", "CUENTA CORRIENTE 4 DIAS")?.toISOString()).toBe(
      "2026-12-16T02:59:59.000Z",
    );
    expect(paymentDue(null, "CUENTA CORRIENTE 4 DIAS")).toBeNull();
    expect(paymentDue("2026-12-11", "CONTADO")).toBeNull();
  });
});
