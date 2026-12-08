import type { PrismaClient } from "@prisma/client";
import { config } from "../config";
import { monthExpenses } from "./costs";
import { costItems } from "./orders";
import { orderProfit } from "./order-forms";
import { manualSalesSummary, monthRange, settlement, type Month } from "./sales-math";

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
      items: { select: { productId: true, source: true, unitCost: true, quantity: true } },
    },
  });
  const costed = await costItems(
    db,
    orders.flatMap((o) => o.items.map((i) => ({ ...i, orderId: o.id }))),
  );
  const fees = { mpFeePct: config.listPrice.mpFeePct, smDropshipFee: config.smDropshipFeePerOrder };
  const rows = orders.map((o) => ({
    code: o.code,
    total: o.total,
    paidAt: o.paidAt!,
    zone: o.zone,
    paymentMethod: o.paymentMethod,
    profit: orderProfit({ ...o, items: costed.filter((i) => i.orderId === o.id) }, fees),
  }));
  const [expenses, manual] = await Promise.all([
    monthExpenses(db, m),
    db.manualSale.findMany({
      where: { soldAt: { gte: from, lt: to } },
      orderBy: { soldAt: "desc" },
      select: {
        id: true,
        quantity: true,
        unitPrice: true,
        unitCost: true,
        note: true,
        soldAt: true,
        product: { select: { name: true } },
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
    manual: { rows: manual, ...manualSummary },
    /** Lo que le queda a Brai: su parte de la tienda + la ganancia de las ventas manuales. */
    ownerTotal: st.owner + manualSummary.profit,
  };
}
