import type { PrismaClient } from "@prisma/client";
import { restockUnitCosts } from "../domain/pricing";
import type { CostAction } from "./costs-forms";
import { expensesForMonth, monthRange, type Month } from "./sales-math";

/**
 * Costos del panel (solo OWNER): gastos del mes (sueltos o fijos mensuales) y flete de las
 * compras de stock, que se reparte en el costo por unidad (Brai, 03/12). Todo con AuditLog.
 */

export async function monthExpenses(db: PrismaClient, m: Month) {
  const { to } = monthRange(m);
  const all = await db.expense.findMany({ where: { date: { lt: to } }, orderBy: { date: "asc" } });
  return expensesForMonth(all, m);
}

export async function loadCosts(db: PrismaClient, m: Month) {
  const [expenses, restocks] = await Promise.all([
    monthExpenses(db, m),
    db.restockOrder.findMany({
      orderBy: [{ receivedAt: "desc" }, { issuedAt: "desc" }],
      take: 20,
      select: {
        id: true,
        supplier: true,
        supplierRef: true,
        status: true,
        total: true,
        shippingCost: true,
        receivedAt: true,
        issuedAt: true,
        _count: { select: { lines: true } },
        lines: {
          orderBy: { lineTotal: "desc" },
          select: {
            id: true,
            code: true,
            description: true,
            qtyOrdered: true,
            qtyReceived: true,
            netUnitCost: true,
            productId: true,
          },
        },
      },
    }),
  ]);
  // RestockLine guarda solo el id del producto: los nombres se buscan aparte.
  const ids = [...new Set(restocks.flatMap((r) => r.lines.map((l) => l.productId)))].filter(
    (x): x is string => x != null,
  );
  const names = new Map(
    (
      await db.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    ).map((p) => [p.id, p.name]),
  );
  return {
    restocks: restocks.map((r) => ({
      ...r,
      lines: r.lines.map((l) => ({ ...l, name: (l.productId && names.get(l.productId)) || null })),
    })),
    recurring: expenses.filter((e) => e.recurring),
    oneOff: expenses.filter((e) => !e.recurring),
    total: expenses.reduce((a, e) => a + e.amount, 0),
  };
}

export type CostResult = { ok: true; message: string } | { ok: false; message: string };

export async function applyCostAction(
  db: PrismaClient,
  a: CostAction,
  userId: string,
  now: Date = new Date(),
): Promise<CostResult> {
  const audit = (action: string, entity: string, entityId: string, meta: object) =>
    db.auditLog.create({ data: { userId, action, entity, entityId, meta } });

  if (a.intent === "add") {
    const e = await db.expense.create({
      data: {
        category: a.category,
        amount: a.amount,
        note: a.note || null,
        date: a.date,
        recurring: a.recurring,
        createdBy: userId,
      },
    });
    await audit("expense.add", "Expense", e.id, { category: a.category, amount: a.amount });
    return { ok: true, message: a.recurring ? "Gasto fijo agregado." : "Gasto agregado." };
  }
  if (a.intent === "end") {
    const r = await db.expense.updateMany({
      where: { id: a.id, recurring: true, endedAt: null },
      data: { endedAt: now },
    });
    if (!r.count) return { ok: false, message: "Ese gasto fijo ya no está activo." };
    await audit("expense.end", "Expense", a.id, {});
    return { ok: true, message: "Listo: deja de contar desde el mes que viene." };
  }
  if (a.intent === "delete") {
    const e = await db.expense.findUnique({ where: { id: a.id } });
    if (!e) return { ok: false, message: "Ese gasto ya no existe." };
    await db.expense.delete({ where: { id: a.id } });
    await audit("expense.delete", "Expense", a.id, { category: e.category, amount: e.amount });
    return { ok: true, message: "Gasto borrado." };
  }
  return setRestockShipping(db, a.restockId, a.amount, userId);
}

/**
 * Flete de una compra: se reparte por valor entre sus líneas y pisa el costo por unidad de las
 * entradas de stock de esa compra. Recalcula siempre desde el costo neto (cambiarlo no acumula).
 */
export async function setRestockShipping(
  db: PrismaClient,
  restockId: string,
  amount: number,
  userId: string,
): Promise<CostResult> {
  const restock = await db.restockOrder.findUnique({
    where: { id: restockId },
    select: {
      shippingCost: true,
      lines: {
        select: { productId: true, qtyOrdered: true, qtyReceived: true, netUnitCost: true },
      },
    },
  });
  if (!restock) return { ok: false, message: "Esa compra no existe." };
  const lines = restock.lines
    .filter((l) => l.productId)
    .map((l) => ({
      productId: l.productId!,
      quantity: l.qtyReceived ?? l.qtyOrdered,
      netUnitCost: Number(l.netUnitCost),
    }))
    .filter((l) => l.quantity > 0);
  if (!lines.length) return { ok: false, message: "La compra no tiene productos vinculados." };
  const costs = restockUnitCosts(lines, amount);

  await db.$transaction([
    db.restockOrder.update({ where: { id: restockId }, data: { shippingCost: amount } }),
    ...lines.map((l, i) =>
      db.stockMovement.updateMany({
        where: { restockId, productId: l.productId, type: "IN" },
        data: { unitCost: costs[i] },
      }),
    ),
    db.auditLog.create({
      data: {
        userId,
        action: "restock.shipping",
        entity: "RestockOrder",
        entityId: restockId,
        meta: { from: restock.shippingCost, to: amount },
      },
    }),
  ]);
  return { ok: true, message: "Flete repartido en el costo de los productos de la compra." };
}
