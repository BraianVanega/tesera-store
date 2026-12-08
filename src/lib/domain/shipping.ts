/**
 * Envío cotizado por SM (todas las zonas). Pura, pesos enteros. `charged` es lo que paga el
 * cliente y `cost` lo que paga la tienda. Si el pedido califica para envío gratis, la opción más
 * barata va en $ 0 y las demás pagan la diferencia; la tienda absorbe el costo (Brai, 26/11).
 */
export function quotedShippingChoices<T extends { code: string; price: number }>(
  options: T[],
  freeShipping: boolean,
): (T & { charged: number; cost: number })[] {
  if (options.length === 0) return [];
  const cheapest = Math.min(...options.map((o) => o.price));
  return options.map((o) => ({
    ...o,
    charged: freeShipping ? o.price - cheapest : o.price,
    cost: o.price,
  }));
}
