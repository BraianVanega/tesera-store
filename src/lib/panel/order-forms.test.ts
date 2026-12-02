import { describe, expect, it } from "vitest";
import { orderActions, ownPartsDone, pathToDelivered, type FulfillOrder } from "../orders/fulfill";
import {
  orderFiltersQuery,
  orderProfit,
  parseOrderFilters,
  readOrderAction,
  shortDate,
  timeLeft,
  whatsappNumber,
  whatsappToCustomer,
} from "./order-forms";

const order = (over: Partial<FulfillOrder> = {}): FulfillOrder => ({
  status: "PAID",
  paymentMethod: "MP",
  needsAttention: false,
  supplierOrderId: null,
  localDeliveredAt: null,
  items: [{ source: "LOCAL" }],
  encargos: [],
  ...over,
});

describe("acciones de un pedido", () => {
  it("transferencia pendiente: marcar pagado o cancelar", () => {
    expect(orderActions(order({ status: "PENDING_PAYMENT", paymentMethod: "TRANSFER" }))).toEqual([
      "markPaid",
      "cancel",
    ]);
    // MP pendiente: se confirma solo (webhook), no hay "marcar pagado".
    expect(orderActions(order({ status: "PENDING_PAYMENT" }))).toEqual(["cancel"]);
  });

  it("pagado de stock propio: entregar; ya entregado: nada más que cancelar", () => {
    expect(orderActions(order())).toEqual(["deliverLocal", "cancel"]);
    expect(orderActions(order({ localDeliveredAt: new Date() }))).toEqual(["cancel"]);
  });

  it("dropship: reintentar si no salió; 'llegó' solo con lo propio entregado", () => {
    const ds = order({ items: [{ source: "DROPSHIP" }] });
    expect(orderActions(ds)).toEqual(["retryDispatch", "cancel"]);
    expect(orderActions({ ...ds, supplierOrderId: 7, status: "FULFILLING" })).toEqual(["cancel"]);
    expect(orderActions({ ...ds, supplierOrderId: 7, status: "SHIPPED" })).toEqual([
      "deliverSupplier",
      "cancel",
    ]);
    const mixed = order({
      status: "SHIPPED",
      supplierOrderId: 7,
      items: [{ source: "LOCAL" }, { source: "DROPSHIP" }],
    });
    expect(orderActions(mixed)).toEqual(["deliverLocal", "cancel"]);
    expect(orderActions({ ...mixed, localDeliveredAt: new Date() })).toEqual([
      "deliverSupplier",
      "cancel",
    ]);
  });

  it("encargos abiertos, atención y estados finales", () => {
    const enc = order({ items: [{ source: "ENCARGO" }], encargos: [{ status: "PENDIENTE" }] });
    expect(orderActions(enc)).toEqual(["deliverEncargos", "cancel"]);
    expect(ownPartsDone(enc)).toBe(false);
    expect(
      ownPartsDone({ ...enc, encargos: [{ status: "ENTREGADO" }, { status: "CANCELADO" }] }),
    ).toBe(true);
    expect(orderActions(order({ status: "CANCELLED", needsAttention: true }))).toEqual(["resolve"]);
    expect(orderActions(order({ status: "DELIVERED", localDeliveredAt: new Date() }))).toEqual([
      "cancel",
    ]);
  });

  it("camino a entregado sin saltear estados", () => {
    expect(pathToDelivered("PAID")).toEqual(["FULFILLING", "SHIPPED", "DELIVERED"]);
    expect(pathToDelivered("SHIPPED")).toEqual(["DELIVERED"]);
    expect(pathToDelivered("DELIVERED")).toEqual([]);
    expect(pathToDelivered("CANCELLED")).toEqual([]);
    expect(pathToDelivered("PENDING_PAYMENT")).toEqual([]);
  });
});

