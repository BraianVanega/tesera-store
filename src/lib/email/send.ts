import "server-only";
import type { PrismaClient } from "@prisma/client";
import { env } from "../env";
import {
  type AccountEmailKind,
  accountEmail,
  orderEmail,
  type OrderEmailKind,
  signupNoticeEmail,
} from "./order-emails";

/** Los errores del proveedor pueden repetir la dirección: nunca llega al log (docs/07). */
const noEmails = (s: string) => s.replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]").slice(0, 300);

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
        message: res.ok ? null : noEmails(await res.text()),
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
          message: noEmails(e instanceof Error ? e.message : String(e)),
        },
      })
      .catch(() => {});
  }
}

/**
 * Email de la cuenta (verificar, restablecer, aviso de stock). Misma política: sin claves no hace
 * nada, nunca tira y el log no lleva el email.
 */
export async function sendAccountEmail(
  db: PrismaClient,
  to: string,
  kind: AccountEmailKind,
  url: string,
): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM } = env();
  if (!RESEND_API_KEY || !EMAIL_FROM) return;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: EMAIL_FROM, to: [to], ...accountEmail(kind, url) }),
      signal: AbortSignal.timeout(10_000),
    });
    await db.integrationLog.create({
      data: {
        service: "EMAIL",
        action: `account.${kind}`,
        ok: res.ok,
        httpStatus: res.status,
        message: res.ok ? null : noEmails(await res.text()),
      },
    });
  } catch (e) {
    await db.integrationLog
      .create({
        data: {
          service: "EMAIL",
          action: `account.${kind}`,
          ok: false,
          message: noEmails(e instanceof Error ? e.message : String(e)),
        },
      })
      .catch(() => {});
  }
}

/**
 * Aviso interno a Brai cuando alguien crea una cuenta (Brai, 13/12). Sin `NOTIFY_EMAIL` (o sin
 * Resend) no hace nada. Nunca tira: el alta de la cuenta no depende de este email. El log no
 * lleva el email de la persona.
 */
export async function sendSignupNotice(
  db: PrismaClient,
  customer: { name?: string | null; email: string },
): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM, NOTIFY_EMAIL } = env();
  if (!RESEND_API_KEY || !EMAIL_FROM || !NOTIFY_EMAIL) return;
  const action = "notify.signup";
  try {
    const totalAccounts = await db.customer.count();
    const mail = signupNoticeEmail({
      name: customer.name || null,
      email: customer.email,
      totalAccounts,
    });
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: EMAIL_FROM, to: [NOTIFY_EMAIL], ...mail }),
      signal: AbortSignal.timeout(10_000),
    });
    await db.integrationLog.create({
      data: {
        service: "EMAIL",
        action,
        ok: res.ok,
        httpStatus: res.status,
        message: res.ok ? null : noEmails(await res.text()),
      },
    });
  } catch (e) {
    await db.integrationLog
      .create({
        data: {
          service: "EMAIL",
          action,
          ok: false,
          message: noEmails(e instanceof Error ? e.message : String(e)),
        },
      })
      .catch(() => {});
  }
}
