/**
 * Curado del catálogo: publicar, cambiar márgenes y recalcular precios. Usa .env.local.
 *
 *   pnpm catalog:curate publish --file seleccion.tsv [--images] [--dry-run]
 *       Cada línea: SKU<tab>categoría[<tab>margen]. Pone categoría, margen y precio, y publica.
 *       --images: baja las fotos de SM SOLO de esos productos (necesita BLOB_READ_WRITE_TOKEN).
 *   pnpm catalog:curate set --sku ABC [--price 8990|auto] [--margin 40|default] [--category anal]
 *                           [--publish|--unpublish]
 *       Cambia un producto. --price fija el precio de lista (gana sobre el margen y reprice no lo
 *       pisa; no acepta menos que costo + comisión de MP); --price auto vuelve al cálculo por margen.
 *   pnpm catalog:curate reprice [--dry-run]
 *       Recalcula todos los precios (después de cambiar márgenes en config.listPrice).
 *
 * Precio = costo de SM × (1 + margen) × 1,05. Margen: el del producto, si no el de la categoría,
 * si no el general (tabla PricingRule, editable en /panel/catalogo/margenes). La tienda refresca
 * su cache en minutos.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { isCategory } from "../src/lib/catalog/categories";
import {
  effectiveMarginPct,
  isConsumableCategory,
  minFixedPrice,
  parseFixedPrice,
  parseMargin,
  parseSelection,
  priceFor,
  referenceCost,
} from "../src/lib/catalog/curate";
import { upsertSmProduct } from "../src/lib/catalog/upsert";
import { loadRules } from "../src/lib/panel/catalog";
import { createSmClient } from "../src/lib/sm/client";
import { integrationLogger } from "../src/lib/sm/log";
import { downloadImage, uploadPublicImage } from "../src/lib/storage/blob";
import { scriptDb } from "./lib/db";

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    file: { type: "string" },
    sku: { type: "string" },
    margin: { type: "string" },
    price: { type: "string" },
    category: { type: "string" },
    publish: { type: "boolean", default: false },
    unpublish: { type: "boolean", default: false },
    images: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
  },
});

const db = scriptDb();
const dry = args["dry-run"];
const money = (n: number) => `$ ${n.toLocaleString("es-AR")}`;

async function productBySku(sku: string) {
  const offer = await db.supplierOffer.findFirst({
    where: { supplier: "SM", supplierSku: sku },
    select: { productId: true },
  });
  if (!offer) return null;
  return db.product.findUnique({
    where: { id: offer.productId },
    include: { offers: { where: { supplier: "SM" }, select: { cost: true } } },
  });
}

async function publish() {
  if (!args.file) throw new Error("Uso: pnpm catalog:curate publish --file seleccion.tsv");
  const { lines, errors } = parseSelection(readFileSync(args.file, "utf8"));
  if (errors.length) throw new Error(`La selección tiene errores:\n${errors.join("\n")}`);
  const rules = await loadRules(db);

  const missing: string[] = [];
  const published: string[] = [];
  for (const l of lines) {
    const p = await productBySku(l.sku);
    if (!p) {
      missing.push(l.sku);
      continue;
    }
    const price = priceFor(
      { offers: p.offers, category: l.category, marginPct: l.marginPct, fixedPrice: p.fixedPrice },
      rules,
    );
    if (price == null) {
      missing.push(l.sku);
      continue;
    }
    console.log(
      `${l.sku.padEnd(16)} ${l.category.padEnd(13)} ${money(price).padStart(11)}  ${p.name}`,
    );
    if (!dry) {
      await db.product.update({
        where: { id: p.id },
        data: {
          category: l.category,
          marginPct: l.marginPct,
          isConsumable: isConsumableCategory(l.category),
          price,
          pricedCost: referenceCost(p.offers),
          published: true,
        },
      });
    }
    published.push(l.sku);
  }
  console.log(
    `\n${dry ? "[dry-run] " : ""}Publicados: ${published.length}. No encontrados: ${missing.length}${missing.length ? ` (${missing.join(", ")})` : ""}`,
  );
  if (args.images && !dry) await downloadImages(new Set(published));
}

/** Baja las fotos de SM solo de los SKUs indicados (recorre /products, ~10 requests). */
async function downloadImages(skus: Set<string>) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("Falta BLOB_READ_WRITE_TOKEN en .env.local para --images");
  const apiKey = z.string().startsWith("sm_").parse(process.env.SM_API_KEY);
  const log = integrationLogger(db);
  const client = createSmClient({ apiKey, baseUrl: process.env.SM_API_BASE_URL || undefined, log });
  const images = {
    download: downloadImage,
    upload: (path: string, body: ArrayBuffer, type: string) =>
      uploadPublicImage(path, body, type, token),
  };
  let stored = 0;
  let failed = 0;
  const now = new Date();
  for (let page = 1; ; page++) {
    const data = await client.productsPage(page);
    for (const p of data.items) {
      if (!skus.has(p.sku.trim())) continue;
      const r = await upsertSmProduct(db, p, { now, images });
      stored += r.images;
      failed += r.imageErrors;
    }
    if (!data.items.length || page >= data.totalPaginas) break;
  }
  console.log(`Fotos subidas: ${stored}. Con error: ${failed}.`);
}

