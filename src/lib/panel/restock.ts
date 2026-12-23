import type { PrismaClient } from "@prisma/client";
import { UNCATEGORIZED } from "../catalog/categories";
import { isConsumableCategory, suggestCategory } from "../catalog/curate";
import { uniqueSlug } from "../catalog/import";
import { friendlyPrice, restockUnitCosts } from "../domain/pricing";
import { npUnitCost, type NpDoc } from "./np-parse";

/**
 * Compras de stock propio desde la Nota de Pedido de SM (docs/12). La vista previa y la carga
 * usan el mismo cálculo: costo por unidad = total de la línea / cantidad, más el envío de la
 * compra repartido por valor (`restockUnitCosts`). La compra entra RECIBIDA: lo que no llegó se
 * corrige después con "Contar" en Stock.
 */

export type RestockPreviewLine = {
  code: string;
  description: string;
  qty: number;
  listPrice: number;
  discountPct: number;
  lineTotal: number;
  /** Lo que se pagó por unidad (con la bonificación). */
  netUnitCost: number;
  /** Costo por unidad con su parte del envío (pesos enteros): el que toman las ventas. */
  unitCost: number;
  productId: string | null;
  productName: string | null;
  inHand: number;
};

export type RestockPreview = {
  supplierRef: string;
  issuedAt: string | null;
  paymentTerms: string | null;
  net: number;
  shipping: number;
  units: number;
  alreadyLoaded: boolean;
  newProducts: number;
  lines: RestockPreviewLine[];
};

export async function previewRestock(
  db: PrismaClient,
  doc: NpDoc,
  shipping: number,
): Promise<RestockPreview> {
  const codes = [...new Set(doc.lines.map((l) => l.code).filter(Boolean))];
  const [offers, existing] = await Promise.all([
    db.supplierOffer.findMany({
      where: { supplier: "SM", supplierSku: { in: codes, mode: "insensitive" } },
      orderBy: { mode: "asc" },
      select: {
        supplierSku: true,
        product: { select: { id: true, name: true, localStock: { select: { quantity: true } } } },
      },
    }),
    db.restockOrder.findFirst({
      where: { supplier: "SM", supplierRef: doc.supplierRef },
      select: { id: true },
    }),
  ]);
  const byCode = new Map<string, (typeof offers)[number]["product"]>();
  for (const o of offers) {
    const k = o.supplierSku.toUpperCase();
    if (!byCode.has(k)) byCode.set(k, o.product);
  }
  const costs = restockUnitCosts(
    doc.lines.map((l) => ({ netUnitCost: npUnitCost(l), quantity: l.qty })),
    shipping,
  );
  const lines = doc.lines.map((l, i) => {
    const p = byCode.get(l.code) ?? null;
    return {
      code: l.code,
      description: l.description,
      qty: l.qty,
      listPrice: l.listPrice,
      discountPct: l.discountPct,
      lineTotal: l.lineTotal,
      netUnitCost: npUnitCost(l),
      unitCost: costs[i],
      productId: p?.id ?? null,
      productName: p?.name ?? null,
      inHand: p?.localStock?.quantity ?? 0,
    };
  });
  return {
    supplierRef: doc.supplierRef,
    issuedAt: doc.issuedAt,
    paymentTerms: doc.paymentTerms,
    net: doc.net,
    shipping,
    units: lines.reduce((a, l) => a + l.qty, 0),
    alreadyLoaded: existing != null,
    newProducts: lines.filter((l) => !l.productId).length,
    lines,
  };
}

/** "CUENTA CORRIENTE 4 DIAS" + fecha de ingreso → vencimiento (fin del día, hora de Argentina). */
export function paymentDue(issuedAt: string | null, terms: string | null): Date | null {
  const days = terms?.match(/(\d+)\s*D[IÍ]AS/i);
  if (!issuedAt || !days) return null;
  const d = new Date(`${issuedAt}T23:59:59-03:00`);
  d.setUTCDate(d.getUTCDate() + Number(days[1]));
  return d;
}

export type ConfirmResult =
  { ok: true; restockId: string; units: number; created: number } | { ok: false; error: string };

/**
 * Carga la compra: productos que faltan (sin publicar, con el precio de lista de SM), la compra
 * RECIBIDA con sus líneas, la entrada de stock de cada producto con su costo y un AuditLog.
 * Una NP se carga una sola vez.
 */
export async function confirmRestock(
  db: PrismaClient,
  doc: NpDoc,
  shipping: number,
  userId: string,
): Promise<ConfirmResult> {
  const preview = await previewRestock(db, doc, shipping);
  if (preview.alreadyLoaded) {
    return { ok: false, error: `La Nota de Pedido ${doc.supplierRef} ya estaba cargada.` };
  }
  const taken = new Set((await db.product.findMany({ select: { slug: true } })).map((p) => p.slug));
  const issued = doc.issuedAt ? new Date(`${doc.issuedAt}T12:00:00-03:00`) : new Date();

  const restockId = await db.$transaction(
    async (tx) => {
      const ids: string[] = [];
      for (const l of preview.lines) {
        if (l.productId) {
          ids.push(l.productId);
          continue;
        }
        const name = l.description || l.code;
        const category = suggestCategory(name) ?? UNCATEGORIZED;
        const slug = uniqueSlug(name, l.code, (s) => taken.has(s));
        taken.add(slug);
        const price = friendlyPrice(l.listPrice); // P.Unitario = precio de lista de SM
        const created = await tx.product.create({
          data: {
            slug,
            name,
            category,
            isConsumable: isConsumableCategory(category),
            published: false,
            price,
            fixedPrice: price,
            pricedCost: l.unitCost,
          },
          select: { id: true },
        });
        ids.push(created.id);
      }
      const restock = await tx.restockOrder.create({
        data: {
          supplier: "SM",
          supplierRef: doc.supplierRef,
          status: "RECIBIDO",
          shippingCost: shipping || null,
          total: Math.round(doc.net),
          paymentTerms: doc.paymentTerms,
          paymentDueAt: paymentDue(doc.issuedAt, doc.paymentTerms),
          issuedAt: issued,
          receivedAt: new Date(),
          lines: {
            create: preview.lines.map((l, i) => ({
              code: l.code,
              description: l.description,
              productId: ids[i],
              qtyOrdered: l.qty,
              qtyReceived: l.qty,
              listPrice: l.listPrice,
              discountPct: l.discountPct,
              lineTotal: l.lineTotal,
              netUnitCost: l.netUnitCost,
            })),
          },
        },
        select: { id: true },
      });
      for (const [i, l] of preview.lines.entries()) {
        await tx.localStock.upsert({
          where: { productId: ids[i] },
          create: { productId: ids[i], quantity: l.qty },
          update: { quantity: { increment: l.qty } },
        });
        await tx.stockMovement.create({
          data: {
            productId: ids[i],
            type: "IN",
            quantity: l.qty,
            unitCost: l.unitCost,
            note: `Compra SM NP ${doc.supplierRef}`,
            restockId: restock.id,
            createdBy: userId,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          userId,
          action: "restock.import",
          entity: "RestockOrder",
          entityId: restock.id,
          meta: {
            supplierRef: doc.supplierRef,
            lines: preview.lines.length,
            units: preview.units,
            shipping,
            created: preview.newProducts,
          },
        },
      });
      return restock.id;
    },
    { timeout: 30_000 },
  );
  return { ok: true, restockId, units: preview.units, created: preview.newProducts };
}
