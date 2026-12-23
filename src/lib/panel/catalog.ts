import type { Prisma, PrismaClient } from "@prisma/client";
import { imageSrc } from "../catalog/image-src";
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
  referenceSuggested,
  rulesFromRows,
  suggestCategory,
  type PricingRules,
} from "../catalog/curate";
import { comboOffer } from "../domain/combo";
import { marginPctFor } from "../domain/pricing";
import { formatMoney } from "../shop/format";
import { uniqueSlug } from "../catalog/import";
import type {
  BulkInput,
  CatalogFilters,
  ComboForm,
  ComponentsForm,
  ProductForm,
} from "./catalog-forms";

/**
 * Catálogo del panel (Fase 5.5): lecturas y cambios. Recibe el cliente de Prisma por parámetro
 * (en la app `db()`, en tests uno de prueba). Cada cambio deja un `AuditLog` (sin PII) en la
 * misma transacción. El precio SIEMPRE sale de `priceFor` (la misma regla que la tienda y que
 * `pnpm catalog:curate`) y nunca queda por debajo de costo + comisión de MP.
 */

export const PAGE_SIZE = 30;

const smOffers = {
  where: { supplier: "SM" as const },
  select: {
    cost: true,
    suggested: true,
    stock: true,
    stockState: true,
    supplierSku: true,
    mode: true,
  },
  orderBy: { mode: "asc" as const },
};

/** Componentes de un combo, con sus ofertas de SM (docs/03 "Combos"). */
const comboParts = {
  orderBy: { productId: "asc" as const },
  include: { product: { select: { id: true, name: true, offers: smOffers } } },
};

type Offer = {
  cost: number;
  suggested?: number | null;
  stock: number;
  stockState: string | null;
  supplierSku: string;
};

/**
 * Las ofertas con las que el panel calcula precio, costo y stock: las del producto o, si es un
 * combo, una sola armada con sus componentes (sin componentes válidos, ninguna).
 */
export function panelOffers(p: {
  offers: (Offer & { mode: "DROPSHIP" | "STOCK" })[];
  components: {
    quantity: number;
    product: { offers: (Offer & { mode: "DROPSHIP" | "STOCK" })[] };
  }[];
}): Offer[] {
  if (!p.components.length) return p.offers;
  const combo = comboOffer(
    p.components.map((c) => ({ quantity: c.quantity, offers: c.product.offers })),
  );
  return combo ? [combo] : [];
}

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
  if (f.dest) and.push({ featured: true });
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
        components: comboParts,
        images: { orderBy: { position: "asc" }, take: 1, select: { id: true } },
      },
    }),
  ]);

  return {
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    rows: rows.map((p) => {
      const offers = panelOffers(p);
      return {
        id: p.id,
        name: p.name,
        sku: offers[0]?.supplierSku ?? null,
        category: p.category,
        price: p.price,
        published: p.published,
        featured: p.featured,
        fixed: p.fixedPrice != null,
        marginPct: p.marginPct,
        fixedPrice: p.fixedPrice,
        cost: referenceCost(offers),
        minPrice: minFixedPrice(offers),
        profit: profitBreakdown(p.price, offers)?.card ?? null,
        stockState: offers[0]?.stockState ?? null,
        costChanged: costChanged({ pricedCost: p.pricedCost, offers }),
        image: p.images[0] ? imageSrc(p.images[0]) : null,
        silhouette: silhouetteFor(p.category),
        suggested: p.category === UNCATEGORIZED ? suggestCategory(p.name) : null,
      };
    }),
  };
}

export type AdminRow = Awaited<ReturnType<typeof listAdminProducts>>["rows"][number];

export async function getAdminProduct(db: PrismaClient, id: string) {
  const [p, rules] = await Promise.all([
    db.product.findUnique({
      where: { id },
      include: {
        offers: smOffers,
        components: comboParts,
        images: { orderBy: { position: "asc" }, select: { id: true } },
        localStock: true,
      },
    }),
    loadRules(db),
  ]);
  if (!p) return null;
  const offers = panelOffers(p);
  const cost = referenceCost(offers);
  return {
    product: p,
    offer: offers[0] ?? null,
    isCombo: p.components.length > 0,
    components: p.components.map((c) => {
      const o = c.product.offers.find((x) => x.mode === "DROPSHIP");
      return {
        id: c.product.id,
        name: c.product.name,
        sku: o?.supplierSku ?? null,
        quantity: c.quantity,
        cost: o?.cost ?? null,
        stock: o?.stock ?? 0,
      };
    }),
    rules,
    cost,
    minPrice: minFixedPrice(offers),
    suggestedPrice: referenceSuggested(offers),
    costChanged: costChanged({ pricedCost: p.pricedCost, offers }),
    suggested: suggestCategory(p.name),
    categoryMargin: marginPctFor(p.category, null, rules),
    realMarginPct: effectiveMarginPct(p.price, offers),
  };
}

