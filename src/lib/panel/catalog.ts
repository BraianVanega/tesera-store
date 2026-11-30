import type { Prisma, PrismaClient } from "@prisma/client";
import { isCategory, silhouetteFor, UNCATEGORIZED } from "../catalog/categories";
import {
  costChanged,
  DEFAULT_RULE,
  effectiveMarginPct,
  isConsumableCategory,
  minFixedPrice,
  priceFor,
  profitBreakdown,
  referenceCost,
  rulesFromRows,
  suggestCategory,
  type PricingRules,
} from "../catalog/curate";
import { marginPctFor } from "../domain/pricing";
import { formatMoney } from "../shop/format";
import type { BulkInput, CatalogFilters, ProductForm } from "./catalog-forms";

/**
 * Catálogo del panel (Fase 5.5): lecturas y cambios. Recibe el cliente de Prisma por parámetro
 * (en la app `db()`, en tests uno de prueba). Cada cambio deja un `AuditLog` (sin PII) en la
 * misma transacción. El precio SIEMPRE sale de `priceFor` (la misma regla que la tienda y que
 * `pnpm catalog:curate`) y nunca queda por debajo de costo + comisión de MP.
 */

export const PAGE_SIZE = 30;

const smOffers = {
  where: { supplier: "SM" as const },
  select: { cost: true, stock: true, stockState: true, supplierSku: true },
  orderBy: { mode: "asc" as const },
};

export async function loadRules(db: PrismaClient): Promise<PricingRules> {
  return rulesFromRows(await db.pricingRule.findMany());
}

