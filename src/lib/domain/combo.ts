/**
 * Combos (Brai, 09/12): un producto de la tienda que a SM se pide como varios. El combo no tiene
 * ofertas propias: su stock, su costo y sus líneas para SM salen de los componentes.
 *
 * Puro: recibe las ofertas de SM de cada componente (ya con el stock efectivo, es decir, en 0 si
 * la oferta está vieja) y devuelve una oferta "sintética" que el resto del sistema usa igual que
 * la de un producto común (availability, carrito, precio, panel).
 */

export type ComponentOffer = {
  mode: "DROPSHIP" | "STOCK";
  stock: number;
  cost: number;
  supplierSku: string;
  stockState?: string | null;
};

export type ComboComponent = { quantity: number; offers: ComponentOffer[] };

export type ComboOffer = {
  supplier: "SM";
  mode: "DROPSHIP";
  stock: number;
  cost: number;
  supplierSku: string;
  stockState: string;
};

/** SKU que muestra el panel para un combo (no existe en SM: nunca se manda). */
export const COMBO_SKU = "COMBO";

function dropship(c: ComboComponent): ComponentOffer | undefined {
  return c.offers.find((o) => o.mode === "DROPSHIP");
}

/**
 * Oferta del combo: stock = combos completos que alcanzan con el stock de cada componente;
 * costo = suma de costos × cantidad. `null` si no tiene componentes o a alguno le falta la
 * oferta DROPSHIP de SM (no se puede vender ni cotizar).
 */
export function comboOffer(components: ComboComponent[]): ComboOffer | null {
  if (components.length === 0) return null;
  let stock = Infinity;
  let cost = 0;
  let low = false;
  for (const c of components) {
    const o = dropship(c);
    if (!o) return null;
    stock = Math.min(stock, Math.floor(Math.max(0, o.stock) / c.quantity));
    cost += o.cost * c.quantity;
    low ||= o.stockState === "bajo_stock";
  }
  return {
    supplier: "SM",
    mode: "DROPSHIP",
    stock,
    cost,
    supplierSku: COMBO_SKU,
    stockState: stock === 0 ? "agotado" : low ? "bajo_stock" : "disponible",
  };
}

export type SmLine = { sku: string; quantity: number };

/**
 * Qué se le pide a SM por UNA unidad de un producto: su propio SKU, o las partes del combo.
 * `null` si falta algún SKU de SM.
 */
export function smRecipe(p: {
  offers: { mode: string; supplierSku: string }[];
  components: { quantity: number; offers: { mode: string; supplierSku: string }[] }[];
}): SmLine[] | null {
  if (p.components.length) {
    const lines: SmLine[] = [];
    for (const c of p.components) {
      const o = c.offers.find((x) => x.mode === "DROPSHIP");
      if (!o) return null;
      lines.push({ sku: o.supplierSku, quantity: c.quantity });
    }
    return lines;
  }
  const own = p.offers.find((o) => o.mode === "DROPSHIP");
  return own ? [{ sku: own.supplierSku, quantity: 1 }] : null;
}

/**
 * Líneas para SM de un pedido o una cotización: cada línea se desarma en su receta y los SKUs
 * repetidos se suman (un combo y el mismo producto suelto van en una sola línea). `missing` lista
 * los productos sin receta: no se puede cotizar ni despachar.
 */
export function expandSmLines(
  lines: { productId: string; quantity: number }[],
  recipes: Map<string, SmLine[] | null>,
): { lines: SmLine[]; missing: string[] } {
  const qty = new Map<string, number>();
  const missing: string[] = [];
  for (const l of lines) {
    const r = recipes.get(l.productId);
    if (!r) {
      missing.push(l.productId);
      continue;
    }
    for (const part of r) qty.set(part.sku, (qty.get(part.sku) ?? 0) + part.quantity * l.quantity);
  }
  return { lines: [...qty].map(([sku, quantity]) => ({ sku, quantity })), missing };
}

/** Un componente por línea: `SKU cantidad` (la cantidad es opcional, por defecto 1; acepta `x2`). */
export function parseComponents(text: string): {
  items: { sku: string; quantity: number }[];
  errors: string[];
} {
  const items: { sku: string; quantity: number }[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = /^(\S+)(?:\s+x?(\d+))?$/i.exec(line);
    const n = i + 1;
    if (!m) {
      errors.push(`línea ${n}: escribí "SKU cantidad"`);
      return;
    }
    const sku = m[1]!;
    const quantity = m[2] ? Number(m[2]) : 1;
    if (quantity < 1 || quantity > 20) {
      errors.push(`línea ${n}: cantidad entre 1 y 20`);
      return;
    }
    if (seen.has(sku.toUpperCase())) {
      errors.push(`línea ${n}: SKU repetido ${sku}`);
      return;
    }
    seen.add(sku.toUpperCase());
    items.push({ sku, quantity });
  });
  if (!items.length && !errors.length) errors.push("Agregá al menos un producto.");
  return { items, errors };
}
