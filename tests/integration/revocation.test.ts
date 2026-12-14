/**
 * Botón de arrepentimiento contra Postgres real (base de pruebas, se vacía en cada test).
 * Corre solo con TEST_DATABASE_URL.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TOO_MANY } from "../../src/lib/account/service";
import { config } from "../../src/lib/config";
import {
  REVOCATION_ACTION,
  REVOCATION_CANCELLED,
  REVOCATION_NOT_FOUND,
  requestRevocation,
} from "../../src/lib/orders/revocation";
import { createPrisma } from "../../src/lib/prisma";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("arrepentimiento (integración)", () => {
  let db: PrismaClient;
  const now = new Date("2026-12-13T15:00:00Z");
  const notify = vi.fn(async () => {});

  beforeAll(() => {
    db = createPrisma(url!);
  });
  afterAll(() => db.$disconnect());
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Order", "AuditLog", "AuthAttempt" CASCADE');
    notify.mockClear();
  });

  const order = (status: "PAID" | "CANCELLED" = "PAID") =>
    db.order.create({
      data: {
        code: "TS-7K3QX9",
        paymentMethod: "MP",
        zone: "INTERIOR",
        status,
        subtotal: 20_000,
        total: 20_000,
        postalCode: "7600",
        trackingToken: "t".repeat(32),
        customerEmail: "ana@example.com",
        customerPhone: "2235551234",
      },
    });

  it("con el código y el email: registra, marca el pedido y devuelve el trámite", async () => {
    const o = await order();
    const r = await requestRevocation(
      db,
      { code: "TS-7K3QX9", contact: "ANA@example.com", reason: "no era lo que esperaba" },
      "1.1.1.1",
      now,
      notify,
    );
    expect(r).toEqual({ ok: true, requestCode: "ARR-7K3QX9", already: false });
    expect(notify).toHaveBeenCalledWith(o.id);
    const after = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(after.needsAttention).toBe(true);
    expect(after.attentionNote).toBe(
      "Arrepentimiento ARR-7K3QX9, pedido el 13/12: no era lo que esperaba. Responder dentro de las 24 h.",
    );
    const log = await db.auditLog.findMany({ where: { action: REVOCATION_ACTION } });
    expect(log).toHaveLength(1);
    expect(log[0]!.meta).toEqual({ requestCode: "ARR-7K3QX9", reason: "no era lo que esperaba" });

    // Repetir devuelve el mismo trámite, sin duplicar.
    expect(
      await requestRevocation(db, { code: "TS-7K3QX9", contact: "15 555-1234" }, "1.1.1.1", now),
    ).toEqual({ ok: true, requestCode: "ARR-7K3QX9", already: true });
    expect(await db.auditLog.count()).toBe(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("sin motivo, la nota no lo lleva", async () => {
    await order();
    await requestRevocation(
      db,
      { code: "TS-7K3QX9", contact: "2235551234" },
      "1.1.1.1",
      now,
      notify,
    );
    const o = await db.order.findUniqueOrThrow({ where: { code: "TS-7K3QX9" } });
    expect(o.attentionNote).toBe(
      "Arrepentimiento ARR-7K3QX9, pedido el 13/12. Responder dentro de las 24 h.",
    );
  });

  it("datos que no coinciden: mismo mensaje y cuenta como intento; después frena", async () => {
    await order();
    expect(
      await requestRevocation(
        db,
        { code: "TS-7K3QX9", contact: "otra@example.com" },
        "2.2.2.2",
        now,
      ),
    ).toEqual({ ok: false, error: REVOCATION_NOT_FOUND });
    expect(
      await requestRevocation(
        db,
        { code: "TS-AAAAAA", contact: "ana@example.com" },
        "2.2.2.2",
        now,
      ),
    ).toEqual({ ok: false, error: REVOCATION_NOT_FOUND });
    const key = (await db.authAttempt.findFirstOrThrow()).key;
    await db.authAttempt.createMany({
      data: Array.from({ length: config.club.maxFailuresPerIp }, () => ({ key, createdAt: now })),
    });
    expect(
      await requestRevocation(
        db,
        { code: "TS-7K3QX9", contact: "ana@example.com" },
        "2.2.2.2",
        now,
      ),
    ).toEqual({ ok: false, error: TOO_MANY });
  });

  it("pedido ya cancelado: no hace falta", async () => {
    await order("CANCELLED");
    expect(
      await requestRevocation(
        db,
        { code: "TS-7K3QX9", contact: "ana@example.com" },
        "3.3.3.3",
        now,
      ),
    ).toEqual({ ok: false, error: REVOCATION_CANCELLED });
  });
});
