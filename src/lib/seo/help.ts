import { config } from "../config";
import type { FreeThresholds } from "../domain/free-shipping";
import { formatMoney } from "../shop/format";

/**
 * Contenido de las páginas de confianza (/envios-discretos y /preguntas-frecuentes, docs/09 GEO).
 * Puro y armado desde `config`: montos, plazos y descuentos nunca se escriben a mano. Solo hechos
 * que la tienda ya cumple; cambios y devoluciones esperan los textos legales (docs/11).
 */

export type Faq = { q: string; a: string };

/** Última revisión del contenido (se muestra a buscadores como dateModified). */
export const HELP_UPDATED = "2026-12-16";

const money = formatMoney;

/**
 * "desde $ 45.000 en CABA, desde $ 50.000 en GBA y desde $ 60.000 en el resto del país" con los
 * montos vigentes (`getFreeShipping()`); "desde $ 40.000 en todo el país" si son iguales; vacío si ninguna zona tiene envío gratis.
 */
export function freeShippingList(f: FreeThresholds): string {
  if (f.CABA != null && f.CABA === f.GBA && f.CABA === f.INTERIOR) {
    return `desde ${money(f.CABA)} en todo el país`;
  }
  const parts = [
    f.CABA != null ? `desde ${money(f.CABA)} en CABA` : null,
    f.GBA != null ? `desde ${money(f.GBA)} en GBA` : null,
    f.INTERIOR != null ? `desde ${money(f.INTERIOR)} en el resto del país` : null,
  ].filter((p): p is string => p != null);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}` : (parts[0] ?? "");
}

/** Respuesta corta de /envios-discretos (40–60 palabras, se muestra primero). */
export const SHIPPING_ANSWER = `Enviamos a todo el país en una caja 100% neutra, sin logos ni descripción del contenido. En CABA y GBA ${config.delivery.AMBA.toLowerCase()}; en el resto del país, incluido Mar del Plata, el plazo es el del transporte y lo ves al ingresar tu código postal. En el resumen de tu tarjeta figura ${config.mp.statementDescriptor}.`;

export type ZoneRow = { zone: string; delivery: string; freeFrom: string };

export function shippingTable(f: FreeThresholds = config.freeShipping): ZoneRow[] {
  const interior = "El del transporte: lo ves al ingresar tu código postal";
  const from = (n: number | null) => (n == null ? "Se cotiza con tu CP" : `Desde ${money(n)}`);
  return [
    { zone: "CABA", delivery: config.delivery.AMBA, freeFrom: from(f.CABA) },
    { zone: "GBA", delivery: config.delivery.AMBA, freeFrom: from(f.GBA) },
    {
      zone: "Resto del país (Mar del Plata incluido)",
      delivery: interior,
      freeFrom: from(f.INTERIOR),
    },
  ];
}

/** Preguntas de envíos, con los montos de envío gratis vigentes. */
export const shippingFaq = (
  f: FreeThresholds = config.freeShipping,
  minOrder: number = config.minOrderSubtotal,
): Faq[] => [
  {
    q: "¿Cómo llega el paquete?",
    a: "En una caja 100% neutra, sin logos ni descripción del contenido. Por fuera no hay nada que diga qué hay adentro.",
  },
  {
    q: "¿Cuánto tarda el envío?",
    a: `En CABA y GBA, ${config.delivery.AMBA.toLowerCase()}. En el resto del país, incluido Mar del Plata, el plazo es el del transporte: lo ves al ingresar tu código postal y antes de pagar.`,
  },
  {
    q: "¿Cuánto cuesta el envío?",
    a: freeShippingList(f)
      ? `Es gratis ${freeShippingList(f)}, sobre el precio de lista. Si tu pedido no llega, el costo se calcula con tu código postal y lo ves antes de pagar.`
      : "El costo se calcula con tu código postal y lo ves antes de pagar.",
  },
  ...(minOrder > 0
    ? [
        {
          q: "¿Hay una compra mínima?",
          a: `Sí, de ${money(minOrder)} en productos, sin contar el envío. En el carrito ves cuánto te falta.`,
        },
      ]
    : []),
  {
    q: "¿Hacen envíos a todo el país?",
    a: "Sí. Enviamos a cualquier código postal de Argentina, en una sola entrega por pedido.",
  },
  {
    q: "¿Puedo seguir mi pedido?",
    a: "Sí. Te mandamos por email un link de seguimiento. Los asuntos son neutros («Tu pedido» y el código, o «Novedades de tu compra»), sin nombres de productos.",
  },
];

export const PAYMENT_FAQ: Faq[] = [
  {
    q: "¿Qué figura en el resumen de mi tarjeta?",
    a: `Figura ${config.mp.statementDescriptor}, sin mención del rubro ni de los productos.`,
  },
  {
    q: "¿Cómo puedo pagar?",
    a: `Con Mercado Pago (tarjeta de crédito o débito, dinero en cuenta o efectivo en Rapipago o Pago Fácil) o por transferencia bancaria. El precio es el mismo con cualquier medio.`,
  },
  {
    q: "¿Cómo funciona el pago por transferencia?",
    a: `Después de confirmar el pedido tenés ${config.transferHoldHours} horas para transferir y mandarnos el comprobante por WhatsApp; si no, el pedido se cancela solo.`,
  },
  {
    q: "¿Hay descuento en la primera compra?",
    a: `Sí: si te unís al Club Tésera (es gratis) y verificás tu email, tu primera compra pagando por transferencia tiene ${config.club.welcomeDiscountPct}% OFF.`,
  },
];

export const PRIVACY_FAQ: Faq[] = [
  {
    q: "¿Qué es el modo discreto?",
    a: "Es un modo de la tienda que se activa con el antifaz flotante, abajo a la izquierda, desde cualquier página: el sitio se pone neutro, las fotos se difuminan y la pestaña dice «Mi pedido». Queda guardado solo en tu navegador y se apaga con el mismo antifaz.",
  },
  {
    q: "¿Necesito crear una cuenta para comprar?",
    a: "No. Comprás sin registrarte: solo pedimos los datos necesarios para el envío y el pago.",
  },
];

export const allFaq = (
  f: FreeThresholds = config.freeShipping,
): { title: string; items: Faq[] }[] => [
  { title: "envíos", items: shippingFaq(f) },
  { title: "pagos", items: PAYMENT_FAQ },
  { title: "privacidad", items: PRIVACY_FAQ },
];

/**
 * Descripción para buscadores: ≤ 155 caracteres (docs/09), cortada en una palabra entera.
 */
export function metaDescription(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:·-]+$/, "")}…`;
}
