import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "../catalog/queries";
import {
  minOrderError,
  buildCheckout,
  checkoutFormSchema,
  checkoutTotals,
  needsQuote,
  shipmentLines,
  shippingLabel,
  type QuotedOption,
} from "./checkout";
import { buildOrderView, formatDue, itemsCount, type OrderForView } from "./order-view";

const p = (id: string, price: number, sm: number): CatalogProduct => ({
  id,
  slug: id,
  name: id,
  description: null,
  price,
  category: "x",
  brand: null,
  featured: false,
  combo: false,
  images: [],
  silhouette: "sh-x",
  lowStock: false,
  availabilityInput: { offers: [{ supplier: "SM", mode: "DROPSHIP", stock: sm }] },
});

const gel = p("gel", 11_900, 20);
const vib = p("vib", 42_500, 8);
const succ = p("succ", 54_900, 12);
const sin = p("sin", 9_900, 0); // sin stock en SM: no se vende
const products = [gel, vib, succ, sin];
const GBA = { zone: "AMBA", cp: "1824" } as const;
const INT = { zone: "INTERIOR", cp: "5000" } as const;
const MDP = { zone: "INTERIOR", cp: "7600" } as const;
/** Montos altos a propósito: estos pedidos no llegan al envío gratis. */
const HIGH = { CABA: 50_000, GBA: 65_000, INTERIOR: 80_000 };
const cart = (lines: [string, number][]) => ({ lines: lines.map(([id, qty]) => ({ id, qty })) });
const quoted: QuotedOption[] = [
  { code: "moova-flex", label: "YIP", toAgency: false, price: 7_085, minDays: 1, maxDays: 2 },
  { code: "ca-cp-suc", label: "Correo suc", toAgency: true, price: 8_270, minDays: 3, maxDays: 6 },
  {
    code: "ca-cp-dom",
    label: "Correo dom",
    toAgency: false,
    price: 13_303,
    minDays: 3,
    maxDays: 3,
  },
];

