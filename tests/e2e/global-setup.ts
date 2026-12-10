import { config } from "dotenv";
import { createPrisma } from "../../src/lib/prisma";
import { startFakes } from "./fakes";

export const E2E_EMAIL_DOMAIN = "@tesera.test";

/**
 * Antes del e2e:
 * - Simula un sync de SM reciente (las ofertas viejas cuentan como sin stock).
 * - Borra los pedidos de corridas anteriores (email @tesera.test) y les devuelve el stock: así el
 *   catálogo de ejemplo no se agota de tanto probar. Solo toca pedidos de prueba.
 * - Levanta SM y Mercado Pago falsos. Devuelve el teardown.
 */
export default async function globalSetup() {
  config({ path: [".env.local", ".env"], quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL para el e2e");
  const db = createPrisma(url);
  try {
    await db.supplierOffer.updateMany({ data: { syncedAt: new Date() } });
    const orders = await db.order.findMany({
      where: { customerEmail: { endsWith: E2E_EMAIL_DOMAIN } },
      select: { id: true },
    });
    const ids = orders.map((o) => o.id);
    if (ids.length) {
      await db.$transaction(async (tx) => {
        await tx.paymentEvent.deleteMany({ where: { orderId: { in: ids } } });
        await tx.order.deleteMany({ where: { id: { in: ids } } });
      });
    }
    // Cuentas del Club Tésera de corridas anteriores (mismo dominio de prueba).
    await db.customer.deleteMany({ where: { email: { endsWith: E2E_EMAIL_DOMAIN } } });
  } finally {
    await db.$disconnect();
  }
  const servers = await startFakes(`http://localhost:${process.env.E2E_PORT ?? 3000}`);
  return async () => {
    await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  };
}
