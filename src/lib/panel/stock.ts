import type { Prisma, PrismaClient } from "@prisma/client";
import type { ManualSaleInput } from "./manual-sale-forms";
import type { StockFilters, StockMove } from "./stock-forms";

/**
 * Stock propio del panel (docs/08). Los movimientos son la fuente de verdad (docs/03):
 * cada cambio crea un `StockMovement` y actualiza el caché `LocalStock.quantity` en la misma
 * transacción, con `AuditLog` (sin PII). La tienda no lo usa: todo se vende por dropship y el
 * stock propio se vende a mano (venta manual, Brai 08/12).
 */

export type StockRow = {
  id: string;
  name: string;
  /** Precio de lista: sugerencia para la venta manual. */
  price: number;
  quantity: number;
  /** Último costo de entrada (solo se muestra a OWNER). */
  lastCost: number | null;
  /** Lo que cobra SM hoy por el producto (`costoCliente` de su oferta; solo OWNER). */
  listCost: number | null;
};

export async function listStock(db: PrismaClient, f: StockFilters): Promise<StockRow[]> {
  const where: Prisma.ProductWhereInput = {
    ...(f.q ? { name: { contains: f.q, mode: "insensitive" } } : {}),
    ...(f.ver === "con" ? { localStock: { isNot: null } } : {}),
  };
  const products = await db.product.findMany({
    where,
    orderBy: { name: "asc" },
    take: f.ver === "todos" ? 50 : 500,
    select: {
      id: true,
      name: true,
      price: true,
      offers: {
        where: { supplier: "SM" },
        orderBy: { cost: "asc" },
        take: 1,
        select: { cost: true },
      },
      localStock: {
        select: {
          quantity: true,
          movements: {
            where: { type: "IN", unitCost: { not: null } },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { unitCost: true },
          },
        },
      },
    },
  });
  return products
    .map((p) => {
      const s = p.localStock ?? { quantity: 0, movements: [] };
      return {
        id: p.id,
        name: p.name,
        price: p.price,
        quantity: s.quantity,
        lastCost: s.movements[0]?.unitCost ?? null,
        listCost: p.offers[0]?.cost ?? null,
      };
    })
    .sort((a, b) => Number(b.quantity > 0) - Number(a.quantity > 0));
}

export type MoveResult = { ok: true; quantity: number } | { ok: false; error: string };

const MOVE_TYPE = { in: "IN", count: "ADJUST" } as const;
const MOVE_ACTION = { in: "stock.in", count: "stock.adjust" } as const;

/**
 * Entrada (IN), conteo (ADJUST por la diferencia) o venta manual de un producto a consumidor
 * final (Stock → Venta: la misma regla que `recordManualSale`). Nunca queda en negativo.
 * Concurrencia: update condicional sobre la cantidad leída.
 */
export async function recordStockMove(
  db: PrismaClient,
  move: StockMove,
  userId: string,
): Promise<MoveResult> {
  if (move.kind === "sale") {
    const r = await recordManualSale(
      db,
      {
        lines: [{ productId: move.productId, quantity: move.quantity, unitPrice: move.unitPrice }],
        client: { kind: "cf" },
        shipping: 0,
        ...(move.note ? { note: move.note } : {}),
        ...(move.soldAt ? { soldAt: move.soldAt } : {}),
      },
      userId,
    );
    return r.ok ? { ok: true, quantity: r.left[0]! } : r;
  }
  const product = await db.product.findUnique({
    where: { id: move.productId },
    select: { id: true },
  });
  if (!product) return { ok: false, error: "No existe ese producto." };

  return db.$transaction(async (tx) => {
    const current = await tx.localStock.upsert({
      where: { productId: move.productId },
      create: { productId: move.productId },
      update: {},
      select: { quantity: true },
    });
    const delta = move.kind === "in" ? move.quantity : move.count - current.quantity;
    const next = current.quantity + delta;
    if (delta === 0) return { ok: true, quantity: next } as const;
    if (next < 0) {
      return { ok: false, error: `Hay ${current.quantity} en mano: no alcanza.` } as const;
    }
    const updated = await tx.localStock.updateMany({
      where: { productId: move.productId, quantity: current.quantity },
      data: { quantity: next },
    });
    if (updated.count !== 1) {
      return { ok: false, error: "El stock cambió mientras tanto. Probá de nuevo." } as const;
    }
    await tx.stockMovement.create({
      data: {
        productId: move.productId,
        type: MOVE_TYPE[move.kind],
        quantity: delta,
        unitCost: move.kind === "in" ? (move.unitCost ?? null) : null,
        note: move.note || null,
        createdBy: userId,
      },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: MOVE_ACTION[move.kind],
        entity: "Product",
        entityId: move.productId,
        meta: {
          from: current.quantity,
          to: next,
          ...(move.kind === "in" && move.unitCost !== undefined ? { unitCost: move.unitCost } : {}),
        },
      },
    });
    return { ok: true, quantity: next } as const;
  });
}

export type SaleResult =
  | {
      ok: true;
      saleId: string;
      /** Lo que queda en mano de cada producto, en orden. */ left: number[];
    }
  | { ok: false; error: string };

