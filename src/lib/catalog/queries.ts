import type { Prisma, PrismaClient } from "@prisma/client";
import { comboArtSrc } from "./combo-art";
import { imageSrc } from "./image-src";
import type { ProductLike } from "../domain/availability";
import { comboOffer } from "../domain/combo";
import { effectiveSupplierStock } from "../domain/supplier";
import { isCategory, silhouetteFor } from "./categories";

/**
 * Lectura del catálogo publicado. La tienda (Fase 4) solo renderiza esto + availability().
 * Reciben el cliente de Prisma por parámetro: en la app es `db()`, en scripts uno propio.
 */

const catalogInclude = {
  images: { orderBy: { position: "asc" } },
  offers: true,
  // Combo: stock y fotos salen de los componentes (docs/03 "Combos").
  components: {
    orderBy: { productId: "asc" },
    include: {
      product: {
        include: { offers: true, images: { orderBy: { position: "asc" }, take: 1 } },
      },
    },
  },
} satisfies Prisma.ProductInclude;

type ProductRow = Prisma.ProductGetPayload<{ include: typeof catalogInclude }>;

export type CatalogProduct = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  price: number;
  category: string;
  brand: string | null;
  /** Elegido en el panel para "lo más elegido" de la home. */
  featured: boolean;
  /** Combo: producto armado con otros (docs/03 "Combos"). */
  combo: boolean;
  images: { url: string; position: number }[];
  /** Forma CSS a mostrar si no hay fotos (docs/02). */
  silhouette: string;
  /** Entrada para availability(); nunca decidir disponibilidad en la UI. */
  availabilityInput: ProductLike;
  /** SM avisa "bajo_stock" → la UI muestra "Últimas unidades" (docs/04). Nunca la cantidad. */
  lowStock: boolean;
};

/**
 * Pura: fila de la base → producto de catálogo.
 * Una oferta de SM sin sincronizar hace más de `config.sm.staleHours` cuenta como sin stock.
 */
export function toCatalogProduct(row: ProductRow, now: Date = new Date()): CatalogProduct {
  const fresh = <T extends { stock: number; syncedAt: Date }>(o: T) => ({
    ...o,
    stock: effectiveSupplierStock(o, now),
  });
  let offers: {
    supplier: string;
    mode: "DROPSHIP" | "STOCK";
    stock: number;
    stockState: string | null;
  }[] = row.offers.map(fresh);
  let images = row.images.map((i) => ({ url: imageSrc(i) }));
  if (row.components.length) {
    const combo = comboOffer(
      row.components.map((c) => ({
        quantity: c.quantity,
        offers: c.product.offers.filter((o) => o.supplier === "SM").map(fresh),
      })),
    );
    offers = combo ? [combo] : [];
    // Sin foto propia: la imagen armada del combo y después la foto de cada parte.
    if (!images.length) {
      const parts = row.components.flatMap((c) => c.product.images);
      if (parts.length) {
        images = [
          { url: comboArtSrc(row.id, parts.map((i) => i.id)) },
          ...parts.map((i) => ({ url: imageSrc(i) })),
        ];
      }
    }
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    price: row.price,
    category: row.category,
    brand: row.brand,
    featured: row.featured,
    combo: row.components.length > 0,
    images: images.map((i, n) => ({ url: i.url, position: n + 1 })),
    silhouette: silhouetteFor(row.category),
    availabilityInput: {
      offers: offers.map((o) => ({
        supplier: o.supplier as "SM" | "BUTTMAN",
        mode: o.mode,
        stock: o.stock,
      })),
    },
    lowStock: offers.some(
      (o) => o.mode === "DROPSHIP" && o.stock > 0 && o.stockState === "bajo_stock",
    ),
  };
}

export async function listPublished(
  db: PrismaClient,
  opts: { category?: string } = {},
): Promise<CatalogProduct[]> {
  if (opts.category !== undefined && !isCategory(opts.category)) return [];
  const rows = await db.product.findMany({
    where: { published: true, ...(opts.category ? { category: opts.category } : {}) },
    include: catalogInclude,
    relationLoadStrategy: "join",
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  return rows.map((r) => toCatalogProduct(r));
}

export async function getPublishedBySlug(
  db: PrismaClient,
  slug: string,
): Promise<CatalogProduct | null> {
  const row = await db.product.findFirst({
    where: { slug, published: true },
    include: catalogInclude,
    relationLoadStrategy: "join",
  });
  return row ? toCatalogProduct(row) : null;
}

/** Productos publicados por id, SIN cache: el carrito necesita el stock fresco. */
export async function listPublishedByIds(
  db: PrismaClient,
  ids: string[],
): Promise<CatalogProduct[]> {
  if (ids.length === 0) return [];
  const rows = await db.product.findMany({
    where: { id: { in: ids }, published: true },
    include: catalogInclude,
    relationLoadStrategy: "join",
  });
  return rows.map((r) => toCatalogProduct(r));
}