async function set() {
  if (!args.sku) throw new Error("Uso: pnpm catalog:curate set --sku ABC [--margin 40|default] …");
  const p = await productBySku(args.sku);
  if (!p) throw new Error(`No hay un producto de SM con SKU ${args.sku}`);
  if (args.category && !isCategory(args.category))
    throw new Error(`Categoría desconocida: ${args.category}`);
  const marginPct = args.margin === undefined ? p.marginPct : parseMargin(args.margin);
  if (marginPct === undefined) throw new Error(`Margen inválido: ${args.margin}`);
  const category = args.category ?? p.category;
  const fixedPrice = args.price === undefined ? p.fixedPrice : parseFixedPrice(args.price);
  if (fixedPrice === undefined) throw new Error(`Precio inválido: ${args.price} (ej. 8990 o auto)`);
  const min = minFixedPrice(p.offers);
  if (fixedPrice != null && min != null && fixedPrice < min) {
    throw new Error(
      `${money(fixedPrice)} no cubre el costo + la comisión de MP: mínimo ${money(min)}`,
    );
  }
  const rules = await loadRules(db);
  const price = priceFor({ offers: p.offers, category, marginPct, fixedPrice }, rules) ?? p.price;
  const published = args.publish ? true : args.unpublish ? false : p.published;
  const real = effectiveMarginPct(price, p.offers);
  console.log(
    `${p.name}\n  categoría ${p.category} → ${category}` +
      ` · margen ${p.marginPct ?? "categoría"} → ${marginPct ?? "categoría"}` +
      ` · precio ${money(p.price)} → ${money(price)}${fixedPrice != null ? " (fijo)" : ""}` +
      ` · publicado ${p.published} → ${published}` +
      (real == null
        ? ""
        : `\n  ganancia sobre el costo, ya descontado MP: ${real} % (sin cargo de SM ni envío)`),
  );
  if (!dry) {
    await db.product.update({
      where: { id: p.id },
      data: {
        category,
        marginPct,
        fixedPrice,
        price,
        pricedCost: referenceCost(p.offers),
        published,
        isConsumable: isConsumableCategory(category),
      },
    });
  }
}

async function reprice() {
  const products = await db.product.findMany({
    where: { offers: { some: { supplier: "SM" } } },
    include: { offers: { where: { supplier: "SM" }, select: { cost: true } } },
  });
  const rules = await loadRules(db);
  let changed = 0;
  for (const p of products) {
    const price = priceFor(p, rules);
    if (price == null || price === p.price) continue;
    changed++;
    if (p.published)
      console.log(`${money(p.price).padStart(11)} → ${money(price).padStart(11)}  ${p.name}`);
    if (!dry) {
      await db.product.update({
        where: { id: p.id },
        data: { price, pricedCost: referenceCost(p.offers) },
      });
    }
  }
  console.log(
    `${dry ? "[dry-run] " : ""}Precios recalculados: ${changed} de ${products.length} (se listan los publicados).`,
  );
}

async function main() {
  const command = positionals[0];
  if (command === "publish") await publish();
  else if (command === "set") await set();
  else if (command === "reprice") await reprice();
  else throw new Error("Comandos: publish --file X | set --sku X … | reprice");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
