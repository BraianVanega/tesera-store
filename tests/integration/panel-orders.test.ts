/**
 * Pedidos del panel contra Postgres real (base de pruebas, se vacía en cada test).
 * Corre solo con TEST_DATABASE_URL.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createOrder, type CreateOrderInput } from "../../src/lib/orders/create";
import {
  deliverEncargos,
  deliverLocal,
  deliverSupplier,
  resolveAttention,
} from "../../src/lib/orders/fulfill";
import { orderProfit, parseOrderFilters } from "../../src/lib/panel/order-forms";
import { monthSales } from "../../src/lib/panel/sales";
import { parseMonth, shiftMonth } from "../../src/lib/panel/sales-math";
import { config } from "../../src/lib/config";
import {
  cancelFromPanel,
  getOrderDetail,
  listOrders,
  loadToday,
  markTransferPaid,
} from "../../src/lib/panel/orders";
import { createPrisma } from "../../src/lib/prisma";
import { COURIER_CODE } from "../../src/lib/shop/checkout";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("pedidos del panel (integración)", () => {
  let db: PrismaClient;
  let userId: string;
  const now = new Date();

  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "AuditLog", "PaymentEvent", "Encargo", "StockMovement", "Order", "OrderItem", "Product", "SupplierOffer", "LocalStock", "User", "Expense" CASCADE',
    );
    userId = (await db.user.create({ data: { email: "eric@example.com", role: "OPERATOR" } })).id;
  });

  const offer = (sku: string, mode: "DROPSHIP" | "STOCK", cost: number) => ({
    supplier: "SM" as const,
    supplierSku: sku,
    mode,
    cost,
    stock: 10,
    stockState: "disponible",
    syncedAt: now,
  });

  /** gel: 3 en stock propio (costo 2.353) · vib: solo SM (encargo en MdP, dropship afuera). */
  async function seed() {
    const gel = await db.product.create({
      data: {
        slug: "gel",
        name: "Gel",
        price: 3_990,
        category: "lubricantes",
        isConsumable: true,
        published: true,
        localStock: { create: { quantity: 3 } },
        offers: { create: [offer("G1", "STOCK", 2_588)] },
      },
    });
    await db.stockMovement.create({
      data: { productId: gel.id, type: "IN", quantity: 3, unitCost: 2_353 },
    });
    const vib = await db.product.create({
      data: {
        slug: "vib",
        name: "Vibrador",
        price: 22_090,
        category: "vibradores",
        published: true,
        offers: { create: [offer("V1", "DROPSHIP", 16_869), offer("V1", "STOCK", 16_869)] },
      },
    });
    return { gel, vib };
  }

  const mdp = (
    lines: [string, number][],
    method: "TRANSFER" | "MP" = "TRANSFER",
  ): CreateOrderInput => ({
    cart: { lines: lines.map(([id, qty]) => ({ id, qty })), together: false },
    zone: { zone: "MDP", cp: "7600" },
    form: {
      name: "Ana Pérez",
      email: "ana@example.com",
      phone: "2235551234",
      locality: "Mar del Plata",
      province: "Buenos Aires",
      street: "Colón",
      number: "1234",
    },
    method,
    shippingCode: COURIER_CODE,
    now,
  });

  const stock = (productId: string) =>
    db.localStock.findUniqueOrThrow({
      where: { productId },
      select: { quantity: true, reserved: true },
    });

  it("transferencia: Hoy la muestra, marcar pagado vende el stock una sola vez y deja rastro", async () => {
    const { gel } = await seed();
    const o = await createOrder(db, mdp([[gel.id, 2]]));
    let today = await loadToday(db);
    expect(today.transfers.map((t) => t.code)).toEqual([o.code]);
    expect(today.toDeliver).toHaveLength(0);

    const r = await markTransferPaid(db, o.code, userId);
    expect(r).toEqual({ ok: true, message: "Pagado." });
    expect(await stock(gel.id)).toEqual({ quantity: 1, reserved: 0 });
    const paid = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(paid).toMatchObject({ status: "PAID", verifiedBy: userId });
    expect(await db.auditLog.findMany({ select: { action: true, userId: true } })).toEqual([
      { action: "order.paid", userId },
    ]);

    // Doble click / otra pestaña: no vuelve a vender.
    expect(await markTransferPaid(db, o.code, userId)).toMatchObject({ ok: false });
    expect(await stock(gel.id)).toEqual({ quantity: 1, reserved: 0 });

    today = await loadToday(db);
    expect(today.transfers).toHaveLength(0);
    expect(
      today.toDeliver.map((t) => [t.code, t.items[0].quantity, t.items[0].product.name]),
    ).toEqual([[o.code, 2, "Gel"]]);

    // Detalle: ganancia con el costo de la última compra (transferencia, sin comisión de MP).
    const d = (await getOrderDetail(db, o.code))!;
    expect(d.costedItems[0].unitCost).toBe(2_353);
    expect(d.actions).toEqual(["deliverLocal", "cancel"]);
    expect(d.verifiedByEmail).toBe("eric@example.com");

    // Entregar: solo stock propio → entregado.
    expect(await deliverLocal(db, o.id, userId)).toEqual({ ok: true, delivered: true });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("DELIVERED");
    expect(await deliverLocal(db, o.id, userId)).toMatchObject({ ok: false });
    expect((await loadToday(db)).toDeliver).toHaveLength(0);
  });

  it("cancelar una transferencia libera la reserva; no se cancela dos veces", async () => {
    const { gel } = await seed();
    const o = await createOrder(db, mdp([[gel.id, 1]]));
    expect(await stock(gel.id)).toEqual({ quantity: 3, reserved: 1 });
    expect(await cancelFromPanel(db, o.code, userId)).toEqual({
      ok: true,
      message: "Pedido cancelado.",
    });
    expect(await stock(gel.id)).toEqual({ quantity: 3, reserved: 0 });
    expect(await cancelFromPanel(db, o.code, userId)).toMatchObject({ ok: false });
    expect(await markTransferPaid(db, o.code, userId)).toMatchObject({ ok: false });
    expect(await db.auditLog.count({ where: { action: "order.cancel" } })).toBe(1);
  });

  it("cancelar después de entregar lo propio no devuelve stock y avisa", async () => {
    const { gel, vib } = await seed();
    const o = await createOrder(
      db,
      mdp([
        [gel.id, 1],
        [vib.id, 1],
      ]),
    );
    await markTransferPaid(db, o.code, userId);
    expect(await deliverLocal(db, o.id, userId)).toEqual({ ok: true, delivered: false });
    await cancelFromPanel(db, o.code, userId);
    expect(await stock(gel.id)).toEqual({ quantity: 2, reserved: 0 });
    const c = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(c).toMatchObject({ status: "CANCELLED", needsAttention: true });
    expect(c.attentionNote).toMatch(/stock propio ya se había entregado/);
  });

  it("mixto en MdP: stock propio hoy + encargo después → entregado al final", async () => {
    const { gel, vib } = await seed();
    const o = await createOrder(
      db,
      mdp([
        [gel.id, 1],
        [vib.id, 1],
      ]),
    );
    await markTransferPaid(db, o.code, userId);
    expect(await deliverLocal(db, o.id, userId)).toEqual({ ok: true, delivered: false });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("PAID");
    expect(await deliverEncargos(db, o.id, userId)).toEqual({ ok: true, delivered: true });
    const done = await db.order.findUniqueOrThrow({
      where: { id: o.id },
      include: { encargos: true },
    });
    expect(done.status).toBe("DELIVERED");
    expect(done.encargos.map((e) => e.status)).toEqual(["ENTREGADO"]);
    expect(await deliverEncargos(db, o.id, userId)).toMatchObject({ ok: false });
  });

  it("dropship: 'llegó' solo con el pedido enviado; atención se resuelve una vez", async () => {
    const { vib } = await seed();
    // Pedido del interior ya pago, todo por SM (armado directo: el checkout se prueba aparte).
    const order = await db.order.create({
      data: {
        code: "TS-7K3QX9",
        paymentMethod: "MP",
        zone: "INTERIOR",
        status: "PAID",
        subtotal: 22_090,
        total: 22_090,
        postalCode: "5000",
        trackingToken: "t".repeat(32),
        items: {
          create: {
            productId: vib.id,
            quantity: 1,
            unitPrice: 22_090,
            source: "DROPSHIP",
            unitCost: 16_869,
          },
        },
      },
    });
    expect(await deliverSupplier(db, order.id, userId)).toMatchObject({ ok: false });
    await db.order.update({
      where: { id: order.id },
      data: {
        status: "SHIPPED",
        supplierOrderId: 99,
        needsAttention: true,
        attentionNote: "warning SM",
      },
    });
    expect((await getOrderDetail(db, order.code))!.actions).toEqual([
      "deliverSupplier",
      "resolve",
      "cancel",
    ]);
    expect(await deliverSupplier(db, order.id, userId)).toEqual({ ok: true, delivered: true });
    expect(await resolveAttention(db, order.id, userId)).toEqual({ ok: true, delivered: false });
    expect(await resolveAttention(db, order.id, userId)).toMatchObject({ ok: false });
    expect((await loadToday(db)).attention).toHaveLength(0);
  });

  it("marcar pagado despacha a SM; si SM falla queda pagado con aviso", async () => {
    const { vib } = await seed();
    const o = await createOrder(db, mdp([[vib.id, 1]]));
    // En MdP sin stock propio es encargo: se convierte a dropship para probar el despacho.
    await db.orderItem.updateMany({ where: { orderId: o.id }, data: { source: "DROPSHIP" } });
    const fail = vi.fn().mockRejectedValue(new Error("SM caído"));
    const r = await markTransferPaid(db, o.code, userId, fail);
    expect(fail).toHaveBeenCalledWith(o.id);
    expect(r.ok && r.message).toMatch(/^Pagado\. SM no respondió/);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("PAID");
  });

  it("lista: filtros por estado, pago, zona y código, sin datos personales", async () => {
    const { gel } = await seed();
    const a = await createOrder(db, mdp([[gel.id, 1]]));
    const b = await createOrder(db, mdp([[gel.id, 1]], "MP"));
    await markTransferPaid(db, a.code, userId);
    const all = await listOrders(db, parseOrderFilters({}));
    expect(all.total).toBe(2);
    expect(Object.keys(all.rows[0]).sort()).toEqual(
      ["code", "createdAt", "needsAttention", "paymentMethod", "status", "total", "zone"].sort(),
    );
    expect(
      (await listOrders(db, parseOrderFilters({ estado: "pagados" }))).rows.map((r) => r.code),
    ).toEqual([a.code]);
    expect(
      (await listOrders(db, parseOrderFilters({ estado: "cobrar" }))).rows.map((r) => r.code),
    ).toEqual([b.code]);
    expect((await listOrders(db, parseOrderFilters({ pago: "MP" }))).total).toBe(1);
    expect((await listOrders(db, parseOrderFilters({ zona: "AMBA" }))).total).toBe(0);
    expect(
      (await listOrders(db, parseOrderFilters({ q: b.code.slice(3) }))).rows.map((r) => r.code),
    ).toEqual([b.code]);
    expect(await getOrderDetail(db, "TS-ZZZZZZ")).toBeNull();
  });

  it("ventas del mes: solo pagados, con la ganancia del detalle y la liquidación", async () => {
    const { gel, vib } = await seed();
    const paid = await createOrder(db, mdp([[gel.id, 1]]));
    await markTransferPaid(db, paid.code, userId);
    const noCost = await createOrder(db, mdp([[vib.id, 1]]));
    await markTransferPaid(db, noCost.code, userId);
    await db.orderItem.updateMany({ where: { orderId: noCost.id }, data: { unitCost: null } });
    await db.supplierOffer.deleteMany({ where: { productId: vib.id } });
    const pending = await createOrder(db, mdp([[gel.id, 1]]));
    const cancelled = await createOrder(db, mdp([[gel.id, 1]]));
    await markTransferPaid(db, cancelled.code, userId);
    await cancelFromPanel(db, cancelled.code, userId);

    const month = parseMonth(undefined, new Date());
    const s = await monthSales(db, month);
    expect(s.rows.map((r) => r.code).sort()).toEqual([paid.code, noCost.code].sort());
    expect(s.rows.map((r) => r.code)).not.toContain(pending.code);
    const detail = (await getOrderDetail(db, paid.code))!;
    const expected = orderProfit(
      { ...detail.order, items: detail.costedItems },
      { mpFeePct: config.listPrice.mpFeePct, smDropshipFee: config.smDropshipFeePerOrder },
    )!;
    expect(s.rows.find((r) => r.code === paid.code)!.profit).toBe(expected);
    expect(s.rows.find((r) => r.code === noCost.code)!.profit).toBeNull();
    expect(s).toMatchObject({
      profit: expected,
      unknown: 1,
      sharePct: config.operatorProfitSharePct,
    });
    expect(s.revenue).toBe(
      detail.order.total + (await db.order.findUniqueOrThrow({ where: { id: noCost.id } })).total,
    );
    expect(s.settlement.net).toBe(expected); // sin gastos cargados
    await db.expense.create({
      data: { category: "FEE_SM", amount: 50_000, date: new Date(2020, 0, 1), recurring: true },
    });
    const withFee = await monthSales(db, month);
    expect(withFee.expenses.map((e) => e.amount)).toEqual([50_000]);
    expect(withFee.settlement.net).toBe(expected - 50_000);

    expect((await monthSales(db, shiftMonth(month, -1))).rows).toEqual([]);
  });
});