/** Corta la transacción (y deshace lo hecho) con un mensaje para el panel. */
class SaleAbort extends Error {}

/**
 * Venta manual del stock propio (Brai, 08/12; varios productos y cliente desde el 23/12): en una
 * sola transacción descuenta cada producto (SALE), guarda el costo de su última entrada, crea el
 * cliente si es nuevo y la venta con sus líneas. Si un producto no alcanza no se registra nada.
 * El cliente nunca va a la auditoría.
 */
export async function recordManualSale(
  db: PrismaClient,
  sale: ManualSaleInput,
  userId: string,
): Promise<SaleResult> {
  const ids = sale.lines.map((l) => l.productId);
  const products = await db.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  if (products.length !== new Set(ids).size) return { ok: false, error: "No existe ese producto." };
  const name = new Map(products.map((p) => [p.id, p.name]));
  if (sale.client.kind === "existing") {
    const exists = await db.manualClient.count({ where: { id: sale.client.id } });
    if (!exists) return { ok: false, error: "Ese cliente ya no existe." };
  }
  const client = sale.client;
  const note = sale.note || null;

  try {
    return await db.$transaction(async (tx) => {
      const left: number[] = [];
      const lines: {
        productId: string;
        quantity: number;
        unitPrice: number;
        unitCost: number | null;
      }[] = [];
      const stock: { productId: string; from: number; to: number }[] = [];
      for (const l of sale.lines) {
        const current = await tx.localStock.upsert({
          where: { productId: l.productId },
          create: { productId: l.productId },
          update: {},
          select: { quantity: true },
        });
        const next = current.quantity - l.quantity;
        if (next < 0) {
          throw new SaleAbort(
            sale.lines.length > 1
              ? `De ${name.get(l.productId)} hay ${current.quantity} en mano: no alcanza.`
              : `Hay ${current.quantity} en mano: no alcanza.`,
          );
        }
        const updated = await tx.localStock.updateMany({
          where: { productId: l.productId, quantity: current.quantity },
          data: { quantity: next },
        });
        if (updated.count !== 1)
          throw new SaleAbort("El stock cambió mientras tanto. Probá de nuevo.");
        await tx.stockMovement.create({
          data: {
            productId: l.productId,
            type: "SALE",
            quantity: -l.quantity,
            note: `Venta manual${note ? `: ${note}` : ""}`,
            createdBy: userId,
          },
        });
        const lastIn = await tx.stockMovement.findFirst({
          where: { productId: l.productId, type: "IN", unitCost: { not: null } },
          orderBy: { createdAt: "desc" },
          select: { unitCost: true },
        });
        lines.push({ ...l, unitCost: lastIn?.unitCost ?? null });
        stock.push({ productId: l.productId, from: current.quantity, to: next });
        left.push(next);
      }
      const clientId =
        client.kind === "new"
          ? (
              await tx.manualClient.create({
                data: { name: client.name, phone: client.phone ?? null },
                select: { id: true },
              })
            ).id
          : client.kind === "existing"
            ? client.id
            : null;
      const created = await tx.manualSale.create({
        data: {
          clientId,
          shipping: sale.shipping,
          note,
          ...(sale.soldAt ? { soldAt: sale.soldAt } : {}),
          createdBy: userId,
          lines: { create: lines },
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: "stock.manual_sale",
          entity: "ManualSale",
          entityId: created.id,
          meta: { stock, shipping: sale.shipping, client: client.kind },
        },
      });
      return { ok: true, saleId: created.id, left } as const;
    });
  } catch (e) {
    if (e instanceof SaleAbort) return { ok: false, error: e.message };
    throw e;
  }
}

/**
 * Anula una venta manual cargada por error: borra la venta con sus líneas y devuelve las unidades
 * de cada producto al stock (StockMovement RETURN), con AuditLog.
 */
export async function voidManualSale(
  db: PrismaClient,
  saleId: string,
  userId: string,
): Promise<{ ok: true; units: number } | { ok: false; error: string }> {
  return db.$transaction(async (tx) => {
    const sale = await tx.manualSale.findUnique({
      where: { id: saleId },
      select: { lines: { select: { productId: true, quantity: true } } },
    });
    if (!sale) return { ok: false, error: "Esa venta ya no existe." } as const;
    await tx.manualSale.delete({ where: { id: saleId } });
    for (const l of sale.lines) {
      await tx.localStock.upsert({
        where: { productId: l.productId },
        create: { productId: l.productId, quantity: l.quantity },
        update: { quantity: { increment: l.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          productId: l.productId,
          type: "RETURN",
          quantity: l.quantity,
          note: "Venta manual anulada",
          createdBy: userId,
        },
      });
    }
    await tx.auditLog.create({
      data: {
        userId,
        action: "stock.manual_sale_void",
        entity: "ManualSale",
        entityId: saleId,
        meta: { lines: sale.lines },
      },
    });
    return { ok: true, units: sale.lines.reduce((a, l) => a + l.quantity, 0) } as const;
  });
}
