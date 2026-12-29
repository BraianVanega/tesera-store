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
 * Lecturas de la tienda. El catálogo va en la caché remota (`use cache: remote`, compartida por
 * todas las instancias): una instancia que arranca en frío no vuelve a consultar la base, que es
 * lo que hacía lenta la primera visita (13/12). Dura días (29/12: con "hours" cada página se
 * rearmaba cada hora y se gastaba la CPU de Vercel) porque se invalida por el tag "catalog" cada
 * vez que cambia algo que se ve (sync de SM, panel) y al menos una vez por día (sync completo). El carrito lee siempre fresco. Las cookies se leen
 * dentro de <Suspense>.
 */

export async function getCatalog(category?: string) {
  "use cache: remote";
  cacheLife("days");
  cacheTag("catalog");
  return listPublished(db(), category ? { category } : {});
}

export async function getCatalogProduct(slug: string) {
  "use cache: remote";
  cacheLife("days");
  cacheTag("catalog");
  return getPublishedBySlug(db(), slug);
}

/**
 * Montos de envío gratis vigentes (los recalcula el sync diario y el panel; invalidan "catalog").
 * Si la base no responde (por ejemplo, en el build de CI) se muestran los de respaldo de config:
 * es solo para mostrar; el pedido se arma con `loadFreeThresholds` directo de la base.
 */
export async function getFreeShipping(): Promise<FreeThresholds> {
  "use cache: remote";
  cacheLife("days");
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
