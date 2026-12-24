import { percentOf } from "../domain/pricing";

/**
 * Ventas y liquidación del mes (docs/03, docs/08). Puro. Los meses son de Argentina (UTC−3 fijo).
 */

export type Month = { year: number; month: number };

const AR_OFFSET_MS = 3 * 60 * 60_000;
const NAMES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** "2026-12" → mes; cualquier otra cosa → el mes actual en Argentina. */
export function parseMonth(value: unknown, now: Date): Month {
  const m = typeof value === "string" ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    return { year: Number(m[1]), month: Number(m[2]) };
  }
  const ar = new Date(now.getTime() - AR_OFFSET_MS);
  return { year: ar.getUTCFullYear(), month: ar.getUTCMonth() + 1 };
}

export function monthKey(m: Month): string {
  return `${m.year}-${String(m.month).padStart(2, "0")}`;
}

export function shiftMonth(m: Month, delta: number): Month {
  const i = m.year * 12 + (m.month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

/** [desde, hasta) en UTC para el mes de Argentina. */
export function monthRange(m: Month): { from: Date; to: Date } {
  const start = (x: Month) => new Date(Date.UTC(x.year, x.month - 1, 1) + AR_OFFSET_MS);
  return { from: start(m), to: start(shiftMonth(m, 1)) };
}

export function monthLabel(m: Month): string {
  return `${NAMES[m.month - 1]} ${m.year}`;
}

export type Settlement = {
  fixedCosts: number;
  net: number;
  operator: number;
  owner: number;
  /** Cuánta ganancia falta para cubrir los costos fijos (0 si ya se cubrieron). */
  missingForBreakEven: number;
};

/** Ganancia de ventas − costos fijos = neta; el operador cobra su % solo si la neta es positiva. */
export function settlement(
  salesProfit: number,
  fixedCosts: readonly { amount: number }[],
  operatorPct: number,
): Settlement {
  const fixed = fixedCosts.reduce((a, c) => a + c.amount, 0);
  const net = salesProfit - fixed;
  const operator = net > 0 ? percentOf(net, operatorPct) : 0;
  return {
    fixedCosts: fixed,
    net,
    operator,
    owner: net - operator,
    missingForBreakEven: Math.max(0, -net),
  };
}

export type ExpenseForMonth = {
  amount: number;
  date: Date;
  recurring: boolean;
  endedAt: Date | null;
};

/**
 * Gastos que cuentan en un mes: los sueltos con fecha en el mes y los fijos que empezaron antes
 * de que termine y no se dieron de baja antes de que empiece.
 */
export function expensesForMonth<T extends ExpenseForMonth>(expenses: T[], m: Month): T[] {
  const { from, to } = monthRange(m);
  return expenses.filter((e) =>
    e.recurring
      ? e.date < to && (e.endedAt === null || e.endedAt >= from)
      : e.date >= from && e.date < to,
  );
}

export type ManualSaleLineForMonth = {
  quantity: number;
  unitPrice: number;
  unitCost: number | null;
};
export type ManualSaleForMonth = { shipping: number; lines: readonly ManualSaleLineForMonth[] };

/**
 * Una venta manual: lo cobrado (productos + envío) y la ganancia de los productos con costo
 * conocido. El envío cobrado no es ganancia de producto (Brai, 23/12).
 */
export function manualSaleTotals(sale: ManualSaleForMonth) {
  const products = sale.lines.reduce((a, l) => a + l.unitPrice * l.quantity, 0);
  const known = sale.lines.filter((l) => l.unitCost !== null);
  const profit = known.reduce((a, l) => a + (l.unitPrice - l.unitCost!) * l.quantity, 0);
  return {
    products,
    total: products + sale.shipping,
    profit,
    /** Productos sin costo cargado: su ganancia no suma. */
    unknown: sale.lines.length - known.length,
  };
}

/**
 * Ventas manuales de stock propio (Brai, 08/12): cobrado y ganancia aparte de la liquidación
 * (no entran en el % del operador). Un producto sin costo conocido no suma ganancia.
 */
export function manualSalesSummary(sales: readonly ManualSaleForMonth[]) {
  const t = sales.map(manualSaleTotals);
  const sum = (k: "products" | "total" | "profit" | "unknown") => t.reduce((a, x) => a + x[k], 0);
  return {
    /** Lo cobrado, envíos incluidos. */
    revenue: sum("total"),
    shipping: sales.reduce((a, s) => a + s.shipping, 0),
    profit: sum("profit"),
    unknown: sum("unknown"),
  };
}
