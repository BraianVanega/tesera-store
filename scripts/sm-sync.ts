/**
 * Sync manual con SexShopMayorista (docs/04). Usa SM_API_KEY de .env.local.
 *
 *   pnpm sm:sync                       # stock
 *   pnpm sm:sync products [--full] [--images]
 *   pnpm sm:sync quote --cp 1824 [--sku ABC123 --qty 1]   # prueba de cotización (no guarda nada)
 *   pnpm sm:sync provinces
 *   pnpm sm:sync free-shipping [--dry-run]   # recalcula los montos de envío gratis
 *   pnpm sm:sync warm-images [--site https://tesera.com.ar]   # precalienta las fotos de tarjeta
 *
 * Nunca crea pedidos en SM. Logs sin PII. La cache de la tienda se refresca sola en minutos
 * (o en el próximo cron, que invalida el tag "catalog").
 */
import { parseArgs } from "node:util";
import { z } from "zod";
import { createSmClient } from "../src/lib/sm/client";
import { integrationLogger } from "../src/lib/sm/log";
import { buildQuoteRequest, createQuoter, mapQuote } from "../src/lib/sm/quote";
import { recalcFreeShipping } from "../src/lib/shop/free-shipping-store";
import { syncProducts, syncStock } from "../src/lib/sm/sync";
import { BY_REFERENCE } from "../src/lib/catalog/images";
import { scriptDb } from "./lib/db";
import { listPublished } from "../src/lib/catalog/queries";
import { config } from "../src/lib/config";
import { warmImages, warmImageUrls } from "../src/lib/images/warm";

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    full: { type: "boolean", default: false },
    images: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    cp: { type: "string" },
    sku: { type: "string" },
    qty: { type: "string", default: "1" },
    site: { type: "string", default: "https://tesera.com.ar" },
  },
});

async function main() {
  const command = positionals[0] ?? "stock";
  const apiKey = z.string().startsWith("sm_").safeParse(process.env.SM_API_KEY);
  if (!apiKey.success) {
    console.error("Falta SM_API_KEY (empieza con sm_) en .env.local");
    process.exit(1);
  }
  const db = scriptDb();
  const log = integrationLogger(db);
  const client = createSmClient({
    apiKey: apiKey.data,
    baseUrl: process.env.SM_API_BASE_URL || undefined,
    log,
  });

  try {
    if (command === "stock") {
      console.log(await syncStock({ db, client, log }));
    } else if (command === "products") {
      const images = args.images ? BY_REFERENCE : undefined;
      console.log(
        await syncProducts({ db, client, log, images }, args.full ? "full" : "incremental"),
      );
    } else if (command === "quote") {
      if (!args.cp) throw new Error("Uso: pnpm sm:sync quote --cp 1824 [--sku X --qty 1]");
      const items = args.sku ? [{ sku: args.sku, cantidad: Number(args.qty) }] : [];
      const data = await client.quote(buildQuoteRequest({ cp: args.cp, items }));
      console.log(mapQuote(args.cp, data, "checkout"));
    } else if (command === "free-shipping") {
      const quote = createQuoter(client);
      const r = await recalcFreeShipping(db, (cp) => quote({ cp, items: [] }, "cart"), {
        dryRun: args["dry-run"],
      });
      console.log({ ...r, saved: !args["dry-run"] });
    } else if (command === "warm-images") {
      const { widths, concurrency, timeoutMs } = config.imageWarm;
      const urls = warmImageUrls(args.site, await listPublished(db), widths);
      const times: number[] = [];
      const r = await warmImages(
        urls,
        async (url) => {
          const t = Date.now();
          const res = await fetch(url, {
            headers: { Accept: "image/avif,image/webp,*/*" },
            signal: AbortSignal.timeout(timeoutMs),
          });
          await res.arrayBuffer();
          times.push(Date.now() - t);
          return res.ok;
        },
        { concurrency },
      );
      times.sort((a, b) => a - b);
      const p = (q: number) => times[Math.floor((times.length - 1) * q)];
      console.log({ ...r, p50ms: p(0.5), p90ms: p(0.9), maxMs: p(1) });
    } else if (command === "provinces") {
      console.log((await client.provinces()).items);
    } else {
      throw new Error(`Comando desconocido: ${command}`);
    }
    console.log("Cupo:", client.rateState());
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
