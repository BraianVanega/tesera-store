"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { maxSellable } from "@/lib/domain/cart";
import { getCartProducts, readCart } from "@/lib/shop/data";
import { zoneForCp } from "@/lib/sm/server";
import {
  COOKIES,
  COOKIE_MAX_AGE,
  type CartCookie,
  MAX_LINE_QTY,
  changeQty,
  lineQty,
  normalizeCp,
  serializeCart,
  serializeZone,
  setQty,
} from "@/lib/shop/session";

/**
 * Acciones de la tienda: solo guardan estado en cookies propias. Todo input pasa por Zod.
 * Nada de logs con el contenido del carrito (docs/07).
 */

const cookieOptions = {
  path: "/",
  maxAge: COOKIE_MAX_AGE,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  httpOnly: false, // el "−  n  +" de las tarjetas lee el carrito desde el cliente
};

async function saveCart(cart: CartCookie) {
  (await cookies()).set(COOKIES.cart, serializeCart(cart), cookieOptions);
}

export type ZoneState = { error?: string; ok?: boolean };

export async function setZoneAction(_prev: ZoneState, form: FormData): Promise<ZoneState> {
  const raw = z.string().max(12).safeParse(form.get("cp"));
  const cp = raw.success ? normalizeCp(raw.data) : null;
  if (!cp) return { error: "Revisá el código postal: son 4 números, por ejemplo 1425." };
  // AMBA (CABA y GBA) se confirma con la cotización de SM (`moova-flex`).
  const zone = await zoneForCp(cp);
  (await cookies()).set(COOKIES.zone, serializeZone({ zone, cp }), cookieOptions);
  return { ok: true };
}

const productId = z.string().min(1).max(40);

export type AddState = { added?: boolean; error?: string };

export async function addToCartAction(_prev: AddState, form: FormData): Promise<AddState> {
  const parsed = z
    .object({ productId, qty: z.coerce.number().int().min(1).max(20).default(1) })
    .safeParse({ productId: form.get("productId"), qty: form.get("qty") ?? undefined });
  if (!parsed.success) return { error: "No pudimos agregarlo. Probá de nuevo." };
  const [exists] = await getCartProducts([parsed.data.productId]);
  if (!exists) return { error: "Este producto ya no está disponible." };
  await saveCart(changeQty(await readCart(), parsed.data.productId, parsed.data.qty));
  return { added: true };
}

export type StepState = { qty?: number; error?: string };

/**
 * "−  n  +" de la tarjeta (Brai, 13/12): suma o resta una unidad y devuelve cuántas quedaron.
 * Al sumar respeta el stock de SM y el tope por línea (no ofrece lo que no se puede vender).
 */
export async function stepCartAction(_prev: StepState, form: FormData): Promise<StepState> {
  const parsed = z
    .object({ productId, delta: z.coerce.number().int().min(-1).max(1) })
    .safeParse({ productId: form.get("productId"), delta: form.get("delta") });
  if (!parsed.success || parsed.data.delta === 0) {
    return { error: "No pudimos actualizarlo. Probá de nuevo." };
  }
  const { productId: id, delta } = parsed.data;
  const cart = await readCart();
  const current = lineQty(cart, id);
  if (delta > 0) {
    const [p] = await getCartProducts([id]);
    if (!p) return { qty: current, error: "Este producto ya no está disponible." };
    if (current >= maxSellable(p.availabilityInput, MAX_LINE_QTY)) {
      return { qty: current, error: "No hay más unidades disponibles." };
    }
  }
  const next = changeQty(cart, id, delta);
  await saveCart(next);
  return { qty: lineQty(next, id) };
}

export async function changeQtyAction(form: FormData): Promise<void> {
  const parsed = z
    .object({ productId, delta: z.coerce.number().int().min(-20).max(20) })
    .safeParse({ productId: form.get("productId"), delta: form.get("delta") });
  if (!parsed.success) return;
  await saveCart(changeQty(await readCart(), parsed.data.productId, parsed.data.delta));
}

export async function removeLineAction(form: FormData): Promise<void> {
  const parsed = productId.safeParse(form.get("productId"));
  if (!parsed.success) return;
  await saveCart(setQty(await readCart(), parsed.data, 0));
}
