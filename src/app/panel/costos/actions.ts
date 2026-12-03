"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { applyCostAction } from "@/lib/panel/costs";
import { readCostAction } from "@/lib/panel/costs-forms";
import { firstError } from "@/lib/panel/stock-forms";
import { requirePanelAction } from "@/lib/panel/session";

/** Gastos y fletes (solo OWNER): permiso → Zod → dominio (con AuditLog) → vuelve con mensaje. */
export async function costAction(form: FormData): Promise<void> {
  const user = await requirePanelAction("OWNER");
  const parsed = readCostAction(form);
  const back = new URL("/panel/costos", "http://panel.local");
  const mes = form.get("mes");
  if (typeof mes === "string" && /^\d{4}-\d{2}$/.test(mes)) back.searchParams.set("mes", mes);
  const message = parsed.success
    ? (await applyCostAction(db(), parsed.data, user.id)).message
    : firstError(parsed.error);
  back.searchParams.set("msg", message);
  redirect(`${back.pathname}${back.search}`);
}