/** Ids con costo de SM distinto al usado para el precio (no se puede comparar columnas en Prisma). */
async function costChangedIds(db: PrismaClient): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT p."id" FROM "Product" p
    JOIN (SELECT "productId", MIN("cost") AS c FROM "SupplierOffer"
          WHERE "supplier" = 'SM' GROUP BY "productId") o ON o."productId" = p."id"
    WHERE p."pricedCost" IS NOT NULL AND p."pricedCost" <> o.c`;
  return rows.map((r) => r.id);
}

export async function listAdminProducts(db: PrismaClient, f: CatalogFilters) {
  const and: Prisma.ProductWhereInput[] = [];
  if (f.q) {
    and.push({
      OR: [
        { name: { contains: f.q, mode: "insensitive" } },
        { offers: { some: { supplierSku: { contains: f.q, mode: "insensitive" } } } },
      ],
    });
  }
  if (f.cat) and.push({ category: f.cat });
  if (f.pub) and.push({ published: f.pub === "si" });
  if (f.stock) {
    and.push({
      OR: [
        { offers: { some: { supplier: "SM", stock: { gt: 0 } } } },
        { localStock: { quantity: { gt: 0 } } },
      ],
    });
  }
  if (f.costo) and.push({ id: { in: await costChangedIds(db) } });
  const where: Prisma.ProductWhereInput = and.length ? { AND: and } : {};

  const [total, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: [{ published: "desc" }, { name: "asc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        offers: smOffers,
        images: { orderBy: { position: "asc" }, take: 1, select: { url: true } },
      },
    }),
  ]);

  return {
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    rows: rows.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.offers[0]?.supplierSku ?? null,
      category: p.category,
      price: p.price,
      published: p.published,
      fixed: p.fixedPrice != null,
      cost: referenceCost(p.offers),
      profit: profitBreakdown(p.price, p.offers)?.card ?? null,
      stockState: p.offers[0]?.stockState ?? null,
      costChanged: costChanged(p),
      image: p.images[0]?.url ?? null,
      silhouette: silhouetteFor(p.category),
      suggested: p.category === UNCATEGORIZED ? suggestCategory(p.name) : null,
    })),
  };
}

export type AdminRow = Awaited<ReturnType<typeof listAdminProducts>>["rows"][number];

export async function getAdminProduct(db: PrismaClient, id: string) {
  const [p, rules] = await Promise.all([
    db.product.findUnique({
      where: { id },
      include: {
        offers: smOffers,
        images: { orderBy: { position: "asc" }, select: { url: true } },
        localStock: true,
      },
    }),
    loadRules(db),
  ]);
  if (!p) return null;
  const cost = referenceCost(p.offers);
  return {
    product: p,
    rules,
    cost,
    minPrice: minFixedPrice(p.offers),
    costChanged: costChanged(p),
    suggested: suggestCategory(p.name),
    categoryMargin: marginPctFor(p.category, null, rules),
    realMarginPct: effectiveMarginPct(p.price, p.offers),
  };
}

export type SaveResult =
  { ok: true; price: number } | { ok: false; error: string; field?: keyof ProductForm };

type Snapshot = Record<string, unknown>;

/** Solo los campos que cambiaron, con antes y después (para el AuditLog). */
export function diff(before: Snapshot, after: Snapshot) {
  const changed: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) {
    if (before[k] !== after[k]) changed[k] = { from: before[k], to: after[k] };
  }
  return changed;
}

/** Guarda la ficha de un producto. */
export async function saveProduct(
  db: PrismaClient,
  input: ProductForm,
  userId: string,
): Promise<SaveResult> {
  const [p, rules] = await Promise.all([
    db.product.findUnique({ where: { id: input.id }, include: { offers: smOffers } }),
    loadRules(db),
  ]);
  if (!p) return { ok: false, error: "Ese producto ya no existe." };

  const computed = priceFor(
    {
      offers: p.offers,
      category: input.category,
      marginPct: input.marginPct,
      fixedPrice: input.fixedPrice,
    },
    rules,
  );
  const price = computed ?? p.price; // sin oferta de SM (ej. de ejemplo): queda el precio que tenía
  const min = minFixedPrice(p.offers);
  if (min != null && price < min) {
    return {
      ok: false,
      field: input.fixedPrice != null ? "fixedPrice" : "marginPct",
      error: `Con ese precio perdés plata: el mínimo es ${formatMoney(min)} (costo + comisión de MP).`,
    };
  }

  const after = {
    name: input.name,
    description: input.description,
    category: input.category,
    marginPct: input.marginPct,
    fixedPrice: input.fixedPrice,
    isConsumable: input.isConsumable,
    published: input.published,
    price,
    pricedCost: referenceCost(p.offers),
  };
  const changed = diff(p as unknown as Snapshot, after);
  if (!Object.keys(changed).length) return { ok: true, price };

  await db.$transaction([
    db.product.update({ where: { id: p.id }, data: after }),
    db.auditLog.create({
      data: {
        userId,
        action: "product.update",
        entity: "Product",
        entityId: p.id,
        meta: changed as Prisma.InputJsonValue,
      },
    }),
  ]);
  return { ok: true, price };
}

export type BulkResult = { updated: number; skipped: string[] };

/** Publicar, despublicar o cambiar la categoría de varios productos a la vez. */
export async function bulkApply(
  db: PrismaClient,
  input: BulkInput,
  userId: string,
): Promise<BulkResult> {
  const [products, rules] = await Promise.all([
    db.product.findMany({ where: { id: { in: input.ids } }, include: { offers: smOffers } }),
    loadRules(db),
  ]);
  const skipped: string[] = [];
  const ops: Prisma.PrismaPromise<unknown>[] = [];

  for (const p of products) {
    let data: Prisma.ProductUpdateInput;
    if (input.action === "publish" || input.action === "unpublish") {
      const published = input.action === "publish";
      if (published && !isCategory(p.category)) {
        skipped.push(`${p.name}: no tiene categoría`);
        continue;
      }
      if (p.published === published) continue;
      data = { published };
    } else {
      const category = input.action === "category" ? input.category : suggestCategory(p.name);
      if (!category) {
        skipped.push(`${p.name}: no hay categoría sugerida`);
        continue;
      }
      if (category === p.category) continue;
      const price = priceFor({ ...p, category }, rules) ?? p.price;
      data = {
        category,
        isConsumable: isConsumableCategory(category),
        price,
        pricedCost: referenceCost(p.offers),
      };
    }
    ops.push(db.product.update({ where: { id: p.id }, data }));
    ops.push(
      db.auditLog.create({
        data: {
          userId,
          action: `product.bulk.${input.action}`,
          entity: "Product",
          entityId: p.id,
          meta: data as Prisma.InputJsonValue,
        },
      }),
    );
  }
  if (ops.length) await db.$transaction(ops);
  return { updated: ops.length / 2, skipped };
}

export type Margins = Record<string, number>;

/** Precios que cambiarían con estos márgenes (los de precio fijo no se tocan). */
async function repricePlan(db: PrismaClient, margins: Margins) {
  const rules = rulesFromRows(
    Object.entries(margins).map(([category, marginPct]) => ({ category, marginPct })),
  );
  const products = await db.product.findMany({
    where: { fixedPrice: null, offers: { some: { supplier: "SM" } } },
    include: { offers: { where: { supplier: "SM" }, select: { cost: true } } },
  });
  return products.flatMap((p) => {
    const price = priceFor(p, rules);
    return price == null || price === p.price
      ? []
      : [
          {
            id: p.id,
            published: p.published,
            from: p.price,
            to: price,
            cost: referenceCost(p.offers),
          },
        ];
  });
}

export async function previewMargins(db: PrismaClient, margins: Margins) {
  const plan = await repricePlan(db, margins);
  return { total: plan.length, published: plan.filter((x) => x.published).length };
}

/** Guarda los márgenes por categoría y recalcula los precios (menos los fijos). */
export async function applyMargins(db: PrismaClient, margins: Margins, userId: string) {
  const before = await loadRules(db);
  const plan = await repricePlan(db, margins);
  await db.$transaction([
    ...Object.entries(margins).map(([category, marginPct]) =>
      db.pricingRule.upsert({
        where: { category },
        create: { category, marginPct },
        update: { marginPct },
      }),
    ),
    db.auditLog.create({
      data: {
        userId,
        action: "pricing.rules",
        entity: "PricingRule",
        entityId: "all",
        meta: {
          before: { [DEFAULT_RULE]: before.defaultMarginPct, ...before.marginPctByCategory },
          after: margins,
          repriced: plan.length,
        },
      },
    }),
  ]);
  // Los precios van en tandas: una transacción enorme puede pasar el timeout del pooler.
  for (let i = 0; i < plan.length; i += 100) {
    await db.$transaction(
      plan
        .slice(i, i + 100)
        .map((x) =>
          db.product.update({ where: { id: x.id }, data: { price: x.to, pricedCost: x.cost } }),
        ),
    );
  }
  return { repriced: plan.length, published: plan.filter((x) => x.published).length };
}