/**
 * Precio rápido desde la lista: cambia solo el margen o el precio fijo y pasa por `saveProduct`
 * (misma regla de precio, mismo mínimo y mismo AuditLog que la ficha).
 */
export async function savePrice(
  db: PrismaClient,
  input: Pick<ProductForm, "id" | "marginPct" | "fixedPrice">,
  userId: string,
): Promise<SaveResult> {
  const p = await db.product.findUnique({
    where: { id: input.id },
    select: {
      name: true,
      description: true,
      category: true,
      isConsumable: true,
      published: true,
      featured: true,
    },
  });
  if (!p) return { ok: false, error: "Ese producto ya no existe." };
  return saveProduct(
    db,
    { ...p, ...input, category: p.category as ProductForm["category"] },
    userId,
  );
}

/**
 * Tabla de precios: guarda varios precios fijos, uno por uno con `savePrice` (mismo mínimo y
 * AuditLog). Los que no pasan no frenan a los demás.
 */
export async function savePrices(
  db: PrismaClient,
  items: { id: string; fixedPrice: number }[],
  userId: string,
): Promise<{ saved: string[]; errors: Record<string, string> }> {
  const saved: string[] = [];
  const errors: Record<string, string> = {};
  for (const i of items) {
    const r = await savePrice(db, { id: i.id, marginPct: null, fixedPrice: i.fixedPrice }, userId);
    if (r.ok) saved.push(i.id);
    else errors[i.id] = r.error;
  }
  return { saved, errors };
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
    db.product.findUnique({
      where: { id: input.id },
      include: { offers: smOffers, components: comboParts },
    }),
    loadRules(db),
  ]);
  if (!p) return { ok: false, error: "Ese producto ya no existe." };
  const offers = panelOffers(p);

  const computed = priceFor(
    {
      offers,
      category: input.category,
      marginPct: input.marginPct,
      fixedPrice: input.fixedPrice,
    },
    rules,
  );
  const price = computed ?? p.price; // sin oferta de SM (ej. de ejemplo): queda el precio que tenía
  const min = minFixedPrice(offers);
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
    featured: input.featured,
    price,
    pricedCost: referenceCost(offers),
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
    db.product.findMany({
      where: { id: { in: input.ids } },
      include: { offers: smOffers, components: comboParts },
    }),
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
    } else if (input.action === "feature" || input.action === "unfeature") {
      const featured = input.action === "feature";
      if (p.featured === featured) continue;
      data = { featured };
    } else {
      const category = input.action === "category" ? input.category : suggestCategory(p.name);
      if (!category) {
        skipped.push(`${p.name}: no hay categoría sugerida`);
        continue;
      }
      if (category === p.category) continue;
      const offers = panelOffers(p);
      const price = priceFor({ ...p, offers, category }, rules) ?? p.price;
      data = {
        category,
        isConsumable: isConsumableCategory(category),
        price,
        pricedCost: referenceCost(offers),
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
    where: {
      fixedPrice: null,
      OR: [{ offers: { some: { supplier: "SM" } } }, { components: { some: {} } }],
    },
    include: { offers: smOffers, components: comboParts },
  });
  return products.flatMap((raw) => {
    const p = { ...raw, offers: panelOffers(raw) };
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

// ── Combos (docs/03 "Combos") ─────────────────────────────────────────

type ComboPart = { productId: string; quantity: number };

/** SKUs escritos → productos con oferta DROPSHIP de SM. Un combo no puede llevar otro combo. */
async function resolveComponents(
  db: PrismaClient,
  items: { sku: string; quantity: number }[],
): Promise<{ ok: true; parts: ComboPart[] } | { ok: false; error: string }> {
  const offers = await db.supplierOffer.findMany({
    where: {
      supplier: "SM",
      mode: "DROPSHIP",
      OR: items.map((i) => ({ supplierSku: { equals: i.sku, mode: "insensitive" as const } })),
    },
    select: { productId: true, supplierSku: true },
  });
  const bySku = new Map(offers.map((o) => [o.supplierSku.toUpperCase(), o.productId]));
  const missing = items.filter((i) => !bySku.has(i.sku.toUpperCase())).map((i) => i.sku);
  if (missing.length) return { ok: false, error: `No están en SM: ${missing.join(", ")}.` };
  const parts = items.map((i) => ({
    productId: bySku.get(i.sku.toUpperCase())!,
    quantity: i.quantity,
  }));
  if (new Set(parts.map((p) => p.productId)).size !== parts.length) {
    return { ok: false, error: "Hay dos SKUs del mismo producto." };
  }
  return { ok: true, parts };
}

/** Oferta del combo para estos componentes (para calcular precio y mínimo). */
async function offerFor(db: PrismaClient, parts: ComboPart[]) {
  const rows = await db.product.findMany({
    where: { id: { in: parts.map((p) => p.productId) } },
    select: { id: true, offers: smOffers },
  });
  const offers = new Map(rows.map((r) => [r.id, r.offers]));
  return comboOffer(parts.map((p) => ({ quantity: p.quantity, offers: offers.get(p.productId)! })));
}

export type ComboResult = { ok: true; id: string } | { ok: false; error: string };

/** Crea un combo SIN publicar, con el precio del margen de su categoría. */
export async function createCombo(
  db: PrismaClient,
  input: ComboForm,
  userId: string,
): Promise<ComboResult> {
  const resolved = await resolveComponents(db, input.components);
  if (!resolved.ok) return resolved;
  const [offer, rules, taken] = await Promise.all([
    offerFor(db, resolved.parts),
    loadRules(db),
    db.product.findMany({ select: { slug: true } }),
  ]);
  const used = new Set(taken.map((t) => t.slug));
  const price =
    priceFor(
      { offers: offer ? [offer] : [], category: input.category, marginPct: null, fixedPrice: null },
      rules,
    ) ?? 0;
  const product = await db.product.create({
    data: {
      slug: uniqueSlug(input.name, "combo", (s) => used.has(s)),
      name: input.name,
      category: input.category,
      isConsumable: false,
      published: false,
      price,
      pricedCost: offer?.cost ?? null,
      components: { create: resolved.parts },
    },
    select: { id: true },
  });
  await db.auditLog.create({
    data: {
      userId,
      action: "combo.create",
      entity: "Product",
      entityId: product.id,
      meta: { components: resolved.parts, price },
    },
  });
  return { ok: true, id: product.id };
}

/** Cambia los componentes de un combo y recalcula el precio (si no es fijo). */
export async function setComboComponents(
  db: PrismaClient,
  input: ComponentsForm,
  userId: string,
): Promise<ComboResult> {
  const p = await db.product.findUnique({
    where: { id: input.id },
    include: { components: true },
  });
  if (!p || !p.components.length) return { ok: false, error: "Ese combo ya no existe." };
  const resolved = await resolveComponents(db, input.components);
  if (!resolved.ok) return resolved;
  const [offer, rules] = await Promise.all([offerFor(db, resolved.parts), loadRules(db)]);
  const offers = offer ? [offer] : [];
  const price = priceFor({ ...p, offers }, rules) ?? p.price;
  const min = minFixedPrice(offers);
  if (min != null && price < min) {
    return {
      ok: false,
      error: `Con estos productos el precio fijo no alcanza: el mínimo es ${formatMoney(min)}.`,
    };
  }
  await db.$transaction([
    db.comboItem.deleteMany({ where: { comboId: p.id } }),
    db.comboItem.createMany({ data: resolved.parts.map((x) => ({ comboId: p.id, ...x })) }),
    db.product.update({
      where: { id: p.id },
      data: { price, pricedCost: offer?.cost ?? null },
    }),
    db.auditLog.create({
      data: {
        userId,
        action: "combo.components",
        entity: "Product",
        entityId: p.id,
        meta: {
          from: p.components.map((c) => ({ productId: c.productId, quantity: c.quantity })),
          to: resolved.parts,
          price,
        },
      },
    }),
  ]);
  return { ok: true, id: p.id };
}
