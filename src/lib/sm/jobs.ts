import "server-only";
import { revalidateTag } from "next/cache";
import { db } from "../db";
import { BY_REFERENCE } from "../catalog/images";
import { integrationLogger } from "./log";
import { requireSmClient } from "./server";
import { sendOrderEmail } from "../email/send";
import { pollOrderStatuses } from "./status";
import { syncProducts, syncStock } from "./sync";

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

export async function runOrderPoll() {
  return pollOrderStatuses(db(), requireSmClient(), integrationLogger(db()), {
    onShipped: (id) => sendOrderEmail(db(), id, "shipped"),
  });
}
