import { expect, test, type BrowserContext } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import { createOrder } from "../../src/lib/orders/create";
import { createPrisma } from "../../src/lib/prisma";
import { E2E_AUTH } from "./fakes";

/**
 * Panel · Pedidos: el operador verifica una transferencia y el pedido se despacha a SM (falso).
 * Los pedidos usan emails @tesera.test: el globalSetup los borra.
 */

const COOKIE = "authjs.session-token";
const OPERATOR = "eric-e2e@tesera.test";

async function login(context: BrowserContext, email: string) {
  const value = await encode({
    token: { email, name: "E2E", sub: email },
    secret: E2E_AUTH.secret,
    salt: COOKIE,
  });
  await context.addCookies([
    { name: COOKIE, value, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
  ]);
}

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

test("el operador marca pagada una transferencia y se despacha a SM", async ({ page, context }) => {
  test.slow(); // en `pnpm dev` la primera visita compila las páginas del panel
  const gel = await db.product.findUniqueOrThrow({ where: { slug: "gel-base-agua" } });
  const order = await createOrder(db, {
    cart: { lines: [{ id: gel.id, qty: 1 }] },
    zone: { zone: "INTERIOR", cp: "7600" },
    form: {
      name: "Prueba Panel",
      email: `e2e-panel-${Date.now()}@tesera.test`,
      phone: "2235550000",
      locality: "Mar del Plata",
      province: "Buenos Aires",
      street: "Colón",
      number: "1234",
    },
    method: "TRANSFER",
    shippingCode: "ca-cp-dom",
    quote: {
      quoteId: "q_e2e_panel",
      options: [
        { code: "ca-cp-dom", label: "Dom", toAgency: false, price: 11_200, minDays: 3, maxDays: 6 },
      ],
    },
  });
  const card = (section: RegExp) =>
    page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: section }) })
      .locator("article")
      .filter({ hasText: order.code });

  await login(context, OPERATOR);
  page.on("dialog", (d) => d.accept());
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/panel\/hoy$/);
  // El operador no ve el catálogo.
  await expect(page.getByRole("link", { name: /Catálogo/ })).toHaveCount(0);

  await card(/Transferencias a verificar/)
    .getByRole("button", { name: "Marcar pagado" })
    .click();
  await expect(page.getByRole("status")).toHaveText(/^Pagado/);
  await expect(page.getByRole("heading", { name: /Para entregar/ })).toHaveCount(0);

  const saved = await db.order.findUniqueOrThrow({ where: { id: order.id } });
  expect(["PAID", "FULFILLING"]).toContain(saved.status);

  // Detalle del pedido en el panel y seguimiento del cliente.
  await page.goto(`/panel/pedidos?q=${order.code}`);
  await page.getByRole("link", { name: new RegExp(order.code) }).click();
  await expect(page.getByRole("heading", { name: order.code })).toBeVisible();
  await expect(page.getByText("Ganancia estimada")).toHaveCount(0); // solo OWNER

  await page.goto(`/pedido/${order.code}?t=${saved.trackingToken}`);
  await expect(page.getByText("Pagado").first()).toBeVisible();

  // Sin permiso de OWNER, el catálogo no existe.
  await page.goto("/panel/catalogo");
  await expect(page.getByPlaceholder("Buscar por nombre o SKU")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ventas" })).toHaveCount(0);
  await page.goto("/panel/ventas");
  await expect(page.getByText("Liquidación")).toHaveCount(0);
});
