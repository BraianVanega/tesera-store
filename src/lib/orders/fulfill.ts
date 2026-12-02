import type { Prisma, PrismaClient } from "@prisma/client";
import { orderTransitions, type EncargoStatus, type OrderStatus } from "./transitions";

/**
 * Entrega de pedidos desde el panel (docs/08). Un pedido puede tener tres partes:
 * - LOCAL: sale de nuestro stock en MdP (se entrega en el día);
 * - ENCARGO: se pide a SM en el pedido semanal y se entrega cuando llega;
 * - DROPSHIP: lo manda SM (el poll lo pasa a SHIPPED; la llegada la marca Eric).
 * El pedido pasa a DELIVERED recién cuando todas sus partes están entregadas.
 */

export type FulfillOrder = {
  status: OrderStatus;
  paymentMethod: "MP" | "TRANSFER";
  needsAttention: boolean;
  supplierOrderId: number | null;
  localDeliveredAt: Date | null;
  items: { source: "LOCAL" | "ENCARGO" | "DROPSHIP" }[];
  encargos: { status: EncargoStatus }[];
};

export type OrderAction =
  | "markPaid"
  | "cancel"
  | "deliverLocal"
  | "deliverEncargos"
  | "deliverSupplier"
  | "retryDispatch"
  | "resolve";

const PAID_STATES: OrderStatus[] = ["PAID", "FULFILLING", "SHIPPED"];
const OPEN_ENCARGO = (e: { status: EncargoStatus }) =>
  e.status !== "ENTREGADO" && e.status !== "CANCELADO";

const has = (o: FulfillOrder, s: "LOCAL" | "ENCARGO" | "DROPSHIP") =>
  o.items.some((i) => i.source === s);

/** Lo de stock propio y lo encargado ya está entregado (o no había). */
export function ownPartsDone(o: FulfillOrder) {
  const local = !has(o, "LOCAL") || o.localDeliveredAt != null;
  return local && !o.encargos.some(OPEN_ENCARGO);
}

/** Acciones que el panel ofrece para este pedido (el servidor las vuelve a chequear). */
export function orderActions(o: FulfillOrder): OrderAction[] {
  const out: OrderAction[] = [];
  const paid = PAID_STATES.includes(o.status);
  if (o.status === "PENDING_PAYMENT" && o.paymentMethod === "TRANSFER") out.push("markPaid");
  if (paid && has(o, "LOCAL") && !o.localDeliveredAt) out.push("deliverLocal");
  if (paid && o.encargos.some(OPEN_ENCARGO)) out.push("deliverEncargos");
  if (o.status === "SHIPPED" && has(o, "DROPSHIP") && ownPartsDone(o)) out.push("deliverSupplier");
  if (
    (o.status === "PAID" || o.status === "FULFILLING") &&
    has(o, "DROPSHIP") &&
    o.supplierOrderId == null
  ) {
    out.push("retryDispatch");
  }
  if (o.needsAttention) out.push("resolve");
  if (orderTransitions.can(o.status, "CANCELLED")) out.push("cancel");
  return out;
}

/** Camino de estados hasta DELIVERED (sin saltear transiciones: PAID → FULFILLING → …). */
export function pathToDelivered(from: OrderStatus): OrderStatus[] {
  const steps: OrderStatus[] = [];
  let s = from;
  while (s !== "DELIVERED") {
    const next = (["FULFILLING", "SHIPPED", "DELIVERED"] as const).find((n) =>
      orderTransitions.can(s, n),
    );
    if (!next) return [];
    steps.push(next);
    s = next;
  }
  return steps;
}

export type FulfillResult = { ok: true; delivered: boolean } | { ok: false; error: string };

type Tx = Prisma.TransactionClient;

async function load(tx: Tx, orderId: string) {
  return tx.order.findUnique({
    where: { id: orderId },
    include: { items: { select: { source: true } }, encargos: { select: { status: true } } },
  });
}

