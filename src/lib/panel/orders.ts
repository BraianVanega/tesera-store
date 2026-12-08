import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { cancelOrder } from "../orders/cancel";
import { orderActions, type FulfillOrder } from "../orders/fulfill";
import { markPaid, type Dispatcher } from "../orders/mark-paid";
import { STATUS_GROUPS, type OrderFilters } from "./order-forms";

/** Consultas y acciones de pedidos del panel. Reciben el cliente de Prisma (testeable). */

export const ORDERS_PAGE_SIZE = 30;

const fulfillSelect = {
  status: true,
  paymentMethod: true,
  needsAttention: true,
  supplierOrderId: true,
} as const;

/** La bandeja de "Hoy": transferencias a verificar y pedidos con problemas. */
export async function loadToday(db: PrismaClient) {
  const [transfers, attention] = await Promise.all([
    db.order.findMany({
      where: { paymentMethod: "TRANSFER", status: "PENDING_PAYMENT" },
      orderBy: { paymentDueAt: "asc" },
      select: {
        id: true,
        code: true,
        total: true,
        paymentDueAt: true,
        paymentProofUrl: true,
        createdAt: true,
      },
    }),
    db.order.findMany({
      where: { needsAttention: true },
      orderBy: { updatedAt: "asc" },
      select: { id: true, code: true, status: true, attentionNote: true },
    }),
  ]);
  return { transfers, attention };
}

function where(f: OrderFilters): Prisma.OrderWhereInput {
  return {
    ...(f.q ? { code: { contains: f.q } } : {}),
    ...(f.estado ? { status: { in: [...STATUS_GROUPS[f.estado]] } } : {}),
    ...(f.pago ? { paymentMethod: f.pago } : {}),
    ...(f.zona ? { zone: f.zona } : {}),
  };
}

/** Lista sin datos personales: código, fecha, total, medio, zona y estado. */
export async function listOrders(db: PrismaClient, f: OrderFilters) {
  const w = where(f);
  const [total, rows] = await Promise.all([
    db.order.count({ where: w }),
    db.order.findMany({
      where: w,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * ORDERS_PAGE_SIZE,
      take: ORDERS_PAGE_SIZE,
      select: {
        code: true,
        createdAt: true,
        total: true,
        paymentMethod: true,
        zone: true,
        status: true,
        needsAttention: true,
      },
    }),
  ]);
  return { total, pages: Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE)), rows };
}

export async function getOrderDetail(db: PrismaClient, code: string) {
  const o = await db.order.findUnique({
    where: { code },
    include: {
      items: { include: { product: { select: { name: true, slug: true } } } },
    },
  });
  if (!o) return null;
  const verifier = o.verifiedBy
    ? await db.user.findUnique({ where: { id: o.verifiedBy }, select: { email: true } })
    : null;
  return {
    order: o,
    actions: orderActions(o as FulfillOrder),
    verifiedByEmail: verifier?.email,
  };
}

async function orderForAction(db: PrismaClient, code: string) {
  return db.order.findUnique({
    where: { code },
    select: { id: true, total: true, ...fulfillSelect },
  });
}

export type PanelActionResult = { ok: true; message: string } | { ok: false; message: string };

/** Marca pagada una transferencia (mismo `markPaid` que el webhook de MP y el script). */
export async function markTransferPaid(
  db: PrismaClient,
  code: string,
  userId: string,
  dispatch?: Dispatcher,
): Promise<PanelActionResult> {
  const o = await orderForAction(db, code);
  if (!o || !orderActions(o as FulfillOrder).includes("markPaid")) {
    return { ok: false, message: "Este pedido ya no espera una transferencia." };
  }
  const r = await markPaid(db, o.id, {
    event: {
      provider: "TRANSFER",
      externalId: `panel-${randomUUID()}`,
      status: "verified",
      amount: o.total,
    },
    by: userId,
    dispatch,
  });
  if (r.status !== "paid") return { ok: false, message: "El pedido ya estaba pagado o vencido." };
  await db.auditLog.create({
    data: {
      userId,
      action: "order.paid",
      entity: "Order",
      entityId: o.id,
      meta: { via: "TRANSFER" },
    },
  });
  if (r.dispatchError) {
    return {
      ok: true,
      message: `Pagado. SM no respondió al despachar: se reintenta solo (${r.dispatchError.slice(0, 80)}).`,
    };
  }
  return { ok: true, message: r.dispatched ? "Pagado y despachado a SM." : "Pagado." };
}

/** Cancela desde el panel (marca atención si ya se despachó a SM). */
export async function cancelFromPanel(
  db: PrismaClient,
  code: string,
  userId: string,
): Promise<PanelActionResult> {
  const o = await orderForAction(db, code);
  if (!o || !orderActions(o as FulfillOrder).includes("cancel")) {
    return { ok: false, message: "Este pedido no se puede cancelar." };
  }
  const r = await cancelOrder(db, o.id, "cancelado desde el panel");
  if (r.status !== "cancelled") return { ok: false, message: "El pedido cambió: recargá." };
  await db.auditLog.create({
    data: {
      userId,
      action: "order.cancel",
      entity: "Order",
      entityId: o.id,
      meta: { from: r.from },
    },
  });
  return { ok: true, message: "Pedido cancelado." };
}

export async function orderIdByCode(db: PrismaClient, code: string) {
  return (await db.order.findUnique({ where: { code }, select: { id: true } }))?.id ?? null;
}
