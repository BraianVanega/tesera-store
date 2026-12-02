"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { recordStockMove } from "@/lib/panel/stock";
import { firstError, readStockMove } from "@/lib/panel/stock-forms";
import { requirePanelAction } from "@/lib/panel/session";

/**
 * Entrada o conteo de stock local. Permiso (OPERATOR alcanza) → Zod → dominio (movimiento +
 * AuditLog) → `updateTag("catalog")`, porque cambia la disponibilidad de la tienda.
 * El costo solo lo carga OWNER: a Eric se le ignora (no ve costos, docs/08).
 */
export async function stockAction(form: FormData): Promise<void> {
  const user = await requirePanelAction("OPERATOR");
  const parsed = readStockMove(form);
  const back = new URL("/panel/stock", "http://panel.local");
  for (const k of ["q", "ver"]) {
    const v = form.get(k);
    if (typeof v === "string" && v) back.searchParams.set(k, v.slice(0, 80));
  }
  let message: string;
  if (!parsed.success) message = firstError(parsed.error);
  else {
    const move =
      parsed.data.kind === "in" && user.role !== "OWNER"
        ? { ...parsed.data, unitCost: undefined }
        : parsed.data;
    const r = await recordStockMove(db(), move, user.id);
    if (r.ok) {
      updateTag("catalog");
      message = `Listo: quedan ${r.quantity}.`;
    } else message = r.error;
  }
  back.searchParams.set("msg", message);
  redirect(`${back.pathname}${back.search}`);
}
