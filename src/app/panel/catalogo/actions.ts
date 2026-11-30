"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { applyMargins, bulkApply, previewMargins, saveProduct } from "@/lib/panel/catalog";
import {
  fieldErrors,
  readBulkForm,
  readMarginsForm,
  readProductForm,
} from "@/lib/panel/catalog-forms";
import { requirePanelAction } from "@/lib/panel/session";

/**
 * Acciones del catálogo (solo OWNER). Orden fijo: permiso → Zod → cambio + AuditLog →
 * `updateTag("catalog")` para que la tienda muestre el cambio en el próximo request.
 */

export type SaveState = { ok?: boolean; price?: number; errors?: Record<string, string> };

export async function saveProductAction(_prev: SaveState, form: FormData): Promise<SaveState> {
  const user = await requirePanelAction("OWNER");
  const parsed = readProductForm(form);
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const r = await saveProduct(db(), parsed.data, user.id);
  if (!r.ok) return { errors: { [r.field ?? "form"]: r.error } };
  updateTag("catalog");
  return { ok: true, price: r.price };
}

/** Vuelve a la lista con los mismos filtros (solo un query string propio, nunca otra URL). */
function back(form: FormData, msg: string) {
  const raw = String(form.get("back") ?? "");
  const query = /^\?[\w=&%.+-]*$/.test(raw) ? raw : "";
  const params = new URLSearchParams(query.slice(1));
  params.set("msg", msg);
  redirect(`/panel/catalogo?${params.toString()}`);
}

export async function bulkAction(form: FormData) {
  const user = await requirePanelAction("OWNER");
  const parsed = readBulkForm(form);
  if (!parsed.success) back(form, "Elegí al menos un producto y una acción.");
  else {
    const r = await bulkApply(db(), parsed.data, user.id);
    if (r.updated) updateTag("catalog");
    const skipped = r.skipped.length
      ? ` · ${r.skipped.length} sin cambios (${r.skipped.slice(0, 3).join("; ")})`
      : "";
    back(form, `Listo: ${r.updated} actualizados${skipped}`);
  }
}

export type MarginsState = {
  preview?: { total: number; published: number };
  applied?: { repriced: number; published: number };
  errors?: Record<string, string>;
};

export async function marginsAction(_prev: MarginsState, form: FormData): Promise<MarginsState> {
  const user = await requirePanelAction("OWNER");
  const parsed = readMarginsForm(form);
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  if (form.get("intent") !== "apply") return { preview: await previewMargins(db(), parsed.data) };
  const applied = await applyMargins(db(), parsed.data, user.id);
  updateTag("catalog");
  return { applied };
}
