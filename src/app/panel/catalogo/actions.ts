"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  applyMargins,
  bulkApply,
  createCombo,
  previewMargins,
  savePrices,
  saveProduct,
  setComboComponents,
} from "@/lib/panel/catalog";
import {
  fieldErrors,
  readBulkForm,
  readComboForm,
  readComponentsForm,
  readMarginsForm,
  readProductForm,
  readPricesForm,
} from "@/lib/panel/catalog-forms";
import { requirePanelAction } from "@/lib/panel/session";
import { runFreeShippingRecalc } from "@/lib/sm/jobs";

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

export type PricesState = { saved?: string[]; errors?: Record<string, string> };

/** Tabla de precios: guarda los que se escribieron; un error por fila para los que no. */
export async function pricesAction(_prev: PricesState, form: FormData): Promise<PricesState> {
  const user = await requirePanelAction("OWNER");
  const parsed = readPricesForm(form);
  const r = await savePrices(db(), parsed.items, user.id);
  if (r.saved.length) {
    updateTag("catalog");
    revalidatePath("/panel/catalogo/precios");
  }
  return { saved: r.saved, errors: { ...parsed.errors, ...r.errors } };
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
  // Con los precios nuevos cambia el margen típico: se recalcula el envío gratis.
  await runFreeShippingRecalc().catch(() => {}); // el error queda en IntegrationLog
  updateTag("catalog");
  return { applied };
}

/** Panel → Márgenes → "Recalcular ahora" (envío gratis). */
export async function recalcFreeShippingAction(): Promise<void> {
  await requirePanelAction("OWNER");
  await runFreeShippingRecalc().catch(() => {});
  updateTag("catalog");
  revalidatePath("/panel/catalogo/margenes");
}

export type ComboState = {
  ok?: boolean;
  errors?: Record<string, string>;
  /** Lo escrito, para no perderlo: React vacía el formulario después de cada envío. */
  values?: Record<string, string>;
};

const typed = (form: FormData, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, String(form.get(k) ?? "").slice(0, 2000)]));

/** Alta de un combo: queda sin publicar y se sigue editando en su ficha. */
export async function createComboAction(_prev: ComboState, form: FormData): Promise<ComboState> {
  const user = await requirePanelAction("OWNER");
  const values = typed(form, ["name", "category", "components"]);
  const parsed = readComboForm(form);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const r = await createCombo(db(), parsed.data, user.id);
  if (!r.ok) return { errors: { components: r.error }, values };
  redirect(`/panel/catalogo/${r.id}`);
}

export async function componentsAction(_prev: ComboState, form: FormData): Promise<ComboState> {
  const user = await requirePanelAction("OWNER");
  const values = typed(form, ["components"]);
  const parsed = readComponentsForm(form);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const r = await setComboComponents(db(), parsed.data, user.id);
  if (!r.ok) return { errors: { components: r.error }, values };
  updateTag("catalog");
  revalidatePath(`/panel/catalogo/${r.id}`);
  return { ok: true, values };
}
