import { runCron } from "@/lib/cron-route";
import { runFreeShippingRecalc, runProductSync } from "@/lib/sm/jobs";

/** Cron: ver vercel.json y .github/workflows/sm-cron.yml. Protegido con CRON_SECRET. */
export const maxDuration = 300;

export function GET(request: Request) {
  return runCron(request, "sm-sync-full", async () => {
    const stats = await runProductSync("full");
    // Con los costos nuevos de SM, se recalcula el envío gratis. Si falla, el sync no se pierde.
    const freeShipping = await runFreeShippingRecalc().catch((e: unknown) => ({
      error: (e instanceof Error ? e.message : String(e)).slice(0, 200),
    }));
    return { ...stats, freeShipping };
  });
}