describe("checkout (todo cotizado por SM)", () => {
  it("GBA sobre el umbral: gratis hasta el domicilio más barato, lo demás paga la diferencia", () => {
    const c = buildCheckout(cart([["vib", 1]]), products, GBA, quoted, {
      CABA: 30_000,
      GBA: 40_000,
      INTERIOR: null,
    });
    expect(c.freeShipping).toBe(true); // 42.500 ≥ 40.000
    // Con un monto más alto no llega.
    expect(buildCheckout(cart([["vib", 1]]), products, GBA, quoted, HIGH).freeShipping).toBe(false);
    expect(c.choices.map((o) => [o.code, o.label, o.charged, o.cost])).toEqual([
      ["moova-flex", "Envío rápido a domicilio", 0, 7_085],
      ["ca-cp-suc", "Retiro en sucursal de Correo", 1_185, 8_270],
      ["ca-cp-dom", "Correo a domicilio", 6_218, 13_303],
    ]);
    expect(c.choices[0].detail).toBe("1 a 2 días hábiles.");
    expect(c.choices[1].detail).toBe(
      "Retirás con tu DNI. 3 a 6 días hábiles. Con tu envío gratis, pagás solo la diferencia.",
    );
    expect(c.choices[2].detail).toBe(
      "3 días hábiles. Con tu envío gratis, pagás solo la diferencia.",
    );
    expect(needsQuote(c)).toBe(true);
    expect(shipmentLines(c)).toEqual(["vib × 1"]);
    expect(c.lines[0]!.source).toBe("DROPSHIP");
  });

  it("Mar del Plata es Interior: si no llega al monto, paga lo cotizado", () => {
    const c = buildCheckout(cart([["succ", 1]]), products, MDP, quoted, HIGH);
    expect(c.freeShipping).toBe(false);
    expect(c.choices.map((o) => o.charged)).toEqual([7_085, 8_270, 13_303]);
  });

  it("lo que no tiene stock en SM queda afuera y se avisa", () => {
    const c = buildCheckout(
      cart([
        ["sin", 1],
        ["vib", 1],
      ]),
      products,
      INT,
      quoted,
      HIGH,
    );
    expect(c.lines.map((l) => l.productId)).toEqual(["vib"]);
    expect(c.leftOut).toEqual(["sin"]);
    expect(c.freeShipping).toBe(false); // no llega al monto
    expect(c.choices[0].charged).toBe(7_085);
  });

  it("sin cotización todavía: sin opciones; vacío no necesita cotizar", () => {
    const c = buildCheckout(cart([["vib", 1]]), products, INT);
    expect(c.choices).toEqual([]);
    expect(needsQuote(c)).toBe(true);
    const empty = buildCheckout(cart([["nada", 1]]), products, INT, quoted);
    expect(empty.lines).toEqual([]);
    expect(needsQuote(empty)).toBe(false);
    expect(checkoutTotals(empty, "moova-flex", "MP")).toBeNull();
  });

  it("totales: mismo precio con transferencia o MP", () => {
    const c = buildCheckout(cart([["succ", 1]]), products, INT, quoted, HIGH);
    expect(checkoutTotals(c, "ca-cp-dom", "TRANSFER")).toMatchObject({
      subtotal: 54_900,
      discount: 0,
      shippingCharged: 13_303,
      shippingCost: 13_303,
      total: 68_203,
      welcome: null,
    });
    expect(checkoutTotals(c, "ca-cp-dom", "MP")?.total).toBe(68_203);
    expect(checkoutTotals(c, "inexistente", "MP")).toBeNull();
  });

  it("totales: bienvenida del club con transferencia, si deja el 15 %", () => {
    const c = buildCheckout(cart([["succ", 1]]), products, INT, quoted, HIGH);
    const club = (cost: number) => ({ eligible: true, costs: new Map([["succ", cost]]) });
    expect(checkoutTotals(c, "ca-cp-dom", "TRANSFER", club(30_000))).toMatchObject({
      discount: 5_490,
      total: 62_713,
      welcome: "applied",
    });
    expect(checkoutTotals(c, "ca-cp-dom", "MP", club(30_000))).toMatchObject({
      discount: 0,
      welcome: null,
    });
    // Sin costo cargado o con poco margen, no se aplica.
    expect(checkoutTotals(c, "ca-cp-dom", "TRANSFER", club(45_000))).toMatchObject({
      discount: 0,
      welcome: "blocked",
    });
    expect(
      checkoutTotals(c, "ca-cp-dom", "TRANSFER", { eligible: true, costs: new Map() }),
    ).toMatchObject({ welcome: "blocked" });
  });

  it("nombres de envío por code", () => {
    expect(shippingLabel("ca-ep-dom")).toBe("Correo Expreso a domicilio");
    expect(shippingLabel("ca-ep-suc")).toBe("Retiro en sucursal de Correo");
    expect(shippingLabel("otro")).toBe("Envío a domicilio");
    const c = buildCheckout(cart([["vib", 1]]), products, INT, [
      { code: "nuevo", label: "Algo nuevo", toAgency: false, price: 1, minDays: 1, maxDays: 1 },
    ]);
    expect(c.choices[0]).toMatchObject({ label: "Algo nuevo", detail: "1 día hábil." });
  });
});

describe("compra mínima", () => {
  it("avisa cuánto falta; desde el monto exacto no hay error", () => {
    expect(minOrderError({ subtotal: 12_500 })?.replace(/\u00a0/g, " ")).toBe(
      "La compra mínima es de $ 20.000. Te faltan $ 7.500.",
    );
    expect(minOrderError({ subtotal: 20_000 })).toBeNull();
  });
});

describe("formulario de checkout", () => {
  const ok = {
    name: " Ana Pérez ",
    email: "ANA@Mail.com",
    phone: "223 555-1234",
    locality: "Córdoba",
    province: "Córdoba",
    street: "Colón",
    number: "1234",
  };
  it("normaliza y acepta lo mínimo", () => {
    expect(checkoutFormSchema.parse(ok)).toMatchObject({
      name: "Ana Pérez",
      email: "ana@mail.com",
    });
  });
  it("mensajes claros", () => {
    const r = checkoutFormSchema.safeParse({ ...ok, email: "x", phone: "12", street: " " });
    expect(r.success).toBe(false);
    const msgs = r.error!.issues.map((i) => i.message);
    expect(msgs).toEqual(expect.arrayContaining(["Revisá el email.", "Escribí la calle."]));
  });
});

// ── Página del pedido ─────────────────────────────────

