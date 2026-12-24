import type { PrismaClient } from "@prisma/client";
import { config } from "../config";
import { monthExpenses } from "./costs";
import { orderProfit } from "./order-forms";
import {
  manualSaleTotals,
  manualSalesSummary,
  monthRange,
  settlement,
  type Month,
} from "./sales-math";

/**
 * Ventas del mes (solo OWNER, docs/08): pedidos pagados en el mes (por `paidAt`), sin los
 * cancelados después (reembolsos). La ganancia de cada pedido es la misma del detalle.
 */
export async function monthSales(db: PrismaClient, m: Month) {
  const { from, to } = monthRange(m);
  const orders = await db.order.findMany({
    where: { paidAt: { gte: from, lt: to }, status: { not: "CANCELLED" } },
    orderBy: { paidAt: "desc" },
    select: {
      id: true,
      code: true,
      total: true,
      paidAt: true,
      zone: true,
      paymentMethod: true,
      shippingCost: true,
      items: { select: { unitCost: true, quantity: true } },
    },
  });
  const fees = { mpFeePct: config.listPrice.mpFeePct, smDropshipFee: config.smDropshipFeePerOrder };
  const rows = orders.map((o) => ({
    code: o.code,
    total: o.total,
    paidAt: o.paidAt!,
    zone: o.zone,
    paymentMethod: o.paymentMethod,
    profit: orderProfit(o, fees),
  }));
  const [expenses, manual] = await Promise.all([
    monthExpenses(db, m),
    db.manualSale.findMany({
      where: { soldAt: { gte: from, lt: to } },
      orderBy: { soldAt: "desc" },
      select: {
        id: true,
        shipping: true,
        note: true,
        soldAt: true,
        client: { select: { name: true } },
        lines: {
          select: {
            quantity: true,
            unitPrice: true,
            unitCost: true,
            product: { select: { name: true } },
          },
        },
      },
    }),
  ]);
  const revenue = rows.reduce((a, r) => a + r.total, 0);
  const profit = rows.reduce((a, r) => a + (r.profit ?? 0), 0);
  const st = settlement(profit, expenses, config.operatorProfitSharePct);
  const manualSummary = manualSalesSummary(manual);
  return {
    rows,
    revenue,
    profit,
    /** Pedidos sin costo conocido: su ganancia no suma (cargá el costo en Stock → Entrada). */
    unknown: rows.filter((r) => r.profit === null).length,
    sharePct: config.operatorProfitSharePct,
    /** Gastos del mes (panel → Costos): se descuentan antes del % del operador (Brai, 03/12). */
    expenses,
    settlement: st,
    /** Ventas manuales de stock propio: aparte, no entran en el % del operador (Brai, 08/12). */
    manual: { rows: manual.map((m) => ({ ...m, ...manualSaleTotals(m) })), ...manualSummary },
    /** Lo que le queda a Brai: su parte de la tienda + la ganancia de las ventas manuales. */
    ownerTotal: st.owner + manualSummary.profit,
  };
}

export type ManualClientRow = {
  id: string;
  name: string;
  phone: string | null;
  purchases: number;
  /** Lo cobrado en todas sus compras, envíos incluidos. */
  total: number;
  lastAt: Date | null;
};

/**
 * Clientes de las ventas manuales (solo OWNER): cuántas compras, cuánto y cuándo fue la última.
 * Los que compraron hace poco primero.
 */
export async function manualClients(db: PrismaClient): Promise<ManualClientRow[]> {
  const clients = await db.manualClient.findMany({
    select: {
      id: true,
      name: true,
      phone: true,
      sales: {
        orderBy: { soldAt: "desc" },
        select: {
          soldAt: true,
          shipping: true,
          lines: { select: { quantity: true, unitPrice: true, unitCost: true } },
        },
      },
    },
  });
  return clients
    .map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      purchases: c.sales.length,
      total: c.sales.reduce((a, s) => a + manualSaleTotals(s).total, 0),
      lastAt: c.sales[0]?.soldAt ?? null,
    }))
    .sort(
      (a, b) =>
        (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0) || a.name.localeCompare(b.name),
    );
}
