import { config } from "../config";
import { marginPctFor, smListPrice } from "../domain/pricing";
import { isCategory, type CategorySlug } from "./categories";

/**
 * Curado del catálogo (lógica pura; el script `pnpm catalog:curate` solo orquesta).
 *
 * Precio de lista (Brai, 18/12) = el precio público sugerido de SM o, si da más, costo de SM ×
 * (1 + margen) × 1,05; siempre redondeado a un número terminado en 90 (`smListPrice`). Margen: el propio del producto
 * (`Product.marginPct`), si no el de su categoría, si no el general. Los márgenes por categoría
 * viven en la tabla `PricingRule` (editables desde el panel); sin fila, `config.listPrice`.
 */

export type PricingRules = {
  defaultMarginPct: number;
  marginPctByCategory: Record<string, number>;
};

/** Clave de `PricingRule` para el margen general. */
export const DEFAULT_RULE = "_default";

/** Filas de `PricingRule` → reglas. Lo que falta sale de `config.listPrice`. */
export function rulesFromRows(rows: { category: string; marginPct: number }[]): PricingRules {
  const rules: PricingRules = {
    defaultMarginPct: config.listPrice.defaultMarginPct,
    marginPctByCategory: { ...config.listPrice.marginPctByCategory },
  };
  for (const r of rows) {
    if (r.category === DEFAULT_RULE) rules.defaultMarginPct = r.marginPct;
    else rules.marginPctByCategory[r.category] = r.marginPct;
  }
  return rules;
}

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

/** Los consumibles (geles, aceites) van en lubricantes; se sugieren como complemento en la ficha. */
export function isConsumableCategory(category: string): boolean {
  return category === "lubricantes" || category === "cuidado-y-bienestar";
}

/** Costo de referencia: el menor entre las ofertas de SM (dropship y stock usan la misma lista). */
export function referenceCost(offers: { cost: number }[]): number | null {
  return offers.length ? Math.min(...offers.map((o) => o.cost)) : null;
}

/** Sugerido de SM: el mayor entre las ofertas (dropship y stock traen el mismo). */
export function referenceSuggested(offers: { suggested?: number | null }[]): number | null {
  const s = offers.flatMap((o) => (o.suggested ? [o.suggested] : []));
  return s.length ? Math.max(...s) : null;
}

/**
 * Precio de lista: el fijo si lo tiene; si no, el sugerido de SM o el de su margen (el mayor),
 * redondeado a un número terminado en 90.
 */
export function priceFor(
  p: {
    offers: { cost: number; suggested?: number | null }[];
    category: string;
    marginPct: number | null;
    fixedPrice?: number | null;
  },
  rules: PricingRules = config.listPrice,
): number | null {
  if (p.fixedPrice != null) return p.fixedPrice;
  const cost = referenceCost(p.offers);
  return cost == null
    ? null
    : smListPrice(
        cost,
        marginPctFor(p.category, p.marginPct, rules),
        referenceSuggested(p.offers),
      );
}

/** SM cambió el costo desde que se calculó el precio (los productos viejos sin `pricedCost`, no). */
export function costChanged(p: { pricedCost: number | null; offers: { cost: number }[] }): boolean {
  const cost = referenceCost(p.offers);
  return p.pricedCost != null && cost != null && cost !== p.pricedCost;
}

/**
 * Cuánto queda por venta (pesos), antes del envío y de los costos fijos:
 * - `card`: precio de lista − costo − comisión de MP;
 * - `transfer`: precio de lista − costo (mismo precio; la transferencia no paga comisión);
 * - `dropship`: `card` − cargo de SM por pedido, si el producto sale solo por dropship.
 */
export function profitBreakdown(price: number, offers: { cost: number }[]) {
  const cost = referenceCost(offers);
  if (cost == null) return null;
  const card = Math.round(price * (1 - config.listPrice.mpFeePct / 100)) - cost;
  return {
    card,
    transfer: price - cost,
    dropship: card - config.smDropshipFeePerOrder,
  };
}

/**
 * Categoría sugerida por palabras del nombre de SM (SM no manda categoría). Es una ayuda para
 * curar: siempre la confirma una persona. `null` si no hay pista clara.
 */
// El orden importa: gana la primera que coincide (un "anillo vibrador" va a Para él, no a
// Vibradores; un "kit bondage", a Fetiche y no a Parejas).
const SUGGESTIONS: [RegExp, CategorySlug][] = [
  [/SUCCION|SUXX|AIR ?PULSE|SUCCI[OÓ]N/, "succionadores"],
  [
    /LIMPIADOR|TOY CLEANER|PRESERVATIV|PROFIL[AÁ]CTIC|\bVELAS?\b|CANDLE|ACEITE (PARA )?MASAJE|MASAJE CORPORAL|\bPILAS?\b|BATER[IÍ]A|JAB[OÓ]N|KEGEL|BOLAS CHINAS/,
    "cuidado-y-bienestar",
  ],
  [/\bGEL\b|LUBRIC|ACEITE|SACHET|SEDANAL|MISS V|ESENCIA|COMESTIBLE/, "lubricantes"],
  [/\bPLUG\b|\bANAL\b|DUCHA|ENEMA|PROSTAT/, "anal"],
  [
    /ESPOSA|ANTIFAZ|BONDAGE|L[AÁ]TIGO|PALMETA|FUSTA|MORDAZA|COLLAR|SOGA|INMOVILIZ|PEZONERA|ARN[EÉ]S|M[AÁ]SCARA|BDSM/,
    "fetiche-bdsm",
  ],
  [
    /CONJUNTO|\bBODY\b|BABY ?DOLL|CAMISOL|PORTALIGA|MEDIAS|CORSET|TANGA|COLALESS|LENCER|CULOTTE|BOXER|DISFRAZ/,
    "lenceria",
  ],
  [/MASTURBA|ANILLO|COCK ?RING|\bPENE\b|\bVAGINA\b|EXTENSOR|\bBOMBA\b|DESARROLLADOR/, "para-el"],
  [/CINTUR[OÓ]N|STRAP|PAREJA/, "parejas"],
  [/VIBRAD|VIBRO|\bBALA\b|BULLET|RABBIT|CONEJ|WAND|MASAJEADOR|G-SPOT|PUNTO G/, "vibradores"],
  [/REALIST|CONSOLADOR|DILDO|MACIZO|VIDRIO|CRISTAL/, "dildos"],
  [/\bKIT\b|\bSET\b|JUEGO|DADOS|NAIPES|CARTAS|RULETA/, "parejas"],
];

export function suggestCategory(name: string): CategorySlug | null {
  const n = name.toUpperCase();
  return SUGGESTIONS.find(([re]) => re.test(n))?.[1] ?? null;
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
