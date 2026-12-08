import type { Prisma, PrismaClient } from "@prisma/client";
import { orderTransitions, type OrderStatus } from "./transitions";

/**
 * Acciones del panel sobre un pedido (docs/08). Todo sale por dropship de SM (Brai, 08/12): el
 * poll de SM lo pasa a SHIPPED y la llegada la confirma el panel ("Llegó lo de SM").
 */

export type FulfillOrder = {
  status: OrderStatus;
  paymentMethod: "MP" | "TRANSFER";
  needsAttention: boolean;
  supplierOrderId: number | null;
};

export type OrderAction = "markPaid" | "cancel" | "deliverSupplier" | "retryDispatch" | "resolve";

/** Acciones que el panel ofrece para este pedido (el servidor las vuelve a chequear). */
export function orderActions(o: FulfillOrder): OrderAction[] {
  const out: OrderAction[] = [];
  if (o.status === "PENDING_PAYMENT" && o.paymentMethod === "TRANSFER") out.push("markPaid");
  if (o.status === "SHIPPED") out.push("deliverSupplier");
  if ((o.status === "PAID" || o.status === "FULFILLING") && o.supplierOrderId == null) {
    out.push("retryDispatch");
  }
  if (o.needsAttention) out.push("resolve");
  if (orderTransitions.can(o.status, "CANCELLED")) out.push("cancel");
  return out;
}

export type FulfillResult = { ok: true } | { ok: false; error: string };

type Tx = Prisma.TransactionClient;

async function audit(tx: Tx, by: string, action: string, orderId: string) {
  await tx.auditLog.create({ data: { userId: by, action, entity: "Order", entityId: orderId } });
}

/** Llegó lo que mandó SM (SHIPPED → DELIVERED). */
export async function deliverSupplier(
  db: PrismaClient,
  orderId: string,
  by: string,
): Promise<FulfillResult> {
  return db.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({
      where: { id: orderId, status: "SHIPPED" },
      data: { status: orderTransitions.assert("SHIPPED", "DELIVERED") },
    });
    if (moved.count === 0) return { ok: false, error: "Primero tiene que estar enviado por SM." };
    await audit(tx, by, "order.delivered", orderId);
    return { ok: true } as const;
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
    return { ok: true } as const;
  });
}