describe("filtros y formularios de pedidos", () => {
  it("filtros: valores raros caen al default", () => {
    expect(parseOrderFilters({})).toEqual({ q: "", estado: "", pago: "", zona: "", page: 1 });
    expect(
      parseOrderFilters({
        q: " ts-abc ",
        estado: "cobrar",
        pago: "TRANSFER",
        zona: "MDP",
        page: "3",
      }),
    ).toEqual({ q: "TS-ABC", estado: "cobrar", pago: "TRANSFER", zona: "MDP", page: 3 });
    expect(
      parseOrderFilters({ q: "<script>", estado: "x", pago: ["MP", "x"], zona: "?", page: "-1" }),
    ).toEqual({ q: "", estado: "", pago: "MP", zona: "", page: 1 });
  });

  it("query string: omite vacíos y la página 1", () => {
    const f = parseOrderFilters({ estado: "pagados", page: "2" });
    expect(orderFiltersQuery(f)).toBe("?estado=pagados");
    expect(orderFiltersQuery(f, { page: 3 })).toBe("?estado=pagados&page=3");
    expect(orderFiltersQuery(f, { estado: "" })).toBe("");
  });

  it("acción: exige código válido e intent conocido; 'back' solo dentro del panel", () => {
    const fd = (o: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries(o)) f.set(k, v);
      return f;
    };
    const ok = readOrderAction(
      fd({ code: "TS-7K3QX9", intent: "markPaid", back: "/panel/pedidos/TS-7K3QX9" }),
    );
    expect(ok.success && ok.data.back).toBe("/panel/pedidos/TS-7K3QX9");
    const evil = readOrderAction(
      fd({ code: "TS-7K3QX9", intent: "cancel", back: "https://evil.example" }),
    );
    expect(evil.success && evil.data.back).toBe("/panel/hoy");
    expect(readOrderAction(fd({ code: "TS-7K3QX9", intent: "cancel" })).success).toBe(true);
    expect(readOrderAction(fd({ code: "x", intent: "cancel" })).success).toBe(false);
    expect(readOrderAction(fd({ code: "TS-7K3QX9", intent: "borrar" })).success).toBe(false);
  });
});

describe("contacto y textos", () => {
  it("teléfono argentino → WhatsApp", () => {
    expect(whatsappNumber("223 555-1234")).toBe("5492235551234");
    expect(whatsappNumber("0223 15 555-1234")).toBe("5492235551234");
    expect(whatsappNumber("+54 9 11 5555-1234")).toBe("5491155551234");
    expect(whatsappNumber("+54 223 555 1234")).toBe("5492235551234");
    expect(whatsappNumber("11 15 5555 1234")).toBe("5491155551234");
    expect(whatsappNumber("2266 15 55 1234")).toBe("5492266551234");
    expect(whatsappNumber("12 34 5678 9012")).toBeNull(); // 12 dígitos sin 15
    expect(whatsappNumber("555-1234")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });

  it("link neutro, sin nombres de productos", () => {
    expect(whatsappToCustomer("2235551234", "TS-7K3QX9")).toBe(
      "https://wa.me/5492235551234?text=Hola!%20Te%20escribimos%20por%20tu%20pedido%20TS-7K3QX9.",
    );
    expect(whatsappToCustomer("", "TS-7K3QX9")).toBeNull();
  });

  it("tiempo para pagar", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    const at = (min: number) => new Date(now.getTime() + min * 60_000);
    expect(timeLeft(null, now)).toEqual({ text: "sin vencimiento", urgent: false });
    expect(timeLeft(at(-1), now)).toEqual({ text: "vencido", urgent: true });
    expect(timeLeft(at(45), now)).toEqual({ text: "45 min", urgent: true });
    expect(timeLeft(at(5 * 60 + 20), now)).toEqual({ text: "5 h 20 min", urgent: false });
  });

  it("fecha corta en hora de Argentina", () => {
    expect(shortDate(new Date("2026-12-02T17:05:00Z"))).toBe("02/12 14:05");
  });
});

describe("ganancia del pedido", () => {
  const fees = { mpFeePct: 5, smDropshipFee: 2_300 };
  it("MP con stock propio y dropship", () => {
    expect(
      orderProfit(
        {
          paymentMethod: "MP",
          total: 20_000,
          shippingCost: 1_000,
          items: [
            { quantity: 2, unitCost: 3_000, source: "LOCAL" },
            { quantity: 1, unitCost: 5_000, source: "DROPSHIP" },
          ],
        },
        fees,
      ),
    ).toBe(20_000 - 1_000 - 11_000 - 1_000 - 2_300);
  });
  it("transferencia sin comisión; sin costo conocido → null", () => {
    const base = { paymentMethod: "TRANSFER" as const, total: 9_000, shippingCost: 0 };
    expect(
      orderProfit({ ...base, items: [{ quantity: 1, unitCost: 4_000, source: "LOCAL" }] }, fees),
    ).toBe(5_000);
    expect(
      orderProfit({ ...base, items: [{ quantity: 1, unitCost: null, source: "LOCAL" }] }, fees),
    ).toBeNull();
  });
});
