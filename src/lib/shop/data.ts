import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cookies } from "next/headers";
import { getPublishedBySlug, listPublished, listPublishedByIds } from "../catalog/queries";
import { config } from "../config";
import { db } from "../db";
import type { FreeThresholds } from "../domain/free-shipping";
import { loadFreeThresholds } from "./free-shipping-store";
import { COOKIES, parseCart, parseZone } from "./session";

/**
 * Lecturas de la tienda. El catálogo se cachea unos minutos (tag "catalog"; el sync de SM y el
 * panel lo invalidan); el carrito lee siempre fresco. Las cookies se leen dentro de <Suspense>.
 */

export async function getCatalog(category?: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  return listPublished(db(), category ? { category } : {});
}

export async function getCatalogProduct(slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  return getPublishedBySlug(db(), slug);
}

/**
 * Montos de envío gratis vigentes (los recalcula el sync diario y el panel; invalidan "catalog").
 * Si la base no responde (por ejemplo, en el build de CI) se muestran los de respaldo de config:
 * es solo para mostrar; el pedido se arma con `loadFreeThresholds` directo de la base.
 */
export async function getFreeShipping(): Promise<FreeThresholds> {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  try {
    return await loadFreeThresholds(db());
  } catch {
    return config.freeShipping;
  }
}

export async function getCartProducts(ids: string[]) {
  return listPublishedByIds(db(), ids);
}

export async function readZone() {
  return parseZone((await cookies()).get(COOKIES.zone)?.value);
}

export async function readCart() {
  return parseCart((await cookies()).get(COOKIES.cart)?.value);
}
