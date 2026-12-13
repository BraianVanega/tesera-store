/**
 * Envío cotizado por SM (todas las zonas). Pura, pesos enteros. `charged` es lo que paga el
 * cliente y `cost` lo que paga la tienda.
 *
 * Envío gratis (Brai, 13/12): si el pedido califica, es gratis **también a domicilio**. Lo que
 * regala la tienda es hasta el domicilio más barato (`freeShippingCap`): la sucursal y el domicilio
 * estándar van en $ 0 y lo más caro (expreso) paga solo la diferencia.
 */
export type QuotedLike = { code: string; price: number; toAgency: boolean };

/** Hasta cuánto se regala: el domicilio más barato; sin domicilio, la opción más barata. */
export function freeShippingCap(options: { price: number; toAgency: boolean }[]): number | null {
  if (options.length === 0) return null;
  const home = options.filter((o) => !o.toAgency).map((o) => o.price);
  return Math.min(...(home.length ? home : options.map((o) => o.price)));
}

export function quotedShippingChoices<T extends QuotedLike>(
  options: T[],
  freeShipping: boolean,
): (T & { charged: number; cost: number })[] {
  const cap = freeShipping ? (freeShippingCap(options) ?? 0) : 0;
  return options.map((o) => ({
    ...o,
    charged: Math.max(0, o.price - cap),
    cost: o.price,
  }));
}
