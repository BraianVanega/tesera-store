import { expect, test } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import { createPrisma } from "../../src/lib/prisma";
import { E2E_AUTH } from "./fakes";

/** Panel · Stock (lista): Eric (OPERATOR) carga una entrada y corrige un conteo; el dueño vende. */

const COOKIE = "authjs.session-token";
const OPERATOR = "eric-stock-e2e@tesera.test";

// Las dos pruebas tocan el stock del mismo producto: una después de la otra.
test.describe.configure({ mode: "serial" });

let db: PrismaClient;
test.beforeAll(async () => {
  db = createPrisma(process.env.DATABASE_URL!);
  await db.user.upsert({
    where: { email: OPERATOR },
    create: { email: OPERATOR, role: "OPERATOR" },
    update: { role: "OPERATOR" },
  });
});
test.afterAll(async () => {
  await db.$disconnect();
});

test("Eric suma una entrada y guarda un conteo", async ({ page, context }, info) => {
  test.slow();
  test.skip(info.project.name !== "desktop", "toca stock compartido: una sola vez por corrida");
  const product = await db.product.findUniqueOrThrow({
    where: { slug: "body-de-tul" },
    include: { localStock: true },
  });
  const before = product.localStock?.quantity ?? 0;
  const value = await encode({
    token: { email: OPERATOR, name: "E2E", sub: OPERATOR },
    secret: E2E_AUTH.secret,
    salt: COOKIE,
  });
  await context.addCookies([
    { name: COOKIE, value, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
  ]);

  await page.goto("/panel/stock?q=body");
  await expect(page.getByRole("columnheader", { name: "Últ. compra" })).toHaveCount(0); // sin costos
  await page.getByRole("link", { name: "Body de tul", exact: true }).click();
  const card = page.locator("#acciones");
  await card.getByText("Entrada").click();
  await expect(card.getByLabel(/Costo por unidad/)).toHaveCount(0); // Eric no ve costos
  await card.getByLabel("Unidades que llegaron").fill("3");
  await card.getByRole("button", { name: "Sumar al stock" }).click();
  await expect(page.getByRole("status")).toHaveText(`Listo: quedan ${before + 3}.`);

  const again = page.locator("#acciones"); // vuelve con el producto abierto
  await again.getByText("Contar").click();
  await again.getByLabel("Cuántas hay en mano").fill(String(before));
  await again.getByPlaceholder(/Motivo/).fill("conteo e2e");
  await again.getByRole("button", { name: "Guardar conteo" }).click();
  await expect(page.getByRole("status")).toHaveText(`Listo: quedan ${before}.`);
  expect(
    (await db.localStock.findUniqueOrThrow({ where: { productId: product.id } })).quantity,
  ).toBe(before);
});

test("el dueño registra una venta manual y la anula desde Ventas", async ({
  page,
  context,
}, info) => {
  test.slow();
  test.skip(info.project.name !== "desktop", "toca stock compartido: una sola vez por corrida");
  const OWNER = "brai-stock-e2e@tesera.test";
  await db.user.upsert({
    where: { email: OWNER },
    create: { email: OWNER, role: "OWNER" },
    update: { role: "OWNER" },
  });
  const product = await db.product.findUniqueOrThrow({
    where: { slug: "body-de-tul" },
    include: { localStock: true },
  });
  const before = product.localStock?.quantity ?? 0;
  expect(before).toBeGreaterThan(0);
  const value = await encode({
    token: { email: OWNER, name: "E2E", sub: OWNER },
    secret: E2E_AUTH.secret,
    salt: COOKIE,
  });
  await context.addCookies([
    { name: COOKIE, value, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
  ]);
  const note = `e2e ${Date.now()}`;

  await page.goto("/panel/stock?q=body");
  await expect(page.getByRole("columnheader", { name: "Últ. compra" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Costo lista SM" })).toBeVisible();
  await page.getByRole("link", { name: "Body de tul", exact: true }).click();
  const card = page.locator("#acciones"); // la venta ya viene abierta
  await card.getByLabel("Unidades vendidas").fill("1");
  await card.getByLabel("Cobrado por unidad").fill("20.000");
  await card.getByPlaceholder("Nota (opcional, sin nombres ni teléfonos)").fill(note);
  await card.getByRole("button", { name: "Registrar venta" }).click();
  await expect(page.getByRole("status")).toHaveText(`Venta registrada: quedan ${before - 1}.`);

  await page.goto("/panel/ventas");
  const sales = page.getByRole("table", { name: "Ventas manuales del mes" });
  const sale = sales.locator("tr").filter({ hasText: note });
  await expect(sale).toContainText("1 × Body de tul");
  await sale.getByRole("link", { name: "Consumidor final" }).click();
  const detail = page.locator("#venta");
  await expect(detail).toContainText("1 × Body de tul");
  await detail.getByRole("button", { name: "Anular venta" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Venta anulada: las unidades volvieron al stock.",
  );
  await expect(page.locator("tr").filter({ hasText: note })).toHaveCount(0);
  expect(
    (await db.localStock.findUniqueOrThrow({ where: { productId: product.id } })).quantity,
  ).toBe(before);
});

test("el dueño vende dos productos a un cliente nuevo desde Ventas y la anula", async ({
  page,
  context,
}, info) => {
  test.slow();
  test.skip(info.project.name !== "desktop", "toca stock compartido: una sola vez por corrida");
  const OWNER = "brai-stock-e2e@tesera.test";
  await db.user.upsert({
    where: { email: OWNER },
    create: { email: OWNER, role: "OWNER" },
    update: { role: "OWNER" },
  });
  const slugs = ["bala-vibradora-mini", "gel-base-agua"]; // en orden de slug
  const stockOf = async () =>
    (
      await db.product.findMany({
        where: { slug: { in: slugs } },
        orderBy: { slug: "asc" },
        include: { localStock: true },
      })
    ).map((p) => p.localStock?.quantity ?? 0);
  const before = await stockOf();
  expect(Math.min(...before)).toBeGreaterThan(0);
  const value = await encode({
    token: { email: OWNER, name: "E2E", sub: OWNER },
    secret: E2E_AUTH.secret,
    salt: COOKIE,
  });
  await context.addCookies([
    { name: COOKIE, value, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
  ]);
  const client = `Cliente e2e ${Date.now()}`;

  await page.goto("/panel/ventas");
  const nueva = page.locator("details").filter({ has: page.getByText("Nueva venta") });
  if ((await nueva.getAttribute("open")) === null) await nueva.locator("summary").click();
  const productSelects = nueva.locator('select[name="productId"]');
  await productSelects.first().selectOption({ label: `Gel base agua · quedan ${before[1]}` });
  await nueva.getByLabel("Cobrado por unidad").fill("10.000");
  await nueva.getByRole("button", { name: "+ Agregar producto" }).click();
  await productSelects.nth(1).selectOption({ label: `Bala vibradora Mini · quedan ${before[0]}` });
  await nueva.getByLabel("Unidades").nth(1).fill("1");
  await nueva.getByLabel("Cobrado por unidad").nth(1).fill("20000");
  await nueva.locator('select[name="client"]').selectOption("new");
  await nueva.getByLabel("Nombre o apodo").fill(client);
  await nueva.getByLabel("Envío cobrado").fill("3.500");
  await expect(nueva).toContainText(/\$\s33\.500/);
  await nueva.getByRole("button", { name: "Registrar venta" }).click();
  await expect(page.getByRole("status")).toHaveText("Venta registrada: 2 unidades.");
  expect(await stockOf()).toEqual(before.map((q) => q - 1));

  const sale = page
    .getByRole("table", { name: "Ventas manuales del mes" })
    .locator("tr")
    .filter({ hasText: client });
  await expect(sale).toContainText("1 × Gel base agua");
  await expect(sale).toContainText("1 × Bala vibradora Mini");
  await expect(sale).toContainText(/\$\s33\.500/);
  await sale.getByRole("link", { name: client }).click();
  const detail = page.locator("#venta");
  await expect(detail).toContainText("Envío cobrado");
  await detail.getByRole("button", { name: "Anular venta" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Venta anulada: las unidades volvieron al stock.",
  );
  expect(await stockOf()).toEqual(before);
  await db.manualClient.deleteMany({ where: { name: client } });
});
