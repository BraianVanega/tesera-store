import { config } from "dotenv";
import { createPrisma } from "../../src/lib/prisma";
import { FREE_SHIPPING_STATE_KEY } from "../../src/lib/shop/free-shipping-store";
import { startFakes } from "./fakes";

export const E2E_EMAIL_DOMAIN = "@tesera.test";

/**
 * Antes del e2e:
 * - Simula un sync de SM reciente (las ofertas viejas cuentan como sin stock).
 * - Borra los pedidos de corridas anteriores (email @tesera.test) y les devuelve el stock: así el
 *   catálogo de ejemplo no se agota de tanto probar. Solo toca pedidos de prueba.
 * - Fija montos de envío gratis conocidos (CABA 30.000, GBA 40.000, interior 60.000).
 * - Levanta SM y Mercado Pago falsos. Devuelve el teardown.
 */
export default async function globalSetup() {
  config({ path: [".env.local", ".env"], quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL para el e2e");
  const db = createPrisma(url);
  try {
    await db.supplierOffer.updateMany({ data: { syncedAt: new Date() } });
    const free = JSON.stringify({
      thresholds: { CABA: 30_000, GBA: 40_000, INTERIOR: 60_000 },
      marginPct: 28,
      costs: { CABA: 5_800, GBA: 6_300, INTERIOR: 7_700 },
      computedAt: new Date().toISOString(),
    });
    await db.syncState.upsert({
      where: { key: FREE_SHIPPING_STATE_KEY },
      create: { key: FREE_SHIPPING_STATE_KEY, value: free },
      update: { value: free },
    });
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
