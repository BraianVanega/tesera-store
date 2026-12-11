import { config } from "../config";
import type { FreeThresholds } from "../domain/free-shipping";
import { availability, inStock } from "../domain/availability";
import { CATEGORIES, CATEGORY_COVERS, HOME_COMBOS_ORDER } from "../catalog/categories";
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
 * "Lo más elegido" de la home: solo productos con stock. Con `onlyFeatured` (la pestaña principal)
 * muestra solo los destacados en el panel (Brai, 11/12); si ninguno tiene stock, o en las pestañas
 * de categoría, completa con el resto (en el orden que venía: los últimos publicados).
 */
export function homePicks(
  products: CatalogProduct[],
  count: number,
  onlyFeatured = false,
): CatalogProduct[] {
  const available = products.filter((p) => inStock(p.availabilityInput));
  const featured = available.filter((p) => p.featured);
  if (onlyFeatured && featured.length) return featured.slice(0, count);
  return [...featured, ...available.filter((p) => !p.featured)].slice(0, count);
}

/** Foto de portada por categoría para la home (`CATEGORY_COVERS` manda; los combos no). */
export function categoryCovers(
  products: CatalogProduct[],
  overrides: Partial<Record<string, string>> = CATEGORY_COVERS,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of CATEGORIES) {
    const pool = products.filter((p) => p.category === c.slug && p.images.length && !p.combo);
    const stocked = pool.filter((p) => inStock(p.availabilityInput));
    const pick =
      pool.find((p) => p.slug === overrides[c.slug]) ??
      stocked.find((p) => p.featured) ??
      stocked[0] ??
      pool[0];
    if (pick) out[c.slug] = pick.images[0].url;
  }
  return out;
}

/** Combos con stock para la home, en el orden de `HOME_COMBOS_ORDER` y después el resto. */
export function homeCombos(
  products: CatalogProduct[],
  count: number,
  order: readonly string[] = HOME_COMBOS_ORDER,
): CatalogProduct[] {
  const rank = (p: CatalogProduct) => {
    const i = order.findIndex((prefix) => p.slug.startsWith(prefix));
    return i === -1 ? order.length : i;
  };
  return products
    .filter((p) => p.combo && inStock(p.availabilityInput))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map(({ p }) => p)
    .slice(0, count);
}

// ── Textos de envío por zona ─────────────────────────

export type ShippingCopy = { eyebrow: string; title: string; text: string };

const money = formatMoney;

/** "Gratis desde $ X en CABA y desde $ Y en GBA. " (vacío si ninguna de las dos tiene). */
export function ambaFreeText(f: FreeThresholds): string {
  const parts = [
    f.CABA != null ? `desde ${money(f.CABA)} en CABA` : null,
    f.GBA != null ? `desde ${money(f.GBA)} en GBA` : null,
  ].filter(Boolean);
  return parts.length ? `Gratis ${parts.join(" y ")}. ` : "";
}

/** Banda de envíos de la home. Montos: los calculados (`getFreeShipping()`). */
export function shippingCopy(
  zone: ShopZone | null,
  f: FreeThresholds = config.freeShipping,
): ShippingCopy {
  if (!zone) {
    return {
      eyebrow: "envíos",
      title: "envío gratis según tu zona",
      text: "Ingresá tu CP y te mostramos desde qué monto no pagás envío.",
    };
  }
  if (zone.zone === "AMBA") {
    const own = zoneLabel(zone) === "CABA" ? f.CABA : f.GBA;
    return {
      eyebrow: "caba y gba",
      title: own != null ? `gratis desde ${money(own)}` : config.delivery.AMBA.toLowerCase(),
      text: `${ambaFreeText(f)}${config.delivery.AMBA}.`,
    };
  }
  if (f.INTERIOR != null) {
    return {
      eyebrow: "todo el país",
      title: `gratis desde ${money(f.INTERIOR)}`,
      text: "En caja neutra, a todo el país. El plazo es el del transporte: lo ves antes de pagar.",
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
  f: FreeThresholds = config.freeShipping,
): { title: string; text: string } {
  if (!zone) return { title: NO_ZONE_TEXT, text: "Con tu CP te mostramos plazo y costo de envío." };
  if (!badge.available)
    return {
      title: UNAVAILABLE_TEXT,
      text: "Ahora no podemos despacharlo. Mirá el resto del catálogo.",
    };
  if (zone.zone === "AMBA") {
    return { title: badge.text, text: `${ambaFreeText(f)}Si no, lo ves al elegir el envío.` };
  }
  if (f.INTERIOR != null) {
    return {
      title: badge.text,
      text: `Gratis desde ${money(f.INTERIOR)}. Si no, pagás el costo cotizado según tu CP y lo ves antes de pagar.`,
    };
  }
  return { title: badge.text, text: "Pagás el costo cotizado según tu CP. Lo ves antes de pagar." };
}
