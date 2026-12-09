import { config, type Zone } from "../config";

/**
 * Origen de una línea de pedido. La tienda solo vende DROPSHIP (Brai, 08/12): el stock propio se
 * vende a mano, fuera de la tienda (ventas manuales del panel).
 */
export type Source = "DROPSHIP";

export type OfferLike = {
  supplier: "SM" | "BUTTMAN";
  mode: "DROPSHIP" | "STOCK";
  stock: number;
};

export type ProductLike = { offers: OfferLike[] };

export type Availability =
  { available: false } | { available: true; source: "DROPSHIP"; delivery: string };

/**
 * Única fuente de verdad de disponibilidad. La UI solo renderiza el resultado.
 * Todo el país (Mar del Plata incluido) se vende por dropship de SM: disponible si hay una oferta
 * DROPSHIP con stock. El plazo de AMBA es fijo; en el Interior es el de la cotización.
 */
export function availability(p: ProductLike, zone: Zone): Availability {
  if (!inStock(p)) return { available: false };
  return {
    available: true,
    source: "DROPSHIP",
    delivery: zone === "AMBA" ? config.delivery.AMBA : config.delivery.INTERIOR,
  };
}

/** ¿Se puede vender en alguna zona? Hay una oferta DROPSHIP con stock (no depende de la zona). */
export function inStock(p: ProductLike): boolean {
  return p.offers.some((o) => o.mode === "DROPSHIP" && o.stock > 0);
}
