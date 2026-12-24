import { expect, test, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";
import type { PrismaClient } from "@prisma/client";
import { createPrisma } from "../../src/lib/prisma";
import { E2E_AUTH } from "./fakes";

/**
 * Panel · Catálogo (Fase 5.5). Sin Google: la sesión es la misma cookie JWT que emite Auth.js,
 * firmada con el AUTH_SECRET de prueba del webServer (playwright.config.ts).
 */

const COOKIE = "authjs.session-token";
const OWNER = "brai-e2e@tesera.test";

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
    where: { email: OWNER },
    create: { email: OWNER, role: "OWNER" },
    update: { role: "OWNER" },
  });
});
test.afterAll(async () => {
  await db.$disconnect();
});

test("sin sesión, el panel manda al login", async ({ page }) => {
  await page.goto("/panel/catalogo");
  await expect(page).toHaveURL(/\/panel\/entrar$/);
  await expect(page.getByRole("button", { name: "Entrar con Google" })).toBeVisible();
});

test("una sesión de alguien sin acceso no ve nada del catálogo", async ({ page, context }) => {
  await login(context, "intruso@tesera.test");
  await page.goto("/panel/catalogo");
  // 404 "blando" por el prerender parcial (igual que /pedido): no se muestra ningún dato.
  await expect(page.getByText(/could not be found|no encontramos/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: "catálogo" })).toHaveCount(0);
  await expect(page.getByPlaceholder("Buscar por nombre o SKU")).toHaveCount(0);
});

test("OWNER publica un borrador con precio fijo y la tienda lo muestra", async ({
  page,
  context,
}, testInfo) => {
  test.slow(); // en `pnpm dev` la primera visita compila la ficha del panel
  const slug = `e2e-panel-${testInfo.project.name}-${Date.now()}`;
  const name = `RABBIT E2E ${testInfo.project.name.toUpperCase()} ${Date.now()}`;
  await db.product.create({
    data: {
      slug,
      name,
      price: 13_125,
      category: "sin-categoria",
      offers: {
        create: {
          supplier: "SM",
          supplierSku: `E2E-${Date.now()}`,
          mode: "DROPSHIP",
          cost: 10_000,
          stock: 10,
          stockState: "disponible",
          syncedAt: new Date(),
        },
      },
    },
  });

  await login(context, OWNER);
  await page.goto(`/panel/catalogo?q=${encodeURIComponent(name)}`);
  await expect(page.getByText("1 producto")).toBeVisible();
  await expect(page.getByText(/sugerida: Vibradores/)).toBeVisible();
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(/\/panel\/catalogo\/[^/?]+$/);

  // Precio en vivo: costo 10.000 + 25 % + 5 % de MP = 13.125, redondeado al …90.
  // Next 16 deja la lista montada (oculta): se busca el campo de la ficha por su name.
  const editor = page.locator("form").filter({ has: page.locator('input[name="id"]') });
  await editor.locator('select[name="category"]').selectOption("vibradores");
  await expect(editor.getByText("$ 13.090")).toBeVisible();

  // Por debajo del mínimo no deja guardar.
  await editor.getByText("Precio fijo").click();
  await editor.getByLabel("Precio de lista").fill("9000");
  await expect(editor.getByText(/perdés plata/)).toBeVisible();
  await expect(editor.getByRole("button", { name: "Guardar" })).toBeDisabled();

  await editor.getByLabel("Precio de lista").fill("12990");
  await editor.getByLabel("Publicado en la tienda").check();
  await editor.getByRole("button", { name: "Guardar" }).click();
  await expect(editor.getByText(/Guardado\. Precio: \$\s12\.990/)).toBeVisible();

  // Guardar otra vez sin tocar nada no vuelve a los valores con los que se abrió la ficha.
  await expect(editor.getByLabel("Precio de lista")).toHaveValue("12990");
  await expect(editor.getByLabel("Publicado en la tienda")).toBeChecked();
  await editor.getByRole("button", { name: "Guardar" }).click();
  await expect(editor.getByRole("button", { name: "Guardar" })).toBeEnabled();
  await expect(editor.getByText(/Guardado\. Precio: \$\s12\.990/)).toBeVisible();
  await expect
    .poll(async () => (await db.product.findUniqueOrThrow({ where: { slug } })).price)
    .toBe(12_990);
  expect((await db.product.findUniqueOrThrow({ where: { slug } })).published).toBe(true);

  await page.goto(`/producto/${slug}`);
  await expect(page.getByText("$ 12.990").first()).toBeVisible();
  // Solo el producto de ESTE test: los workers corren en paralelo.
  await db.product.delete({ where: { slug } });
});

