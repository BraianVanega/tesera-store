"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { recordStockMove, voidManualSale } from "@/lib/panel/stock";
import { firstError, readStockMove } from "@/lib/panel/stock-forms";
import { requirePanelAction } from "@/lib/panel/session";

/**
 * Entrada, conteo o venta manual de stock propio. Permiso (OPERATOR alcanza; la venta es solo
 * OWNER) → Zod → dominio (movimiento + AuditLog). El costo solo lo carga OWNER: al operador se le
 * ignora (no ve costos, docs/08).
 */
export async function stockAction(form: FormData): Promise<void> {
  const user = await requirePanelAction("OPERATOR");
  const parsed = readStockMove(form);
  const back = new URL("/panel/stock", "http://panel.local");
  for (const k of ["q", "ver"]) {
    const v = form.get(k);
    if (typeof v === "string" && v) back.searchParams.set(k, v.slice(0, 80));
  }
  // Vuelve con el mismo producto abierto.
  const sel = form.get("productId");
  if (typeof sel === "string" && sel) back.searchParams.set("sel", sel.slice(0, 40));
  let message: string;
  if (!parsed.success) message = firstError(parsed.error);
  else if (parsed.data.kind === "sale" && user.role !== "OWNER") {
    message = "Las ventas manuales las carga el dueño.";
  } else {
    const move =
      parsed.data.kind === "in" && user.role !== "OWNER"
        ? { ...parsed.data, unitCost: undefined }
        : parsed.data;
    const r = await recordStockMove(db(), move, user.id);
    if (r.ok) {
      updateTag("catalog");
      message =
        parsed.data.kind === "sale"
          ? `Venta registrada: quedan ${r.quantity}.`
          : `Listo: quedan ${r.quantity}.`;
    } else message = r.error;
  }
  back.searchParams.set("msg", message);
  redirect(`${back.pathname}${back.search}`);
}

/** Anula una venta manual (solo OWNER): devuelve las unidades al stock. Vuelve a Ventas. */
export async function voidManualSaleAction(form: FormData): Promise<void> {
  const user = await requirePanelAction("OWNER");
  const id = form.get("saleId");
  const mes = form.get("mes");
  const back = new URL("/panel/ventas", "http://panel.local");
  if (typeof mes === "string" && /^\d{4}-\d{2}$/.test(mes)) back.searchParams.set("mes", mes);
  if (typeof id !== "string" || !id || id.length > 40) {
    back.searchParams.set("msg", "Revisá los datos.");
  } else {
    const r = await voidManualSale(db(), id, user.id);
    back.searchParams.set(
      "msg",
      r.ok ? "Venta anulada: las unidades volvieron al stock." : r.error,
    );
  }
  redirect(`${back.pathname}${back.search}`);
}
