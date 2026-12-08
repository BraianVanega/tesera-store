import type { PrismaClient } from "@prisma/client";
import { orderTransitions, type OrderStatus } from "./transitions";

/**
 * Cancela un pedido (docs/03, docs/05).
 * - PENDIENTE (venció el plazo o se cancela desde el panel): no hay nada que devolver.
 * - PAGADO (reembolso / contracargo de MP): marca `needsAttention` si ya se despachó a SM o ya
 *   salió: eso se resuelve a mano.
 * Condicional sobre el estado leído: si otro proceso lo cambió en el medio, no hace nada.
 */
export type CancelResult = { status: "cancelled"; from: OrderStatus } | { status: "noop" };

export async function cancelOrder(
  db: PrismaClient,
  orderId: string,
  reason: string,
): Promise<CancelResult> {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { status: true, supplierOrderId: true },
    });
    const from = order.status as OrderStatus;
    if (!orderTransitions.can(from, "CANCELLED")) return { status: "noop" } as const;

    const notes: string[] = [];
    if (from !== "PENDING_PAYMENT") {
      if (order.supplierOrderId != null)
        notes.push(`avisar a SM (pedido ${order.supplierOrderId})`);
      if (from === "SHIPPED" || from === "DELIVERED") notes.push("el pedido ya había salido");
    }

    const moved = await tx.order.updateMany({
      where: { id: orderId, status: from },
      data: {
        status: orderTransitions.assert(from, "CANCELLED"),
        ...(notes.length
          ? { needsAttention: true, attentionNote: `Cancelado (${reason}): ${notes.join("; ")}.` }
          : {}),
      },
    });
    if (moved.count === 0) return { status: "noop" } as const;
    return { status: "cancelled", from } as const;
  });
}
