"use server";

import { updateTag } from "next/cache";
import { db } from "@/lib/db";
import { pdfFileError, readRestockForm } from "@/lib/panel/costs-forms";
import { parseNp } from "@/lib/panel/np-parse";
import { pdfItems } from "@/lib/panel/np-pdf";
import { confirmRestock, previewRestock, type RestockPreview } from "@/lib/panel/restock";
import { requirePanelAction } from "@/lib/panel/session";
import { firstError } from "@/lib/panel/stock-forms";

export type RestockState = {
  preview?: RestockPreview;
  warnings?: string[];
  error?: string;
  done?: string;
};

/**
 * Cargar compra desde la Nota de Pedido de SM (solo OWNER, docs/12). "Ver" lee el PDF y muestra
 * qué entra; "Cargar" lo vuelve a leer (no se confía en lo que manda el navegador) y lo carga.
 * El PDF trae datos personales: se lee en memoria y no se guarda ni se loguea.
 */
export async function restockAction(_prev: RestockState, form: FormData): Promise<RestockState> {
  const user = await requirePanelAction("OWNER");
  const parsed = readRestockForm(form);
  if (!parsed.success) return { error: firstError(parsed.error) };

  const file = form.get("pdf");
  const bytes =
    file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
  const fileError = pdfFileError(bytes);
  if (fileError) return { error: fileError };

  let np;
  try {
    np = parseNp(await pdfItems(bytes!));
  } catch {
    return { error: "No pude leer el PDF. ¿Es la Nota de Pedido que manda SM?" };
  }
  if (!np.ok) return { error: np.error };

  const { intent, shipping, force } = parsed.data;
  if (intent === "preview") {
    return { preview: await previewRestock(db(), np.doc, shipping), warnings: np.warnings };
  }
  if (np.warnings.length && !force) {
    return {
      preview: await previewRestock(db(), np.doc, shipping),
      warnings: np.warnings,
      error: "La Nota de Pedido no cierra: revisala y marcá «Cargar igual» si está bien.",
    };
  }
  const r = await confirmRestock(db(), np.doc, shipping, user.id);
  if (!r.ok) return { error: r.error };
  updateTag("catalog");
  return {
    done:
      `Listo: entraron ${r.units} unidades de la NP ${np.doc.supplierRef}` +
      (r.created ? ` (${r.created} productos nuevos, sin publicar).` : "."),
  };
}
