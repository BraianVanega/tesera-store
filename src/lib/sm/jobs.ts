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

/** Jobs de SM que disparan los crons (src/app/api/cron/*). */

export async function runProductSync(mode: "full" | "incremental") {
  const stats = await syncProducts(
    { db: db(), client: requireSmClient(), log: integrationLogger(db()), images: BY_REFERENCE },
    mode,
  );
  revalidateTag("catalog", "max");
  return stats;
}

export async function runStockSync() {
  const stats = await syncStock({
    db: db(),
    client: requireSmClient(),
    log: integrationLogger(db()),
  });
  revalidateTag("catalog", "max");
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

export async function runOrderPoll() {
  return pollOrderStatuses(db(), requireSmClient(), integrationLogger(db()), {
    onShipped: (id) => sendOrderEmail(db(), id, "shipped"),
  });
}
