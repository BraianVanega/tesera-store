import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "../catalog/queries";
import {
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
  it("GBA sobre el umbral: la más barata gratis, las demás pagan la diferencia", () => {
    const c = buildCheckout(cart([["vib", 1]]), products, GBA, quoted);
    expect(c.freeShipping).toBe(true); // 42.500 ≥ 40.000
    expect(c.choices.map((o) => [o.code, o.label, o.charged, o.cost])).toEqual([
      ["moova-flex", "Envío rápido a domicilio", 0, 7_085],
      ["ca-cp-suc", "Retiro en sucursal de Correo", 1_185, 8_270],
      ["ca-cp-dom", "Correo a domicilio", 6_218, 13_303],
    ]);
    expect(c.choices[1].detail).toBe("Retirás con tu DNI. 3 a 6 días hábiles.");
    expect(c.choices[2].detail).toBe("3 días hábiles.");
    expect(needsQuote(c)).toBe(true);
    expect(shipmentLines(c)).toEqual(["vib × 1"]);
    expect(c.lines[0]!.source).toBe("DROPSHIP");
  });

  it("Mar del Plata es Interior: paga lo cotizado, sin envío gratis", () => {
    const c = buildCheckout(cart([["succ", 1]]), products, MDP, quoted);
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
    );
    expect(c.lines.map((l) => l.productId)).toEqual(["vib"]);
    expect(c.leftOut).toEqual(["sin"]);
    expect(c.freeShipping).toBe(false); // Interior: sin envío gratis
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

  it("totales: transferencia con 10 % OFF solo sobre productos", () => {
    const c = buildCheckout(cart([["succ", 1]]), products, INT, quoted);
    expect(checkoutTotals(c, "ca-cp-dom", "TRANSFER")).toMatchObject({
      subtotal: 54_900,
      discount: 5_490,
      shippingCharged: 13_303,
      shippingCost: 13_303,
      total: 62_713,
    });
    expect(checkoutTotals(c, "ca-cp-dom", "MP")?.total).toBe(68_203);
    expect(checkoutTotals(c, "ca-cp-dom", "MP")?.benefit).toBeNull();
    expect(checkoutTotals(c, "inexistente", "MP")).toBeNull();
  });

  it("Club Tésera: la bienvenida se aplica si el pedido banca el piso de margen", () => {
    const c = buildCheckout(cart([["succ", 1]]), products, INT, quoted);
    const barato = new Map([["succ", 20_000]]); // lista 54.900 → margen amplio
    expect(checkoutTotals(c, "ca-cp-dom", "MP", { eligible: true, costs: barato })).toMatchObject({
      benefit: "WELCOME_DISCOUNT",
      discount: 5_490,
      total: 62_713,
    });
    // Sin costo conocido: no se puede asegurar el piso → totales de siempre.
    expect(
      checkoutTotals(c, "ca-cp-dom", "MP", { eligible: true, costs: new Map() }),
    ).toMatchObject({ benefit: null, total: 68_203 });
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
  paymentProofUrl: null,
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
      proofSent: false,
    });
    expect(v.badge).toEqual({ cls: "b-plazo", text: "Pendiente de pago" });
    expect(v.lines).toEqual(["Gel × 1", "Vibrador × 1"]);
    expect(v.steps[0]).toMatchObject({ state: "now", note: "Esperamos tu pago para seguir." });
    expect(v.delivery).toBe("Retiro en sucursal de Correo");
    expect(v.totals).toEqual([
      { k: "Subtotal", v: "$ 54.400" },
      { k: "Transferencia 10% OFF", v: "− $ 5.440" },
      { k: "Envío", v: "$ 7.700" },
    ]);
    expect(JSON.stringify(v)).not.toMatch(/encargo|tanda|cadete/i);
  });

  it("bienvenida del Club Tésera: el descuento y el envío dicen de dónde vienen", () => {
    const mp = plain(buildOrderView(order({ paymentMethod: "MP", benefit: "WELCOME_DISCOUNT" })));
    expect(mp.totals[1]).toEqual({ k: "Bienvenida Club Tésera", v: "− $ 5.440" });
    const tr = plain(
      buildOrderView(order({ shippingCharged: 0, benefit: "WELCOME_FREE_SHIPPING" })),
    );
    expect(tr.totals.slice(1)).toEqual([
      { k: "Transferencia 10% OFF", v: "− $ 5.440" },
      { k: "Envío (bienvenida Club Tésera)", v: "Gratis" },
    ]);
  });

  it("comprobante ya enviado", () => {
    expect(buildOrderView(order({ paymentProofUrl: "x" })).transfer?.proofSent).toBe(true);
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
