import { config, type Zone } from "../config";

/**
 * Origen de una línea de pedido. La tienda solo vende DROPSHIP (Brai, 08/12). LOCAL y ENCARGO
 * quedan para pedidos anteriores (el stock propio se vende a mano, fuera de la tienda).
 */
export type Source = "LOCAL" | "ENCARGO" | "DROPSHIP";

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
  const drop = p.offers.find((o) => o.mode === "DROPSHIP" && o.stock > 0);
  if (!drop) return { available: false };
  return {
    available: true,
    source: "DROPSHIP",
    delivery: zone === "AMBA" ? config.delivery.AMBA : config.delivery.INTERIOR,
  };
}
