"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readManualSaleForm } from "@/lib/panel/manual-sale-forms";
import { recordManualSale } from "@/lib/panel/stock";
import { firstError } from "@/lib/panel/stock-forms";
import { requirePanelAction } from "@/lib/panel/session";
import { pluralize } from "@/lib/shop/format";

/**
 * Nueva venta del stock propio desde Ventas (solo OWNER): uno o más productos, cliente (consumidor
 * final, de la lista o nuevo), envío cobrado y fecha. `recordManualSale` descuenta el stock y toma
 * el costo de la última entrada de cada producto. Vuelve a Ventas, al mes de la venta.
 */
export async function newManualSaleAction(form: FormData): Promise<void> {
  const user = await requirePanelAction("OWNER");
  const parsed = readManualSaleForm(form);
  const back = new URL("/panel/ventas", "http://panel.local");
  let message: string;
  if (!parsed.success) message = firstError(parsed.error);
  else {
    const r = await recordManualSale(db(), parsed.data, user.id);
    if (r.ok) {
      updateTag("catalog");
      const units = parsed.data.lines.reduce((a, l) => a + l.quantity, 0);
      message = `Venta registrada: ${pluralize(units, "unidad", "unidades")}.`;
    } else message = r.error;
  }
  const day = form.get("soldAt");
  if (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    back.searchParams.set("mes", day.slice(0, 7));
  }
  back.searchParams.set("msg", message);
  redirect(`${back.pathname}${back.search}`);
}
