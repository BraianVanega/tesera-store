import { runCron } from "@/lib/cron-route";
import { runImageWarm } from "@/lib/sm/jobs";

/** Cron diario (vercel.json), después del sync completo: precalienta las fotos de las tarjetas. */
export const maxDuration = 300;

export function GET(request: Request) {
  return runCron(request, "warm-images", async () => ({ images: await runImageWarm() }));
}
