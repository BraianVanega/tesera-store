import type { Prisma, PrismaClient } from "@prisma/client";
import { availableQuantity } from "../domain/inventory";
import type { StockFilters, StockMove } from "./stock-forms";

/**
 * Stock local del panel (docs/08). Los movimientos son la fuente de verdad (docs/03):
 * cada cambio crea un `StockMovement` y actualiza el caché `LocalStock.quantity` en la misma
 * transacción, con `AuditLog` (sin PII).
 */

export type StockRow = {
  id: string;
  name: string;
  published: boolean;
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
      published: true,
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
        published: p.published,
        quantity: s.quantity,
        reserved: s.reserved,
        available: availableQuantity(s),
        lastCost: s.movements[0]?.unitCost ?? null,
      };
    })
    .sort((a, b) => Number(b.quantity > 0) - Number(a.quantity > 0));
}

export type MoveResult = { ok: true; quantity: number } | { ok: false; error: string };

/**
 * Entrada (IN) o conteo (ADJUST por la diferencia). El conteo no puede quedar por debajo de lo
 * reservado por pedidos sin pagar. Concurrencia: update condicional sobre la cantidad leída.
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
    const delta = move.kind === "in" ? move.quantity : move.count - current.quantity;
    const next = current.quantity + delta;
    if (delta === 0) return { ok: true, quantity: next } as const;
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
        type: move.kind === "in" ? "IN" : "ADJUST",
        quantity: delta,
        unitCost: move.kind === "in" ? (move.unitCost ?? null) : null,
        note: move.note || null,
        createdBy: userId,
      },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: move.kind === "in" ? "stock.in" : "stock.adjust",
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
