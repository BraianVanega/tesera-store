import { config } from "../config";
import { availability, inStock } from "../domain/availability";
import { transferPrice } from "../domain/pricing";
import type { CatalogProduct } from "../catalog/queries";
import { formatMoney } from "./format";
import { type ShopZone, zoneLabel } from "./session";

/**
 * Modelos de vista de la tienda: traducen lo que decide el dominio (availability, pricing) a
 * textos y estilos del diseño. La UI solo renderiza esto; nunca decide disponibilidad.
 */

/** Clases del diseño (tienda.css): b-env (envío), b-no (no disponible), zona (falta el CP). */
export type BadgeKind = "envio" | "no" | "zona";

export type ProductBadge = { kind: BadgeKind; text: string; available: boolean };

export const NO_ZONE_TEXT = "Elegí tu zona para ver el envío";
/** Versión corta para el badge sobre la foto. */
export const NO_ZONE_BADGE = "Elegí tu zona";
export const UNAVAILABLE_TEXT = "Sin stock por ahora";

export function productBadge(p: CatalogProduct, zone: ShopZone | null): ProductBadge {
  // Todo sale por dropship a todo el país: sin stock en SM no se vende, haya zona o no.
  const a = availability(p.availabilityInput, zone?.zone ?? "INTERIOR");
  if (!a.available) return { kind: "no", text: UNAVAILABLE_TEXT, available: false };
  if (!zone) return { kind: "zona", text: NO_ZONE_BADGE, available: true };
  return { kind: "envio", text: a.delivery, available: true };
}

export type PriceView = { list: string; transfer: string };

export function priceView(listPrice: number): PriceView {
  return { list: formatMoney(listPrice), transfer: formatMoney(transferPrice(listPrice)) };
}

// ── Filtros del catálogo ─────────────────────────────

export const PRICE_RANGES = [
  { key: "hasta-20000", label: "Hasta $\u00a020.000", min: 0, max: 20_000 },
  { key: "20000-40000", label: "$\u00a020.000 a $\u00a040.000", min: 20_000, max: 40_000 },
  { key: "mas-de-40000", label: "Más de $\u00a040.000", min: 40_000, max: Infinity },
] as const;

export type PriceRangeKey = (typeof PRICE_RANGES)[number]["key"];

export function priceRange(key: string | undefined) {
  return PRICE_RANGES.find((r) => r.key === key);
}

export type CatalogFilters = { price?: PriceRangeKey };

export function filterCatalog(
  products: CatalogProduct[],
  filters: CatalogFilters,
): CatalogProduct[] {
  const range = priceRange(filters.price);
  if (!range) return products;
  return products.filter((p) => p.price >= range.min && p.price < range.max);
}

// ── Orden ────────────────────────────────────────

/** Con stock primero; dentro de cada grupo se respeta el orden que venía (estable). */
export function stockFirst(products: CatalogProduct[]): CatalogProduct[] {
  return [
    ...products.filter((p) => inStock(p.availabilityInput)),
    ...products.filter((p) => !inStock(p.availabilityInput)),
  ];
}

/**
 * "Lo más elegido" de la home: solo productos con stock; primero los destacados en el panel y,
 * si no alcanzan, se completa con el resto (en el orden que venía: los últimos publicados).
 */
export function homePicks(products: CatalogProduct[], count: number): CatalogProduct[] {
  const available = products.filter((p) => inStock(p.availabilityInput));
  return [...available.filter((p) => p.featured), ...available.filter((p) => !p.featured)].slice(
    0,
    count,
  );
}

// ── Textos de envío por zona ─────────────────────────

export type ShippingCopy = { eyebrow: string; title: string; text: string };

const money = formatMoney;

/** Banda de envíos de la home y caja de envío de la ficha. Montos siempre desde config. */
export function shippingCopy(zone: ShopZone | null): ShippingCopy {
  const f = config.freeShipping;
  if (!zone) {
    return {
      eyebrow: "envíos",
      title: "envío gratis según tu zona",
      text: "Ingresá tu CP y te mostramos desde qué monto no pagás envío.",
    };
  }
  if (zone.zone === "AMBA") {
    return {
      eyebrow: "caba y gba",
      title: `gratis desde ${money(zoneLabel(zone) === "CABA" ? f.CABA : f.GBA)}`,
      text: `En CABA, gratis desde ${money(f.CABA)}; en GBA, desde ${money(f.GBA)}. ${config.delivery.AMBA}.`,
    };
  }
  return {
    eyebrow: "todo el país",
    title: "envíos a todo el país",
    text: "En caja neutra. El plazo y el costo son los del transporte: los ves antes de pagar.",
  };
}

/** Caja de envío de la ficha según lo que decidió availability(). */
export function deliveryNote(
  badge: ProductBadge,
  zone: ShopZone | null,
): { title: string; text: string } {
  const f = config.freeShipping;
  if (!zone) return { title: NO_ZONE_TEXT, text: "Con tu CP te mostramos plazo y costo de envío." };
  if (!badge.available)
    return {
      title: UNAVAILABLE_TEXT,
      text: "Ahora no podemos despacharlo. Mirá el resto del catálogo.",
    };
  if (zone.zone === "AMBA") {
    return {
      title: badge.text,
      text: `Gratis desde ${money(f.CABA)} en CABA y desde ${money(f.GBA)} en GBA. Si no, lo ves al elegir el envío.`,
    };
  }
  return { title: badge.text, text: "Pagás el costo cotizado según tu CP. Lo ves antes de pagar." };
}