const order = (over: Partial<OrderForView> = {}): OrderForView => ({
  code: "TS-7K3QX9",
  status: "PENDING_PAYMENT",
  paymentMethod: "TRANSFER",
  subtotal: 54_400,
  discount: 5_440,
  shippingCharged: 7_700,
  total: 56_660,
  paymentDueAt: new Date("2026-11-27T17:05:00Z"),
  trackingCode: null,
  shippingCode: "ca-cp-suc",
  items: [
    { name: "Gel", quantity: 1 },
    { name: "Vibrador", quantity: 1 },
  ],
  lastMpStatus: null,
  ...over,
});

/** formatMoney usa espacio duro: para comparar con texto plano. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v).replace(/\u00a0/g, " "));

describe("vista del pedido", () => {
  it("transferencia pendiente: monto, plazo y líneas", () => {
    const v = plain(buildOrderView(order()));
    expect(v.title).toBe("Falta tu transferencia");
    expect(v.transfer).toEqual({
      amount: "$ 56.660",
      dueAt: "2026-11-27T17:05:00.000Z",
    });
    expect(v.badge).toEqual({ cls: "b-plazo", text: "Pendiente de pago" });
    expect(v.lines).toEqual(["Gel × 1", "Vibrador × 1"]);
    expect(v.steps[0]).toMatchObject({ state: "now", note: "Esperamos tu pago para seguir." });
    expect(v.delivery).toBe("Retiro en sucursal de Correo");
    expect(v.totals).toEqual([
      { k: "Subtotal", v: "$ 54.400" },
      { k: "Bienvenida Club Tésera 10% OFF", v: "− $ 5.440" },
      { k: "Envío", v: "$ 7.700" },
    ]);
    expect(JSON.stringify(v)).not.toMatch(/encargo|tanda|cadete/i);
  });

  it("MP: esperando, ticket de efectivo y rechazado", () => {
    const mp = (s: string | null) =>
      buildOrderView(order({ paymentMethod: "MP", discount: 0, lastMpStatus: s }));
    expect(mp(null)).toMatchObject({
      mp: "waiting",
      title: "Estamos esperando tu pago",
      transfer: null,
    });
    expect(mp("pending").mp).toBe("ticket");
    expect(mp("in_process").lead).toContain("Rapipago");
    expect(mp("rejected")).toMatchObject({ mp: "rejected", title: "El pago no se aprobó" });
    expect(mp("cancelled").mp).toBe("rejected");
  });

  it("pagado con envío gratis", () => {
    const v = buildOrderView(order({ status: "PAID", shippingCharged: 0, discount: 0 }));
    expect(v.title).toBe("¡Listo, recibimos tu pedido!");
    expect(v.badge).toEqual({ cls: "b-hoy", text: "Pagado" });
    expect(v.steps.map((s) => s.state)).toEqual(["done", "now", "todo", "todo", "todo"]);
    expect(plain(v.totals.at(-1))).toEqual({ k: "Envío", v: "Gratis" });
    expect(v.mp).toBeNull();
  });

  it("enviado con tracking y entregado", () => {
    const shipped = buildOrderView(
      order({
        status: "SHIPPED",
        trackingCode: "123",
        shippingCode: "moova-flex",
        items: [{ name: "Vib", quantity: 2 }],
      }),
    );
    expect(shipped).toMatchObject({
      title: "Tu pedido está en marcha",
      trackingCode: "123",
      delivery: "Envío rápido a domicilio",
      lines: ["Vib × 2"],
    });
    const done = buildOrderView(order({ status: "DELIVERED", shippingCode: null }));
    expect(done).toMatchObject({
      title: "Tu pedido llegó",
      badge: { cls: "b-ok", text: "Entregado" },
      delivery: "",
    });
  });

  it("cancelado", () => {
    const v = buildOrderView(order({ status: "CANCELLED" }));
    expect(v).toMatchObject({
      cancelled: true,
      title: "Pedido cancelado",
      steps: [],
      transfer: null,
    });
    expect(v.badge.cls).toBe("b-no");
  });

  it("transferencia pendiente sin vencimiento no muestra el bloque", () => {
    expect(buildOrderView(order({ paymentDueAt: null })).transfer).toBeNull();
  });

  it("formatos", () => {
    expect(formatDue("2026-11-27T17:05:00Z")).toMatch(/27 de noviembre.*14:05/);
    expect(itemsCount(order())).toBe("2 productos");
  });
});
