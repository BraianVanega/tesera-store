import "server-only";
import { revalidateTag } from "next/cache";
import { db } from "../db";
import { BY_REFERENCE } from "../catalog/images";
import { integrationLogger } from "./log";
import { requireSmClient, smQuoter } from "./server";
import { sendOrderEmail } from "../email/send";
import { pollOrderStatuses } from "./status";
import { syncProducts, syncStock } from "./sync";
import { recalcFreeShipping } from "../shop/free-shipping-store";
import { listPublished } from "../catalog/queries";
import { config } from "../config";
import { env } from "../env";
import { warmImages, warmImageUrls } from "../images/warm";

/** Jobs de SM que disparan los crons (src/app/api/cron/*). */

export async function runProductSync(mode: "full" | "incremental") {
  const stats = await syncProducts(
    { db: db(), client: requireSmClient(), log: integrationLogger(db()), images: BY_REFERENCE },
    mode,
  );
  // El completo (diario) rearma siempre: así un sync caído termina mostrando "sin stock"
  // (config.sm.staleHours). El incremental, solo si SM trajo cambios.
  if (mode === "full" || stats.seen > 0) revalidateTag("catalog", "max");
  return stats;
}

export async function runStockSync() {
  const stats = await syncStock({
    db: db(),
    client: requireSmClient(),
    log: integrationLogger(db()),
  });
  // Rearmar el catálogo cuesta CPU en cada página: solo si cambió algo que se ve (29/12).
  if (stats.visibleChanges > 0) revalidateTag("catalog", "max");
  return stats;
}

/**
 * Recalcula los montos de envío gratis (Brai, 11/12) con los precios y costos actuales y la
 * cotización de SM a los CP de referencia. Corre después del sync completo y desde el panel.
 */
export async function runFreeShippingRecalc() {
  const quote = smQuoter();
  if (!quote) throw new Error("Falta SM_API_KEY");
  const r = await recalcFreeShipping(db(), (cp) => quote({ cp, items: [] }, "cart"));
  const t = r.thresholds;
  await integrationLogger(db())({
    action: "free-shipping.recalc",
    ok: r.failedCps.length === 0,
    message: `CABA ${t.CABA} · GBA ${t.GBA} · INTERIOR ${t.INTERIOR} · margen ${r.marginPct} %${r.failedCps.length ? ` · sin cotizar: ${r.failedCps.join(", ")}` : ""}`,
  });
  revalidateTag("catalog", "max");
  return { thresholds: t, marginPct: r.marginPct, costs: r.costs, failedCps: r.failedCps };
}

/** Pide la foto principal de cada producto publicado (ver src/lib/images/warm.ts). */
export async function runImageWarm() {
  const { concurrency, timeoutMs } = config.imageWarm;
  const urls = warmImageUrls(env().SITE_URL, await listPublished(db()));
  const r = await warmImages(
    urls,
    async (url) => {
      const res = await fetch(url, {
        headers: { Accept: "image/avif,image/webp,*/*" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      await res.arrayBuffer();
      return res.ok;
    },
    { concurrency },
  );
  await integrationLogger(
    db(),
    "CRON",
  )({
    action: "images.warm",
    ok: r.failed === 0,
    message: `${r.ok}/${r.requested} fotos en ${Math.round(r.ms / 1000)} s`,
  });
  return r;
}

export async function runOrderPoll() {
  return pollOrderStatuses(db(), requireSmClient(), integrationLogger(db()), {
    onShipped: (id) => sendOrderEmail(db(), id, "shipped"),
  });
}
