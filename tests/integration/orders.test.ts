/**
 * Pedidos y pagos contra Postgres real (base de pruebas, se vacía en cada test).
 * Corre solo con TEST_DATABASE_URL. Ver tests/integration/sm.test.ts.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cancelOrder } from "../../src/lib/orders/cancel";
import { CheckoutError, createOrder, type CreateOrderInput } from "../../src/lib/orders/create";
import { expireOrders, retryDispatch } from "../../src/lib/orders/jobs";
import { markPaid } from "../../src/lib/orders/mark-paid";
import type { MpClient } from "../../src/lib/payments/mercadopago";
import { mpOrderSchema } from "../../src/lib/payments/mp-status";
import { processMpOrder } from "../../src/lib/payments/process";
import { createPrisma } from "../../src/lib/prisma";
import { FREE_SHIPPING_STATE_KEY } from "../../src/lib/shop/free-shipping-store";

const url = process.env.TEST_DATABASE_URL;

/** Montos de envío gratis guardados (como los deja el recálculo): el pedido los lee de la base. */
async function seedFreeShipping(db: PrismaClient) {
  const value = JSON.stringify({
    thresholds: { CABA: 30_000, GBA: 40_000, INTERIOR: null },
    marginPct: 28,
    costs: { CABA: 5_800, GBA: 6_300, INTERIOR: null },
    computedAt: "2026-12-11T09:00:00.000Z",
  });
  await db.syncState.upsert({
    where: { key: FREE_SHIPPING_STATE_KEY },
    create: { key: FREE_SHIPPING_STATE_KEY, value },
    update: { value },
  });
}