test("OWNER cambia precios en la tabla y ve el margen nuevo antes de guardar", async ({
  page,
  context,
}, testInfo) => {
  const slug = `e2e-precios-${testInfo.project.name}-${Date.now()}`;
  const name = `GEL TABLA E2E ${testInfo.project.name.toUpperCase()} ${Date.now()}`;
  await db.product.create({
    data: {
      slug,
      name,
      price: 15_750, // 10.000 × 1,5 × 1,05
      category: "lubricantes",
      offers: {
        create: {
          supplier: "SM",
          supplierSku: `PT-${Date.now()}`,
          mode: "DROPSHIP",
          cost: 10_000,
          stock: 10,
          stockState: "disponible",
          syncedAt: new Date(),
        },
      },
    },
  });

  await login(context, OWNER);
  await page.goto(`/panel/catalogo/precios?q=${encodeURIComponent(name)}`);
  const row = page.getByRole("row", { name: new RegExp(name) });
  // Margen actual: 15.750 × 0,95 = 14.963 → 49,6 % y $ 4.963 con tarjeta.
  await expect(row.locator("td").nth(3)).toContainText("49,6 %");
  await expect(row.locator("td").nth(3)).toContainText("$ 4.963");

  const input = row.getByRole("textbox", { name: /Precio nuevo de/ });
  // Por debajo del mínimo no deja guardar.
  await input.fill("9000");
  await expect(row.getByText(/Mínimo/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Guardar/ })).toBeDisabled();

  // 18.990 × 0,95 = 18.041 → 80,4 % y $ 8.041, antes de guardar.
  await input.fill("18990");
  await expect(row.locator("td").nth(4)).toContainText("80,4 %");
  await expect(row.locator("td").nth(4)).toContainText("$ 8.041");
  await page.getByRole("button", { name: "Guardar 1 precio" }).click();
  await expect(page.getByText("Listo: 1 precio guardado.")).toBeVisible();
  await expect(row.locator("td").nth(1)).toContainText("$ 18.990");
  await expect(input).toHaveValue("");
  expect(await db.product.findUniqueOrThrow({ where: { slug } })).toMatchObject({
    price: 18_990,
    fixedPrice: 18_990,
  });
  await db.product.delete({ where: { slug } });
});

test("OWNER arma un combo, lo publica y la tienda lo vende como un producto", async ({
  page,
  context,
}, testInfo) => {
  test.slow();
  const name = `Combo E2E ${testInfo.project.name} ${Date.now()}`;
  await login(context, OWNER);
  await page.goto("/panel/catalogo");
  await page.getByRole("link", { name: "+ Nuevo combo" }).click();
  await page.getByLabel("Nombre en la tienda").fill(name);
  await page.getByLabel("Productos del combo").fill("DEMO-999 1");
  await page.getByRole("button", { name: "Crear combo" }).click();
  await expect(page.getByText("No están en SM: DEMO-999.")).toBeVisible();
  await expect(page.getByLabel("Nombre en la tienda")).toHaveValue(name); // no se pierde lo escrito

  await page.getByLabel("Productos del combo").fill("demo-001 1\nDEMO-003 x2");
  await page.getByRole("button", { name: "Crear combo" }).click();
  // Navegación del lado del cliente (redirect de la action): se espera la ficha, no un "load".
  await expect(page.getByRole("heading", { name: "productos del combo" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("Costo SM (suma)")).toBeVisible();
  await expect(page.getByText("COMBO", { exact: true })).toBeVisible();

  const editor = page.locator("form").filter({ has: page.getByLabel("Publicado en la tienda") });
  await editor.getByLabel("Publicado en la tienda").check();
  await editor.getByRole("button", { name: "Guardar" }).click();
  await expect(editor.getByText(/Guardado\. Precio:/)).toBeVisible();

  const combo = await db.product.findFirstOrThrow({ where: { name } });
  expect(combo.published).toBe(true);
  await page.goto(`/producto/${combo.slug}`);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByRole("button", { name: /agregar/i }).first()).toBeEnabled();
  await db.product.delete({ where: { id: combo.id } });
});

test("OWNER ve Ventas y Stock; sin operador no hay fila de su %", async ({ page, context }) => {
  test.slow();
  await login(context, OWNER);
  await page.goto("/panel/ventas");
  await expect(page.getByRole("heading", { name: "ventas", exact: true })).toBeVisible();
  await expect(page.getByText(/^Eric \(\d+ %\)$/)).toHaveCount(0); // operatorProfitSharePct = 0
  await expect(page.getByText("Para vos")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ventas manuales (stock propio)" })).toBeVisible();
  await page.getByRole("link", { name: "Stock" }).click();
  await expect(page.getByRole("heading", { name: "stock" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Últ. compra" })).toBeVisible(); // OWNER ve costos
});

test("OWNER carga un gasto del mes y la liquidación lo descuenta", async ({
  page,
  context,
}, info) => {
  test.slow();
  const note = `e2e ${info.project.name} ${Date.now()}`;
  await login(context, OWNER);
  await page.goto("/panel/costos");
  await expect(page.getByRole("heading", { name: "costos" })).toBeVisible();
  const add = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Agregar gasto" }) });
  await add.getByLabel("Tipo").selectOption("PACKAGING");
  await add.getByLabel("Monto").fill("1.234");
  await add.getByPlaceholder("Detalle (opcional)").fill(note);
  await add.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByRole("status")).toHaveText("Gasto agregado.");

  await page.getByRole("link", { name: "Ver ventas" }).click();
  await expect(page.getByText(`Packaging · ${note}`)).toBeVisible();

  await page.goto("/panel/costos");
  const row = page.locator("div.flex-col").filter({ hasText: note });
  await row.getByRole("button", { name: "Borrar" }).click();
  await expect(page.getByRole("status")).toHaveText("Gasto borrado.");
  await expect(page.getByText(note)).toHaveCount(0);
});
