import { expect, test } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import { createPrisma } from "../../src/lib/prisma";
import { E2E_AUTH } from "./fakes";

/** Panel · Stock: Eric (OPERATOR) carga una entrada y corrige un conteo. */

const COOKIE = "authjs.session-token";
const OPERATOR = "eric-stock-e2e@tesera.test";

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
  const card = page.locator("li").filter({ has: page.getByText("Body de tul", { exact: true }) });
  await card.getByText("Entrada").click();
  await expect(card.getByLabel(/Costo por unidad/)).toHaveCount(0); // Eric no ve costos
  await card.getByLabel("Unidades que llegaron").fill("3");
  await card.getByRole("button", { name: "Sumar al stock" }).click();
  await expect(page.getByRole("status")).toHaveText(`Listo: quedan ${before + 3}.`);

  const again = page.locator("li").filter({ has: page.getByText("Body de tul", { exact: true }) });
  await again.getByText("Contar").click();
  await again.getByLabel("Cuántas hay en mano").fill(String(before));
  await again.getByPlaceholder(/Motivo/).fill("conteo e2e");
  await again.getByRole("button", { name: "Guardar conteo" }).click();
  await expect(page.getByRole("status")).toHaveText(`Listo: quedan ${before}.`);
  expect(
    (await db.localStock.findUniqueOrThrow({ where: { productId: product.id } })).quantity,
  ).toBe(before);
});