describe.skipIf(!url)("pedidos y pagos (integración)", () => {
  let db: PrismaClient;
  const now = new Date();
  const form = {
    name: "Ana Pérez",
    email: "ana@example.com",
    phone: "2235551234",
    locality: "San Isidro",
    province: "Buenos Aires",
    street: "Colón",
    number: "1234",
  };

  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "PaymentEvent", "StockMovement", "Order", "OrderItem", "Product", "SupplierOffer", "LocalStock", "ManualSale", "IntegrationLog" CASCADE',
    );
    await seedFreeShipping(db);
  });

  /** gel y vib: ofertas DROPSHIP de SM (todo se vende por dropship, Brai 08/12). */
  async function seed() {
    const offer = (sku: string, mode: "DROPSHIP" | "STOCK", cost: number) => ({
      supplier: "SM" as const,
      supplierSku: sku,
      mode,
      cost,
      stock: 10,
      stockState: "disponible",
      syncedAt: now,
    });
    const gel = await db.product.create({
      data: {
        slug: "gel",
        name: "Gel",
        price: 11_900,
        category: "lubricantes",
        isConsumable: true,
        published: true,
        // El stock propio no cuenta para la tienda.
        localStock: { create: { quantity: 2 } },
        offers: { create: [offer("G1", "DROPSHIP", 4_500), offer("G1", "STOCK", 4_000)] },
      },
    });
    const vib = await db.product.create({
      data: {
        slug: "vib",
        name: "Vibrador",
        price: 42_500,
        category: "vibradores",
        published: true,
        offers: { create: [offer("V1", "DROPSHIP", 20_000), offer("V1", "STOCK", 18_000)] },
      },
    });
    return { gel, vib };
  }

  const options = [
    { code: "moova-flex", label: "YIP", toAgency: false, price: 7_085, minDays: 1, maxDays: 2 },
    { code: "ca-cp-suc", label: "Suc", toAgency: true, price: 8_270, minDays: 3, maxDays: 6 },
  ];

  /** Pedido en GBA con la cotización de checkout. */
  const input = (
    lines: [string, number][],
    over: Partial<CreateOrderInput> = {},
  ): CreateOrderInput => ({
    cart: { lines: lines.map(([id, qty]) => ({ id, qty })) },
    zone: { zone: "AMBA", cp: "1824" },
    form,
    method: "TRANSFER",
    shippingCode: "moova-flex",
    quote: { quoteId: "q_1", options },
    now,
    ...over,
  });

  it("crea el pedido recalculando todo: dropship, costo de SM y sin tocar el stock propio", async () => {
    const { gel, vib } = await seed();
    const o = await createOrder(
      db,
      input([
        [gel.id, 1],
        [vib.id, 1],
      ]),
    );
    expect(o.code).toMatch(/^TS-/);
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { items: true } });
    // 54.400 ≥ 40.000 (GBA): moova-flex gratis · sin cuenta, transferencia a precio de lista
    expect(row).toMatchObject({
      status: "PENDING_PAYMENT",
      zone: "AMBA",
      subtotal: 54_400,
      discount: 0,
      shippingCharged: 0,
      shippingCost: 7_085,
      total: 54_400,
      quoteId: "q_1",
      shippingCode: "moova-flex",
    });
    expect(row.paymentDueAt!.getTime() - now.getTime()).toBe(24 * 3_600_000);
    expect(row.items.map((i) => [i.source, i.unitCost]).sort()).toEqual([
      ["DROPSHIP", 20_000],
      ["DROPSHIP", 4_500],
    ]);
    expect(
      await db.localStock.findUniqueOrThrow({
        where: { productId: gel.id },
        select: { quantity: true },
      }),
    ).toEqual({ quantity: 2 });
  });

  it("Mar del Plata es Interior: paga lo cotizado por Correo, sin envío gratis", async () => {
    const { vib } = await seed();
    const correo = [
      { code: "ca-cp-dom", label: "Dom", toAgency: false, price: 11_200, minDays: 3, maxDays: 6 },
    ];
    const o = await createOrder(
      db,
      input([[vib.id, 1]], {
        zone: { zone: "INTERIOR", cp: "7600" },
        shippingCode: "ca-cp-dom",
        quote: { quoteId: "q_mdp", options: correo },
      }),
    );
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
      zone: "INTERIOR",
      postalCode: "7600",
      shippingCharged: 11_200,
      shippingCost: 11_200,
    });
  });

  it("sin stock de SM el pedido queda vacío", async () => {
    const { vib } = await seed();
    await db.supplierOffer.updateMany({ data: { stock: 0 } });
    const empty = createOrder(db, input([[vib.id, 1]]));
    await expect(empty).rejects.toBeInstanceOf(CheckoutError);
    await expect(empty).rejects.toThrow("Tu pedido quedó vacío");
  });

  it("compra mínima: el servidor la exige aunque el navegador se la saltee", async () => {
    const { gel } = await seed();
    await expect(createOrder(db, input([[gel.id, 1]]))).rejects.toThrow("La compra mínima es de");
    expect(await db.order.count()).toBe(0);
  });

  it("tope de pedidos sin pagar por cliente", async () => {
    const { vib } = await seed();
    for (let i = 0; i < 3; i++) await createOrder(db, input([[vib.id, 1]]));
    await expect(createOrder(db, input([[vib.id, 1]]))).rejects.toThrow(
      "Ya tenés pedidos esperando el pago",
    );
    // Otro cliente sí puede.
    const other = { ...form, email: "otra@example.com", phone: "2236660000" };
    await expect(createOrder(db, { ...input([[vib.id, 1]]), form: other })).resolves.toBeTruthy();
  });

  it("exige la cotización de checkout y la sucursal", async () => {
    const { vib } = await seed();
    const base = input([[vib.id, 1]], { shippingCode: "ca-cp-suc", quote: undefined });
    await expect(createOrder(db, base)).rejects.toThrow("Elegí una opción de envío.");
    await expect(createOrder(db, { ...base, quote: { quoteId: null, options } })).rejects.toThrow(
      "No pudimos confirmar el envío",
    );
    await expect(createOrder(db, { ...base, quote: { quoteId: "q_1", options } })).rejects.toThrow(
      "Elegí la sucursal",
    );
    const o = await createOrder(db, {
      ...base,
      quote: { quoteId: "q_1", options, agencyId: "1824A" },
    });
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { items: true } });
    // 42.500 ≥ 40.000 (GBA): la más barata gratis → sucursal paga la diferencia.
    expect(row).toMatchObject({
      shippingCharged: 1_185,
      shippingCost: 8_270,
      quoteId: "q_1",
      agencyId: "1824A",
      shippingCode: "ca-cp-suc",
    });
    expect(row.items[0]).toMatchObject({ source: "DROPSHIP", unitCost: 20_000 });
  });

  it("markPaid: paga una vez y despacha una vez", async () => {
    const { gel, vib } = await seed();
    const o = await createOrder(
      db,
      input([
        [gel.id, 1],
        [vib.id, 1],
      ]),
    );
    const dispatch = vi.fn(async () => {});
    const event = { provider: "TRANSFER" as const, externalId: "manual-1", status: "verified" };

    expect(await markPaid(db, o.id, { event, by: "brai", dispatch })).toEqual({
      status: "paid",
      dispatched: true,
    });
    expect(await markPaid(db, o.id, { event, dispatch })).toEqual({ status: "duplicate-event" });
    expect(await markPaid(db, o.id, { event: { ...event, externalId: "manual-2" } })).toEqual({
      status: "already-paid",
    });

    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
      status: "PAID",
      verifiedBy: "brai",
    });
    expect(dispatch).toHaveBeenCalledExactlyOnceWith(o.id);
    expect(await db.stockMovement.count()).toBe(0); // el stock propio no se toca
    expect(await db.paymentEvent.count()).toBe(2);
  });

  it("markPaid despacha a SM y si SM falla queda PAID para el cron", async () => {
    const { vib } = await seed();
    const o = await createOrder(db, input([[vib.id, 1]], { method: "MP" }));
    const failing = vi.fn(async () => {
      throw new Error("SM caído");
    });
    const r = await markPaid(db, o.id, {
      event: { provider: "MP", externalId: "1", status: "approved" },
      dispatch: failing,
    });
    expect(r).toEqual({ status: "paid", dispatched: false, dispatchError: "SM caído" });

    const ok = vi.fn(async (id: string) => {
      await db.order.update({ where: { id }, data: { supplierOrderId: 1, status: "FULFILLING" } });
    });
    expect(await retryDispatch(db, ok)).toEqual({ retried: 1, ok: 1, failed: 0 });
    expect(await retryDispatch(db, ok)).toEqual({ retried: 0, ok: 0, failed: 0 });

    const o2 = await createOrder(db, input([[vib.id, 1]]));
    await markPaid(db, o2.id, {
      event: { provider: "TRANSFER", externalId: "x", status: "verified" },
    });
    expect(await retryDispatch(db, failing)).toEqual({ retried: 1, ok: 0, failed: 1 });
    expect(
      await markPaid(db, o2.id, {
        event: { provider: "TRANSFER", externalId: "y", status: "verified" },
        dispatch: ok,
      }),
    ).toEqual({ status: "already-paid" });
  });

  it("vence la transferencia impaga; un pago tardío queda para revisar", async () => {
    const { gel } = await seed();
    const o = await createOrder(db, input([[gel.id, 2]]));
    expect(await expireOrders(db, new Date(now.getTime() + 23 * 3_600_000))).toEqual({
      expired: 0,
    });
    expect(await expireOrders(db, new Date(now.getTime() + 25 * 3_600_000))).toEqual({
      expired: 1,
    });
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
      status: "CANCELLED",
    });
    expect(await cancelOrder(db, o.id, "otra vez")).toEqual({ status: "noop" });

    const late = await markPaid(db, o.id, {
      event: { provider: "TRANSFER", externalId: "z", status: "verified" },
    });
    expect(late).toEqual({ status: "late" });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).needsAttention).toBe(true);
  });

  // ── Webhook de MP ───────────────────────────────────

  function fakeMp(order: Record<string, unknown>): Pick<MpClient, "getOrder"> {
    return { getOrder: vi.fn(async () => mpOrderSchema.parse(order)) };
  }

  it("webhook: aprobado paga una vez; duplicado no hace nada; reembolso cancela", async () => {
    const { gel } = await seed();
    const o = await createOrder(db, input([[gel.id, 2]], { method: "MP" }));
    const total = (await db.order.findUniqueOrThrow({ where: { id: o.id } })).total;
    const approved = {
      id: "ORD77",
      status: "processed",
      status_detail: "accredited",
      external_reference: o.id,
      total_paid_amount: `${total}.00`,
      currency: "ARS",
    };

    const onPaid = vi.fn(async () => {});
    expect(await processMpOrder(db, fakeMp(approved), "ORD77", { onPaid })).toEqual({
      result: "paid",
    });
    expect(await processMpOrder(db, fakeMp(approved), "ORD77", { onPaid })).toEqual({
      result: "duplicate",
    });
    expect(onPaid).toHaveBeenCalledExactlyOnceWith(o.id); // un solo email de pago

    const refunded = { ...approved, status: "refunded", status_detail: "refunded" };
    expect(await processMpOrder(db, fakeMp(refunded), "ORD77")).toEqual({ result: "cancelled" });
    expect(await processMpOrder(db, fakeMp(refunded), "ORD77")).toEqual({ result: "duplicate" });
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
      status: "CANCELLED",
    });
    expect(await db.stockMovement.count()).toBe(0);
  });

  it("webhook: ticket pendiente extiende la reserva; rechazado y monto distinto no pagan", async () => {
    const { gel } = await seed();
    const o = await createOrder(db, input([[gel.id, 2]], { method: "MP" }));
    const before = (await db.order.findUniqueOrThrow({ where: { id: o.id } })).paymentDueAt!;
    const base = {
      id: "ORD1",
      external_reference: o.id,
      total_paid_amount: "1.00",
      currency: "ARS",
    };
    const ticket = { payments: [{ payment_method: { type: "ticket" } }] };

    expect(
      await processMpOrder(
        db,
        fakeMp({
          ...base,
          status: "action_required",
          created_date: now.toISOString(),
          transactions: ticket,
        }),
        "ORD1",
        { now },
      ),
    ).toEqual({ result: "waiting" });
    const after = (await db.order.findUniqueOrThrow({ where: { id: o.id } })).paymentDueAt!;
    expect(after.getTime()).toBeGreaterThan(before.getTime() + 48 * 3_600_000);

    expect(
      await processMpOrder(db, fakeMp({ ...base, id: "ORD2", status: "failed" }), "ORD2"),
    ).toEqual({
      result: "ignored",
    });
    expect(
      await processMpOrder(db, fakeMp({ ...base, id: "ORD3", status: "processed" }), "ORD3"),
    ).toEqual({
      result: "attention",
    });
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row).toMatchObject({ status: "PENDING_PAYMENT", needsAttention: true });
    expect(row.attentionNote).toContain("monto pagado 1");
    expect(
      await processMpOrder(
        db,
        fakeMp({ ...base, id: "ORD4", external_reference: "otro", status: "processed" }),
        "ORD4",
      ),
    ).toEqual({
      result: "unknown-order",
    });
  });

  it("cancelar un pedido ya despachado a SM lo marca para revisar", async () => {
    const { vib } = await seed();
    const o = await createOrder(db, input([[vib.id, 1]]));
    await markPaid(db, o.id, {
      event: { provider: "TRANSFER", externalId: "1", status: "verified" },
    });
    await db.order.update({
      where: { id: o.id },
      data: { supplierOrderId: 99, status: "FULFILLING" },
    });
    expect(await cancelOrder(db, o.id, "reembolso")).toEqual({
      status: "cancelled",
      from: "FULFILLING",
    });
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row.needsAttention).toBe(true);
    expect(row.attentionNote).toContain("avisar a SM (pedido 99)");
  });
});
