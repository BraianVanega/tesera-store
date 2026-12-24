"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { recordStockMove } from "@/lib/panel/stock";
import { firstError, readStockMove } from "@/lib/panel/stock-forms";
import { requirePanelAction } from "@/lib/panel/session";

/**
 * Nueva venta del stock propio desde Ventas (solo OWNER). Misma regla que Stock → Venta
 * (`recordStockMove`: descuenta el stock y toma el costo de la última entrada), con fecha.
 * Vuelve a Ventas, al mes de la venta.
 */
export async function newManualSaleAction(form: FormData): Promise<void> {
  const user = await requirePanelAction("OWNER");
  form.set("kind", "sale");
  const parsed = readStockMove(form);
  const back = new URL("/panel/ventas", "http://panel.local");
  let message: string;
  if (!parsed.success) message = firstError(parsed.error);
  else {
    const r = await recordStockMove(db(), parsed.data, user.id);
    if (r.ok) {
      updateTag("catalog");
      message = `Venta registrada: quedan ${r.quantity}.`;
    } else message = r.error;
  }
  const day = form.get("soldAt");
  if (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    back.searchParams.set("mes", day.slice(0, 7));
  }
  back.searchParams.set("msg", message);
  redirect(`${back.pathname}${back.search}`);
}
