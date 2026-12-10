"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { ORDER_CODE_RE, safeTokenEqual } from "@/lib/orders/code";
import { paymentDueAt } from "@/lib/orders/create";
import { mercadoPago } from "@/lib/payments/server";

/** Acciones de /pedido/[code]. Todas exigen el token del link (nunca solo el código). */

const ref = z.object({ code: z.string().regex(ORDER_CODE_RE), token: z.string().min(20).max(64) });

async function findOrder(form: FormData) {
  const r = ref.safeParse({ code: form.get("code"), token: form.get("token") });
  if (!r.success) return null;
  const order = await db().order.findUnique({ where: { code: r.data.code } });
  return order && safeTokenEqual(r.data.token, order.trackingToken) ? order : null;
}

/** Pago con MP rechazado o abandonado: nueva preferencia para el mismo pedido. */
export async function retryMpAction(form: FormData): Promise<void> {
  const order = await findOrder(form);
  if (!order || order.status !== "PENDING_PAYMENT" || order.paymentMethod !== "MP") return;
  // Nueva ventana para pagar (la reserva no se acorta si ya era más larga, p. ej. un ticket).
  const due = paymentDueAt("MP", new Date());
  const until = order.paymentDueAt && order.paymentDueAt > due ? order.paymentDueAt : due;
  await db().order.update({ where: { id: order.id }, data: { paymentDueAt: until } });
  let url: string;
  try {
    url = (await mercadoPago.start({ ...order, paymentDueAt: until })).url;
  } catch {
    return;
  }
  redirect(url);
}
