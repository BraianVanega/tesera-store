/**
 * Club Tésera contra Postgres real (base de pruebas, se vacía en cada test).
 * Corre solo con TEST_DATABASE_URL.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  GENERIC_LOGIN_ERROR,
  TOO_MANY,
  addStockAlert,
  authenticate,
  createSession,
  deleteCustomer,
  deleteSession,
  hasStockAlert,
  issueVerifyToken,
  listCustomerOrders,
  listStockAlerts,
  notifyStockAlerts,
  purgeAuthAttempts,
  registerCustomer,
  removeStockAlert,
  requestPasswordReset,
  resetPassword,
  saveDiscreetPref,
  saveProfile,
  sessionCustomer,
  verifyEmail,
} from "../../src/lib/account/service";
import { createOrder, type CreateOrderInput } from "../../src/lib/orders/create";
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

describe.skipIf(!url)("Club Tésera (integración)", () => {
  let db: PrismaClient;
  const now = new Date("2026-12-10T15:00:00Z");
  const later = (min: number) => new Date(now.getTime() + min * 60_000);
  const IP = "10.0.0.1";

  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "Customer", "CustomerSession", "CustomerToken", "AuthAttempt", "StockAlert", "PaymentEvent", "Order", "OrderItem", "Product", "SupplierOffer", "IntegrationLog" CASCADE',
    );
    await seedFreeShipping(db);
  });

  async function newCustomer(email = "ana@example.com", verified = true) {
    const r = await registerCustomer(db, { email, password: "clave-segura" }, IP, now);
    if (!r.ok) throw new Error(r.error);
    if (verified) {
      await db.customer.update({ where: { id: r.customerId }, data: { emailVerifiedAt: now } });
    }
    const c = await sessionCustomer(db, (await createSession(db, r.customerId, now)).token, now);
    return c!;
  }

  it("alta, login con el mismo mensaje para todo error y sesión con vencimiento", async () => {
    const r = await registerCustomer(
      db,
      { name: "Ana", email: "ana@example.com", password: "clave-segura" },
      IP,
      now,
    );
    expect(r.ok).toBe(true);
    const row = await db.customer.findUniqueOrThrow({ where: { email: "ana@example.com" } });
    expect(row.passwordHash).not.toContain("clave-segura");

    const dup = await registerCustomer(
      db,
      { email: "ana@example.com", password: "otra-clave" },
      IP,
      now,
    );
    expect(dup.ok).toBe(false);

    expect(await authenticate(db, { email: "ana@example.com", password: "mal" }, IP, now)).toEqual({
      ok: false,
      error: GENERIC_LOGIN_ERROR,
    });
    expect(await authenticate(db, { email: "nadie@example.com", password: "x" }, IP, now)).toEqual({
      ok: false,
      error: GENERIC_LOGIN_ERROR,
    });
    const ok = await authenticate(
      db,
      { email: "ana@example.com", password: "clave-segura" },
      IP,
      now,
    );
    expect(ok).toEqual({ ok: true, customerId: row.id });

    const s = await createSession(db, row.id, now);
    expect((await sessionCustomer(db, s.token, now))?.email).toBe("ana@example.com");
    expect(await sessionCustomer(db, s.token, later(31 * 24 * 60))).toBeNull();
    expect(await sessionCustomer(db, "otro-token", now)).toBeNull();
    expect(await sessionCustomer(db, undefined, now)).toBeNull();
    await deleteSession(db, s.token);
    await deleteSession(db, undefined);
    expect(await sessionCustomer(db, s.token, now)).toBeNull();
    // En la base no queda el token en claro.
    expect(await db.customerSession.count({ where: { tokenHash: s.token } })).toBe(0);
  });

  it("límite de intentos por email y por IP; las claves se guardan hasheadas", async () => {
    await newCustomer();
    for (let i = 0; i < 5; i++) {
      await authenticate(db, { email: "ana@example.com", password: "mal" }, IP, now);
    }
    const blocked = await authenticate(
      db,
      { email: "ana@example.com", password: "clave-segura" },
      IP,
      now,
    );
    expect(blocked).toEqual({ ok: false, error: TOO_MANY });
    const keys = (await db.authAttempt.findMany()).map((a) => a.key).join(" ");
    expect(keys).not.toContain("ana");
    expect(keys).not.toContain("10.0.0.1");
    // Pasada la ventana, entra.
    const ok = await authenticate(
      db,
      { email: "ana@example.com", password: "clave-segura" },
      IP,
      later(16),
    );
    expect(ok.ok).toBe(true);
    // Por IP: muchos emails distintos desde la misma IP.
    for (let i = 0; i < 20; i++) {
      await authenticate(db, { email: `x${i}@example.com`, password: "mal" }, "10.0.0.9", now);
    }
    expect(
      await authenticate(
        db,
        { email: "ana@example.com", password: "clave-segura" },
        "10.0.0.9",
        now,
      ),
    ).toEqual({
      ok: false,
      error: TOO_MANY,
    });
    for (let i = 0; i < 20; i++) {
      await registerCustomer(
        db,
        { email: "ana@example.com", password: "clave-segura" },
        "10.0.0.7",
        now,
      );
    }
    expect(
      await registerCustomer(
        db,
        { email: "nueva@example.com", password: "clave-segura" },
        "10.0.0.7",
        now,
      ),
    ).toEqual({ ok: false, error: TOO_MANY });
    await purgeAuthAttempts(db, later(25 * 60));
    expect(await db.authAttempt.count()).toBe(0);
  });

  it("verificar email y restablecer contraseña con links de un solo uso", async () => {
    const c = await newCustomer("ana@example.com", false);
    const t = await issueVerifyToken(db, c.id, now);
    expect(await verifyEmail(db, t, later(49 * 60))).toBe(false); // vencido
    const t2 = await issueVerifyToken(db, c.id, now);
    expect(await verifyEmail(db, t2, now)).toBe(true);
    expect(await verifyEmail(db, t2, now)).toBe(false); // ya usado
    expect(await verifyEmail(db, "x".repeat(43), now)).toBe(false);

    expect(await requestPasswordReset(db, "nadie@example.com", IP, now)).toBeNull();
    const r = await requestPasswordReset(db, "ana@example.com", IP, now);
    expect(r).not.toBeNull();
    // Un link de restablecer no sirve para verificar (y viceversa).
    expect(await verifyEmail(db, r!.token, now)).toBe(false);
    const s = await createSession(db, c.id, now);
    expect(await resetPassword(db, r!.token, "clave-nueva-1", now)).toBe(c.id);
    expect(await resetPassword(db, r!.token, "otra", now)).toBeNull();
    expect(await sessionCustomer(db, s.token, now)).toBeNull(); // cierra las sesiones abiertas
    expect(
      (await authenticate(db, { email: "ana@example.com", password: "clave-nueva-1" }, IP, now)).ok,
    ).toBe(true);
    // Límite de pedidos de restablecer por email.
    await requestPasswordReset(db, "ana@example.com", IP, now);
    await requestPasswordReset(db, "ana@example.com", IP, now);
    expect(await requestPasswordReset(db, "ana@example.com", IP, now)).toBeNull();
  });

  it("restablecer también verifica un email sin confirmar", async () => {
    const c = await newCustomer("bea@example.com", false);
    const r = await requestPasswordReset(db, "bea@example.com", IP, now);
    await resetPassword(db, r!.token, "clave-nueva-1", now);
    expect((await db.customer.findUniqueOrThrow({ where: { id: c.id } })).emailVerifiedAt).toEqual(
      now,
    );
  });

  // ── Pedidos con la bienvenida ──────────────────────

  const options = [
    { code: "moova-flex", label: "YIP", toAgency: false, price: 7_085, minDays: 1, maxDays: 2 },
  ];
  const form = {
    name: "Ana Pérez",
    email: "ana@example.com",
    phone: "2235551234",
    locality: "San Isidro",
    province: "Buenos Aires",
    street: "Colón",
    number: "1234",
  };

  /** Vibrador de costo 20.000 a 42.500 de lista: banca el 10 % y el piso del 15 %. */
  async function seedProduct(stock = 10) {
    return db.product.create({
      data: {
        slug: "vib",
        name: "Vibrador",
        price: 42_500,
        category: "vibradores",
        published: true,
        offers: {
          create: [
            {
              supplier: "SM",
              supplierSku: "V1",
              mode: "DROPSHIP",
              cost: 20_000,
              stock,
              stockState: "disponible",
              syncedAt: new Date(), // createOrder mide la frescura con la hora real
            },
          ],
        },
      },
    });
  }

  const input = (productId: string, over: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
    cart: { lines: [{ id: productId, qty: 1 }] },
    zone: { zone: "AMBA", cp: "1824" },
    form,
    method: "MP",
    shippingCode: "moova-flex",
    quote: { quoteId: "q_1", options },
    now,
    ...over,
  });

  it("pedido con cuenta: MP a precio de lista, vinculado y con datos guardados", async () => {
    const vib = await seedProduct();
    const c = await newCustomer();
    const o = await createOrder(db, input(vib.id, { customer: c, saveToAccount: true }));
    // 42.500 ≥ 40.000 (GBA): envío gratis · MP sin descuento
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
      customerId: c.id,
      subtotal: 42_500,
      discount: 0,
      shippingCharged: 0,
      total: 42_500,
    });
    expect(await db.customer.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({
      name: "Ana Pérez",
      phone: "2235551234",
      street: "Colón",
      streetNumber: "1234",
      postalCode: "1824",
    });
    // Sin "guardar": el pedido se vincula igual y los datos no cambian.
    const o2 = await createOrder(
      db,
      input(vib.id, { customer: c, form: { ...form, street: "Otra" }, method: "TRANSFER" }),
    );
    expect(await db.order.findUniqueOrThrow({ where: { id: o2.id } })).toMatchObject({
      customerId: c.id,
      discount: 4_250, // bienvenida: primera compra pagando por transferencia
    });
    expect((await db.customer.findUniqueOrThrow({ where: { id: c.id } })).street).toBe("Colón");
    expect((await listCustomerOrders(db, c.id)).map((x) => x.code).sort()).toEqual(
      [o.code, o2.code].sort(),
    );
  });

  it("bienvenida: solo transferencia, email verificado y una sola vez", async () => {
    const vib = await seedProduct();
    const transfer = (over: Partial<CreateOrderInput> = {}) =>
      createOrder(db, input(vib.id, { method: "TRANSFER", ...over }));
    const discountOf = async (id: string) =>
      (await db.order.findUniqueOrThrow({ where: { id } })).discount;

    // Invitado: precio de lista.
    expect(await discountOf((await transfer()).id)).toBe(0);
    // Cuenta sin verificar el email: tampoco.
    const sinVerificar = await newCustomer("beto@example.com", false);
    const otherForm = { ...form, email: "beto@example.com", phone: "2235550000" };
    expect(await discountOf((await transfer({ customer: sinVerificar, form: otherForm })).id)).toBe(
      0,
    );

    // Verificada: la primera transferencia tiene el 10 % (la del invitado no era compra).
    const c = await newCustomer("carla@example.com");
    const carla = { ...form, email: "carla@example.com", phone: "2235559999" };
    const first = await transfer({ customer: c, form: carla });
    expect(await discountOf(first.id)).toBe(4_250);
    // Con ese pedido pendiente, otro no la repite.
    expect(await discountOf((await transfer({ customer: c, form: carla })).id)).toBe(0);
    // Pagado el primero, ya no es la primera compra (aunque el pendiente venza).
    await db.order.update({ where: { id: first.id }, data: { status: "PAID" } });
    await db.order.updateMany({
      where: { customerId: c.id, id: { not: first.id } },
      data: { status: "CANCELLED" },
    });
    expect(await discountOf((await transfer({ customer: c, form: carla })).id)).toBe(0);
  });

  it("modo discreto guardado en la cuenta y en la sesión", async () => {
    const c = await newCustomer();
    expect(c.discreet).toBe(false);
    await saveDiscreetPref(db, c.id, true);
    const s = await createSession(db, c.id, now);
    expect((await sessionCustomer(db, s.token, now))?.discreet).toBe(true);
    await saveDiscreetPref(db, c.id, false);
    expect((await db.customer.findUniqueOrThrow({ where: { id: c.id } })).discreet).toBe(false);
  });

  it("datos de entrega desde /cuenta", async () => {
    const c = await newCustomer();
    await saveProfile(db, c.id, {
      name: "Ana",
      phone: "2235551234",
      street: "Colón",
      streetNumber: "1234",
      floor: null,
      locality: "Mar del Plata",
      postalCode: "7600",
      province: "Buenos Aires",
      provinceId: 1,
      deliveryNotes: null,
    });
    expect(await db.customer.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({
      name: "Ana",
      locality: "Mar del Plata",
      postalCode: "7600",
      provinceId: 1,
      floor: null,
    });
  });

  it("avisos de stock: uno por persona cuando vuelve, sin repetir", async () => {
    const vib = await seedProduct(0);
    const c = await newCustomer();
    await addStockAlert(db, c.id, vib.id);
    await addStockAlert(db, c.id, vib.id); // idempotente
    expect(await hasStockAlert(db, c.id, vib.id)).toBe(true);
    const sent: string[] = [];
    const send = async (email: string) => {
      sent.push(email);
    };
    expect(await notifyStockAlerts(db, send, now)).toBe(0); // sigue sin stock
    expect((await listStockAlerts(db, c.id))[0]).toMatchObject({
      available: false,
      notified: false,
    });

    await db.supplierOffer.updateMany({ data: { stock: 5 } });
    expect(await notifyStockAlerts(db, send, now)).toBe(1);
    expect(await notifyStockAlerts(db, send, now)).toBe(0);
    expect(sent).toEqual(["ana@example.com"]);
    expect(await hasStockAlert(db, c.id, vib.id)).toBe(false);
    expect((await listStockAlerts(db, c.id))[0]).toMatchObject({ available: true, notified: true });

    await removeStockAlert(db, c.id, vib.id);
    expect(await listStockAlerts(db, c.id)).toEqual([]);
    expect(await notifyStockAlerts(db, send, now)).toBe(0);
  });

  it("borrar la cuenta: se va todo lo de la cuenta y el pedido queda sin vínculo", async () => {
    const vib = await seedProduct();
    const c = await newCustomer();
    const o = await createOrder(db, input(vib.id, { customer: c }));
    await addStockAlert(db, c.id, vib.id);
    await deleteCustomer(db, c.id);
    expect(await db.customer.count()).toBe(0);
    expect(await db.customerSession.count()).toBe(0);
    expect(await db.stockAlert.count()).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).customerId).toBeNull();
  });
});
