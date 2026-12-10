import { notifyStockAlerts, purgeAuthAttempts } from "@/lib/account/service";
import { runCron } from "@/lib/cron-route";
import { db } from "@/lib/db";
import { sendAccountEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { expireOrders, retryDispatch } from "@/lib/orders/jobs";
import { dispatchToSm } from "@/lib/payments/server";

/**
 * Cron horario (.github/workflows/cron.yml): vence pedidos impagos, reintenta despachos a SM,
 * avisa a quien esperaba stock (Club Tésera) y limpia intentos y sesiones vencidas.
 */
export const maxDuration = 300;

export function GET(request: Request) {
  return runCron(request, "orders-maintenance", async () => {
    const account = new URL("/cuenta", env().SITE_URL).toString();
    const result = {
      ...(await expireOrders(db())),
      ...(await retryDispatch(db(), dispatchToSm)),
      stockAlerts: await notifyStockAlerts(db(), (email) =>
        sendAccountEmail(db(), email, "stock", account),
      ),
    };
    await purgeAuthAttempts(db());
    return result;
  });
}
