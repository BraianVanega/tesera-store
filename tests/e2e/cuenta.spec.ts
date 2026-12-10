import { expect, test } from "@playwright/test";
import { createPrisma } from "../../src/lib/prisma";

/**
 * Club Tésera: crear cuenta, confirmar el email, primera compra con la bienvenida (MP falso),
 * historial, volver a pedir, datos guardados, salir y entrar. Emails @tesera.test (el globalSetup
 * los borra). La confirmación del email se simula en la base: en el e2e no se mandan emails.
 */

test("club: cuenta, bienvenida en la primera compra, historial y datos guardados", async ({
  page,
  context,
}) => {
  const base = test.info().project.use.baseURL!;
  const email = `club-${Date.now()}@tesera.test`;
  await context.addCookies([{ name: "tsr_zona", value: "INTERIOR:7600", url: base }]);

  await page.goto("/cuenta/crear");
  await expect(page).toHaveTitle("Mi cuenta");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("corta");
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page.getByText("Usá al menos 8 caracteres.")).toBeVisible();
  await expect(page.getByLabel("Contraseña")).toHaveAttribute("autocomplete", "new-password");
  await page.getByLabel("Contraseña").fill("una-clave-larga");
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page).toHaveURL(/\/cuenta$/);
  await expect(page.getByText(/Confirmá tu email para activar la bienvenida/)).toBeVisible();

  const db = createPrisma(process.env.DATABASE_URL!);
  try {
    await db.customer.update({ where: { email }, data: { emailVerifiedAt: new Date() } });
  } finally {
    await db.$disconnect();
  }
  await page.reload();
  await expect(page.getByText(/Tenés la bienvenida disponible/)).toBeVisible();

  // Primera compra con Mercado Pago: 10 % OFF de bienvenida.
  await page.goto("/producto/vibrador-nocturno");
  await page.getByRole("button", { name: "agregar al carrito" }).click();
  await expect(page.getByText("Listo, está en tu pedido.")).toBeVisible();
  await page.goto("/carrito");
  await page.getByRole("link", { name: "Continuar con tus datos" }).click();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByLabel("Nombre y apellido").fill("Club E2E");
  await page.getByLabel("Teléfono").fill(`223${String(Date.now()).slice(-7)}`);
  await page.getByLabel("Localidad").fill("Mar del Plata");
  await page.getByLabel("Provincia").selectOption({ label: "Buenos Aires" });
  await page.getByLabel("Calle").fill("Colón");
  await page.getByRole("textbox", { name: /^Número/ }).fill("1234");
  await page.getByRole("button", { name: "Continuar al envío" }).click();
  await page.getByRole("radio", { name: /Correo a domicilio/ }).click();
  await page.getByRole("button", { name: "Continuar al pago" }).click();
  const mp = page.getByRole("radio", { name: /Mercado Pago/ });
  await expect(mp).toContainText("Bienvenida al Club Tésera: 10% OFF");
  await expect(mp).toContainText("$ 51.553"); // 42.500 − 4.250 + 13.303
  await mp.click();
  await expect(page.getByText("− $ 4.250").first()).toBeVisible();
  await page.getByRole("button", { name: "Confirmar y pagar con Mercado Pago" }).click();
  await expect(page).toHaveTitle("MP falso");
  await page.getByRole("button", { name: "Pagar" }).click();
  await expect(page).toHaveURL(/\/pedido\/TS-/);
  await expect(page.getByText("Bienvenida Club Tésera")).toBeVisible();

  // Historial y volver a pedir; la bienvenida ya se usó.
  await page.goto("/cuenta");
  await expect(page.getByText(/^TS-/)).toHaveCount(1);
  await expect(page.getByText(/Tenés la bienvenida disponible/)).toHaveCount(0);
  await page.getByRole("button", { name: "Volver a pedir" }).click();
  await expect(page).toHaveURL(/\/carrito$/);
  await expect(page.getByText("Vibrador Nocturno").first()).toBeVisible();

  // Datos guardados: el checkout viene completo.
  await page.getByRole("link", { name: "Continuar con tus datos" }).click();
  await expect(page.getByLabel("Nombre y apellido")).toHaveValue("Club E2E");
  await expect(page.getByLabel("Calle")).toHaveValue("Colón");

  // Salir y volver a entrar con la contraseña.
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Salir de mi cuenta" }).click();
  await page.goto("/cuenta");
  await expect(page).toHaveURL(/\/cuenta\/entrar$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("otra-clave");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("El email o la contraseña no coinciden.")).toBeVisible();
  await expect(page.getByLabel("Contraseña")).toHaveAttribute("autocomplete", "current-password");
  await page.getByLabel("Contraseña").fill("una-clave-larga");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/cuenta$/);
});

test("avisame cuando vuelva: sin cuenta pide entrar y vuelve a la ficha", async ({ page }) => {
  await page.goto("/producto/body-de-tul");
  await page.getByRole("button", { name: "Avisame cuando vuelva" }).click();
  await expect(page).toHaveURL(/\/cuenta\/entrar\?next=%2Fproducto%2Fbody-de-tul$/);
});
