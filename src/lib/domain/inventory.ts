/**
 * Stock propio (no se vende en la tienda: ventas manuales del panel). Lógica pura: los movimientos son la fuente de verdad y
 * `LocalStock.quantity` es un caché que se recalcula con `quantityFromMovements`.
 *
 * Convención de signos (StockMovement.quantity):
 * - IN y RETURN: positivo (entra mercadería).
 * - SALE: negativo (sale mercadería).
 * - ADJUST: cualquier signo distinto de 0 (corrección de conteo, siempre con nota).
 */

export type MovementType = "IN" | "SALE" | "ADJUST" | "RETURN";
export type Movement = { type: MovementType; quantity: number };

export class StockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockError";
  }
}

/** Valida que un movimiento respete la convención de signos y sea un entero. */
export function assertValidMovement(m: Movement): void {
  if (!Number.isInteger(m.quantity) || m.quantity === 0) {
    throw new StockError(`Cantidad inválida en movimiento ${m.type}: ${m.quantity}`);
  }
  if ((m.type === "IN" || m.type === "RETURN") && m.quantity < 0) {
    throw new StockError(`${m.type} tiene que ser positivo`);
  }
  if (m.type === "SALE" && m.quantity > 0) {
    throw new StockError("SALE tiene que ser negativo");
  }
}

/** Stock físico = suma de movimientos. Nunca puede quedar negativo. */
export function quantityFromMovements(movements: Movement[]): number {
  let total = 0;
  for (const m of movements) {
    assertValidMovement(m);
    total += m.quantity;
    if (total < 0) throw new StockError("Los movimientos dejan el stock en negativo");
  }
  return total;
}