/** Si ya no queda nada por entregar, pasa el pedido a DELIVERED (condicional por estado). */
async function closeIfDone(tx: Tx, orderId: string): Promise<boolean> {
  const o = await load(tx, orderId);
  if (!o || !ownPartsDone(o as FulfillOrder)) return false;
  // Lo de SM: si hay, tiene que haber llegado (lo confirma deliverSupplier).
  if (o.items.some((i) => i.source === "DROPSHIP")) return false;
  const steps = pathToDelivered(o.status as OrderStatus);
  if (!steps.length) return false;
  const moved = await tx.order.updateMany({
    where: { id: orderId, status: o.status },
    data: { status: "DELIVERED" },
  });
  return moved.count === 1;
}

async function audit(tx: Tx, by: string, action: string, orderId: string, meta: object = {}) {
  await tx.auditLog.create({
    data: { userId: by, action, entity: "Order", entityId: orderId, meta },
  });
}

/** Entregó lo de stock propio. Si era todo lo que había, el pedido queda entregado. */
export async function deliverLocal(
  db: PrismaClient,
  orderId: string,
  by: string,
  now = new Date(),
): Promise<FulfillResult> {
  return db.$transaction(async (tx) => {
    const o = await load(tx, orderId);
    if (!o || !orderActions(o as FulfillOrder).includes("deliverLocal")) {
      return { ok: false, error: "Este pedido no tiene nada de tu stock para entregar." } as const;
    }
    const moved = await tx.order.updateMany({
      where: { id: orderId, localDeliveredAt: null },
      data: { localDeliveredAt: now },
    });
    if (moved.count === 0)
      return { ok: false, error: "Ya estaba marcado como entregado." } as const;
    const delivered = await closeIfDone(tx, orderId);
    await audit(tx, by, "order.delivered.local", orderId, { delivered });
    return { ok: true, delivered } as const;
  });
}

/** Entregó lo que se había pedido a SM para este pedido (encargos). */
export async function deliverEncargos(
  db: PrismaClient,
  orderId: string,
  by: string,
  now = new Date(),
): Promise<FulfillResult> {
  return db.$transaction(async (tx) => {
    const o = await load(tx, orderId);
    if (!o || !orderActions(o as FulfillOrder).includes("deliverEncargos")) {
      return { ok: false, error: "No hay productos encargados por entregar." } as const;
    }
    const n = await tx.encargo.updateMany({
      where: { orderId, status: { notIn: ["ENTREGADO", "CANCELADO"] } },
      data: { status: "ENTREGADO", deliveredAt: now },
    });
    const delivered = await closeIfDone(tx, orderId);
    await audit(tx, by, "order.delivered.encargos", orderId, { encargos: n.count, delivered });
    return { ok: true, delivered } as const;
  });
}

/** Llegó lo que mandó SM (SHIPPED → DELIVERED). Exige lo propio ya entregado. */
export async function deliverSupplier(
  db: PrismaClient,
  orderId: string,
  by: string,
): Promise<FulfillResult> {
  return db.$transaction(async (tx) => {
    const o = await load(tx, orderId);
    if (!o || !orderActions(o as FulfillOrder).includes("deliverSupplier")) {
      return {
        ok: false,
        error: "Primero tiene que estar enviado por SM y entregado lo de tu stock.",
      } as const;
    }
    const moved = await tx.order.updateMany({
      where: { id: orderId, status: "SHIPPED" },
      data: { status: orderTransitions.assert("SHIPPED", "DELIVERED") },
    });
    if (moved.count === 0) return { ok: false, error: "El pedido cambió: recargá." } as const;
    await audit(tx, by, "order.delivered", orderId);
    return { ok: true, delivered: true } as const;
  });
}

/** Saca la marca de "necesita atención" (lo resolvió alguien a mano). */
export async function resolveAttention(
  db: PrismaClient,
  orderId: string,
  by: string,
): Promise<FulfillResult> {
  return db.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({
      where: { id: orderId, needsAttention: true },
      data: { needsAttention: false },
    });
    if (moved.count === 0) return { ok: false, error: "Ya estaba resuelto." } as const;
    await audit(tx, by, "order.attention.resolved", orderId);
    return { ok: true, delivered: false } as const;
  });
}
