import "server-only";
import type { PrismaClient } from "@prisma/client";
import { env } from "../env";
import { orderEmail, type OrderEmailKind } from "./order-emails";

/**
 * Manda un email de pedido con Resend (API REST: POST /emails). Sin `RESEND_API_KEY` o
 * `EMAIL_FROM` no hace nada. Nunca tira: un email que falla no puede romper un pago ni un
 * despacho. Registra en `IntegrationLog` sin PII (solo el código del pedido).
 */
export async function sendOrderEmail(
  db: PrismaClient,
  orderId: string,
  kind: OrderEmailKind,
): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM, SITE_URL } = env();
  if (!RESEND_API_KEY || !EMAIL_FROM) return;
  let code: string | undefined;
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: {
        code: true,
        total: true,
        paymentDueAt: true,
        trackingCode: true,
        trackingToken: true,
        customerEmail: true,
      },
    });
    if (!o?.customerEmail) return;
    code = o.code;
    const orderUrl = new URL(`/pedido/${o.code}?t=${o.trackingToken}`, SITE_URL).toString();
    const mail = orderEmail(kind, { ...o, orderUrl });
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: EMAIL_FROM, to: [o.customerEmail], ...mail }),
      signal: AbortSignal.timeout(10_000),
    });
    await db.integrationLog.create({
      data: {
        service: "EMAIL",
        action: kind,
        ok: res.ok,
        httpStatus: res.status,
        orderCode: code,
        message: res.ok ? null : (await res.text()).slice(0, 300),
      },
    });
  } catch (e) {
    await db.integrationLog
      .create({
        data: {
          service: "EMAIL",
          action: kind,
          ok: false,
          orderCode: code ?? null,
          message: (e instanceof Error ? e.message : String(e)).slice(0, 300),
        },
      })
      .catch(() => {});
  }
}
