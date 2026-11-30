import { config } from "../config";
import { listPriceFromCost, marginPctFor } from "../domain/pricing";
import { isCategory, type CategorySlug } from "./categories";

/**
 * Curado del catálogo (lógica pura; el script `pnpm catalog:curate` solo orquesta).
 *
 * Precio de lista = costo de SM × (1 + margen) × 1,05. Margen: el propio del producto
 * (`Product.marginPct`), si no el de su categoría, si no el general (config.listPrice).
 */

export type SelectionLine = { sku: string; category: CategorySlug; marginPct: number | null };

/**
 * Lee la selección que se copia de la preselección: una línea por producto,
 * `SKU<tab>categoría[<tab>margen]`. También acepta espacios, `;` o `,` (al pegar, los tabs suelen
 * llegar como espacios; los SKU de SM no tienen espacios).
 */
export function parseSelection(text: string): { lines: SelectionLine[]; errors: string[] } {
  const lines: SelectionLine[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim() || raw.trim().startsWith("#")) return;
    // Sin trim antes de partir: una línea que empieza con tab o espacio no tiene SKU.
    const [sku = "", category = "", margin = ""] = raw.split(/[\s;,]+/).map((c) => c.trim());
    const where = `línea ${i + 1}`;
    if (!sku) return errors.push(`${where}: falta el SKU`);
    if (!isCategory(category)) return errors.push(`${where}: categoría desconocida "${category}"`);
    const marginPct = parseMargin(margin);
    if (marginPct === undefined) return errors.push(`${where}: margen inválido "${margin}"`);
    if (seen.has(sku)) return errors.push(`${where}: SKU repetido ${sku}`);
    seen.add(sku);
    lines.push({ sku, category, marginPct });
  });
  return { lines, errors };
}

/** "" → null (el de la categoría) · "40" o "40%" → 40 · otra cosa → undefined (inválido). */
export function parseMargin(value: string): number | null | undefined {
  const v = value.replace("%", "").trim();
  if (!v || v === "default") return null;
  if (!/^\d{1,3}$/.test(v)) return undefined;
  return Number(v);
}

/** "auto" → null (se calcula con el margen) · "8990", "8.990" o "$ 8.990" → 8990 · otra cosa → undefined. */
export function parseFixedPrice(value: string): number | null | undefined {
  const v = value.trim().toLowerCase();
  if (v === "auto") return null;
  const digits = v.replace(/^\$\s*/, "").replace(/\./g, "");
  if (!/^\d{1,9}$/.test(digits) || Number(digits) === 0) return undefined;
  return Number(digits);
}

/** Los consumibles (geles, aceites) van en lubricantes: nunca por dropship (CLAUDE.md, regla 2). */
export function isConsumableCategory(category: string): boolean {
  return category === "lubricantes";
}

/** Costo de referencia: el menor entre las ofertas de SM (dropship y stock usan la misma lista). */
export function referenceCost(offers: { cost: number }[]): number | null {
  return offers.length ? Math.min(...offers.map((o) => o.cost)) : null;
}

/** Precio de lista: el fijo si lo tiene; si no, según su costo, categoría y margen propio. */
export function priceFor(p: {
  offers: { cost: number }[];
  category: string;
  marginPct: number | null;
  fixedPrice?: number | null;
}): number | null {
  if (p.fixedPrice != null) return p.fixedPrice;
  const cost = referenceCost(p.offers);
  return cost == null ? null : listPriceFromCost(cost, marginPctFor(p.category, p.marginPct));
}

/**
 * Precio fijo mínimo: cubrir el costo y la comisión de MP (5 % del precio). Por debajo, cada venta
 * con tarjeta pierde plata. No incluye el cargo de SM por pedido ni el envío.
 */
export function minFixedPrice(offers: { cost: number }[]): number | null {
  const cost = referenceCost(offers);
  return cost == null ? null : Math.ceil(cost / (1 - config.listPrice.mpFeePct / 100));
}

/** Margen real (%) sobre el costo que deja un precio de lista, ya descontada la comisión de MP. */
export function effectiveMarginPct(price: number, offers: { cost: number }[]): number | null {
  const cost = referenceCost(offers);
  if (!cost) return null;
  return Math.round(((price * (1 - config.listPrice.mpFeePct / 100)) / cost - 1) * 1000) / 10;
}
