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
  localDeliveredAt: true,
  items: { select: { source: true } },
  encargos: { select: { status: true } },
} as const;

/** La bandeja de "Hoy": transferencias a verificar, entregas en MdP y pedidos con problemas. */
export async function loadToday(db: PrismaClient) {
  const [transfers, toDeliver, attention, encargos] = await Promise.all([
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
      where: {
        status: { in: ["PAID", "FULFILLING", "SHIPPED"] },
        localDeliveredAt: null,
        items: { some: { source: "LOCAL" } },
      },
      orderBy: { paidAt: "asc" },
      select: {
        id: true,
        code: true,
        customerName: true,
        customerPhone: true,
        street: true,
        streetNumber: true,
        floor: true,
        locality: true,
        deliveryNotes: true,
        shippingCode: true,
        deliverTogether: true,
        paidAt: true,
        items: {
          where: { source: "LOCAL" },
          select: { quantity: true, product: { select: { name: true } } },
        },
      },
    }),
    db.order.findMany({
      where: { needsAttention: true },
      orderBy: { updatedAt: "asc" },
      select: { id: true, code: true, status: true, attentionNote: true },
    }),
    db.encargo.count({ where: { status: "PENDIENTE" } }),
  ]);
  return { transfers, toDeliver, attention, encargosPending: encargos };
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

type CostableItem = { productId: string; source: string; unitCost: number | null };

/**
 * Lo de stock propio no guarda costo en el pedido: se usa el de la última entrada cargada.
 * Una sola consulta para todos los ítems (sirve para un pedido o para el mes entero).
 */
export async function costItems<T extends CostableItem>(
  db: PrismaClient,
  items: T[],
): Promise<T[]> {
  const localIds = [
    ...new Set(
      items.filter((i) => i.source === "LOCAL" && i.unitCost == null).map((i) => i.productId),
    ),
  ];
  const lastIn = localIds.length
    ? await db.stockMovement.findMany({
        where: { productId: { in: localIds }, type: "IN", unitCost: { not: null } },
        orderBy: { createdAt: "desc" },
        distinct: ["productId"],
        select: { productId: true, unitCost: true },
      })
    : [];
  const costOf = new Map(lastIn.map((m) => [m.productId, m.unitCost]));
  return items.map((i) => ({ ...i, unitCost: i.unitCost ?? costOf.get(i.productId) ?? null }));
}

export async function getOrderDetail(db: PrismaClient, code: string) {
  const o = await db.order.findUnique({
    where: { code },
    include: {
      items: { include: { product: { select: { name: true, slug: true } } } },
      encargos: { select: { status: true, quantity: true, productId: true } },
    },
  });
  if (!o) return null;
  const costed = await costItems(db, o.items);
  const verifier = o.verifiedBy
    ? await db.user.findUnique({ where: { id: o.verifiedBy }, select: { email: true } })
    : null;
  return {
    order: o,
    costedItems: costed,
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

/** Cancela desde el panel (libera stock o lo devuelve; marca atención si algo ya salió). */
export async function cancelFromPanel(
  db: PrismaClient,
  code: string,
  userId: string,
): Promise<PanelActionResult> {
  const o = await orderForAction(db, code);
  if (!o || !orderActions(o as FulfillOrder).includes("cancel")) {
    return { ok: false, message: "Este pedido no se puede cancelar." };
  }
  const r = await cancelOrder(db, o.id, "cancelado desde el panel", { by: userId });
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
