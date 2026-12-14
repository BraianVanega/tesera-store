import "server-only";
import type { PrismaClient } from "@prisma/client";
import { TOO_MANY } from "../account/service";
import { attemptKey } from "../account/tokens";
import { config } from "../config";
import { contactMatches, type RevocationForm, revocationCode } from "../domain/revocation";
import { sendOrderEmail } from "../email/send";

export const REVOCATION_NOT_FOUND =
  "No encontramos un pedido con ese código y ese email o teléfono. Revisá los datos.";
export const REVOCATION_CANCELLED = "Ese pedido ya está cancelado: no hace falta que hagas nada.";
export const REVOCATION_ACTION = "order.revocation_requested";

const dayFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
});

export type RevocationResult =
  { ok: true; requestCode: string; already: boolean } | { ok: false; error: string };

/**
 * Botón de arrepentimiento (Res. 424/2020, docs/07). Identifica la compra por código + email o
 * teléfono, deja registro (`AuditLog`), marca el pedido "requiere atención" para el panel (Hoy)
 * y le manda al cliente el código de trámite por email. Una solicitud por pedido: repetir
 * devuelve el mismo código. Los datos que no coinciden cuentan como intento fallido por IP.
 */
export async function requestRevocation(
  db: PrismaClient,
  input: RevocationForm,
  ip: string,
  now: Date = new Date(),
  notify: (orderId: string) => Promise<void> = (id) => sendOrderEmail(db, id, "revocation"),
): Promise<RevocationResult> {
  const key = attemptKey("ip", `revocation:${ip}`);
  const since = new Date(now.getTime() - config.club.loginWindowMinutes * 60_000);
  const fails = await db.authAttempt.count({ where: { key, createdAt: { gte: since } } });
  if (fails >= config.club.maxFailuresPerIp) return { ok: false, error: TOO_MANY };

  const order = await db.order.findUnique({
    where: { code: input.code },
    select: { id: true, code: true, status: true, customerEmail: true, customerPhone: true },
  });
  if (!order || !contactMatches(input.contact, order)) {
    await db.authAttempt.create({ data: { key, createdAt: now } });
    return { ok: false, error: REVOCATION_NOT_FOUND };
  }
  const requestCode = revocationCode(order.code);
  const prior = await db.auditLog.findFirst({
    where: { action: REVOCATION_ACTION, entity: "Order", entityId: order.id },
    select: { id: true },
  });
  if (prior) return { ok: true, requestCode, already: true };
  if (order.status === "CANCELLED") return { ok: false, error: REVOCATION_CANCELLED };

  const note = `Arrepentimiento ${requestCode}, pedido el ${dayFmt.format(now)}${input.reason ? `: ${input.reason}` : ""}. Responder dentro de las 24 h.`;
  await db.$transaction([
    db.auditLog.create({
      data: {
        action: REVOCATION_ACTION,
        entity: "Order",
        entityId: order.id,
        meta: { requestCode, ...(input.reason ? { reason: input.reason } : {}) },
        createdAt: now,
      },
    }),
    db.order.update({
      where: { id: order.id },
      data: { needsAttention: true, attentionNote: note },
    }),
  ]);
  await notify(order.id);
  return { ok: true, requestCode, already: false };
}
