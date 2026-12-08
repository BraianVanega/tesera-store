import type { Prisma, PrismaClient } from "@prisma/client";
import { availableQuantity } from "../domain/inventory";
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
  reserved: number;
  available: number;
  /** Último costo de entrada (solo se muestra a OWNER). */
  lastCost: number | null;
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
      localStock: {
        select: {
          quantity: true,
          reserved: true,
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
      const s = p.localStock ?? { quantity: 0, reserved: 0, movements: [] };
      return {
        id: p.id,
        name: p.name,
        price: p.price,
        quantity: s.quantity,
        reserved: s.reserved,
        available: availableQuantity(s),
        lastCost: s.movements[0]?.unitCost ?? null,
      };
    })
    .sort((a, b) => Number(b.quantity > 0) - Number(a.quantity > 0));
}

export type MoveResult = { ok: true; quantity: number } | { ok: false; error: string };

const MOVE_TYPE = { in: "IN", count: "ADJUST", sale: "SALE" } as const;
const MOVE_ACTION = { in: "stock.in", count: "stock.adjust", sale: "stock.manual_sale" } as const;

function moveDelta(move: StockMove, quantity: number): number {
  if (move.kind === "in") return move.quantity;
  if (move.kind === "sale") return -move.quantity;
  return move.count - quantity;
}

/**
 * Entrada (IN), conteo (ADJUST por la diferencia) o venta manual (SALE + `ManualSale`, con el
 * último costo de entrada). Nunca queda por debajo de lo reservado. Concurrencia: update
 * condicional sobre la cantidad leída.
 */
export async function recordStockMove(
  db: PrismaClient,
  move: StockMove,
  userId: string,
): Promise<MoveResult> {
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
      select: { quantity: true, reserved: true },
    });
    const delta = moveDelta(move, current.quantity);
    const next = current.quantity + delta;
    if (delta === 0) return { ok: true, quantity: next } as const;
    if (move.kind === "sale" && next < 0) {
      return { ok: false, error: `Hay ${current.quantity} en mano: no alcanza.` } as const;
    }
    if (next < current.reserved) {
      return {
        ok: false,
        error: `Hay ${current.reserved} reservadas por pedidos sin pagar: no puede quedar menos.`,
      } as const;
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
        note:
          move.kind === "sale"
            ? `Venta manual${move.note ? `: ${move.note}` : ""}`
            : move.note || null,
        createdBy: userId,
      },
    });
    if (move.kind === "sale") {
      const lastIn = await tx.stockMovement.findFirst({
        where: { productId: move.productId, type: "IN", unitCost: { not: null } },
        orderBy: { createdAt: "desc" },
        select: { unitCost: true },
      });
      await tx.manualSale.create({
        data: {
          productId: move.productId,
          quantity: move.quantity,
          unitPrice: move.unitPrice,
          unitCost: lastIn?.unitCost ?? null,
          note: move.note || null,
          createdBy: userId,
        },
      });
    }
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

/**
 * Anula una venta manual cargada por error: borra la venta y devuelve las unidades al stock
 * (StockMovement RETURN), con AuditLog.
 */
export async function voidManualSale(
  db: PrismaClient,
  saleId: string,
  userId: string,
): Promise<MoveResult> {
  return db.$transaction(async (tx) => {
    const sale = await tx.manualSale.findUnique({
      where: { id: saleId },
      select: { productId: true, quantity: true },
    });
    if (!sale) return { ok: false, error: "Esa venta ya no existe." } as const;
    await tx.manualSale.delete({ where: { id: saleId } });
    const stock = await tx.localStock.upsert({
      where: { productId: sale.productId },
      create: { productId: sale.productId, quantity: sale.quantity },
      update: { quantity: { increment: sale.quantity } },
      select: { quantity: true },
    });
    await tx.stockMovement.create({
      data: {
        productId: sale.productId,
        type: "RETURN",
        quantity: sale.quantity,
        note: "Venta manual anulada",
        createdBy: userId,
      },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: "stock.manual_sale_void",
        entity: "Product",
        entityId: sale.productId,
        meta: { quantity: sale.quantity },
      },
    });
    return { ok: true, quantity: stock.quantity } as const;
  });
}
