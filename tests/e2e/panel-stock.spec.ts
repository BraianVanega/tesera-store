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
  const sale = page.locator("li").filter({ hasText: note });
  await expect(sale).toContainText("1 × Body de tul");
  page.on("dialog", (d) => d.accept());
  await sale.getByRole("button", { name: "Anular" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Venta anulada: las unidades volvieron al stock.",
  );
  await expect(page.locator("li").filter({ hasText: note })).toHaveCount(0);
  expect(
    (await db.localStock.findUniqueOrThrow({ where: { productId: product.id } })).quantity,
  ).toBe(before);
});
