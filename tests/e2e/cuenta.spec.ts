import { expect, test } from "@playwright/test";

/**
 * Club Tésera (Brai, 11/12: 10 % OFF en la primera compra solo por transferencia y con el email
 * verificado): crear cuenta, compra con MP falso a precio de lista, historial, volver a pedir, datos guardados, modo discreto guardado en la cuenta, salir y
 * entrar. Emails @tesera.test (el globalSetup los borra).
 */

test("club: cuenta, compra, historial, volver a pedir y datos guardados", async ({
  page,
  context,
}) => {
  const base = test.info().project.use.baseURL!;
  const email = `club-${Date.now()}@tesera.test`;
  await context.addCookies([{ name: "tsr_zona", value: "INTERIOR:7600", url: base }]);

  await page.goto("/cuenta/crear");
  await expect(page).toHaveTitle("Mi cuenta");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByRole("main").getByText(/10% OFF en tu primera compra/)).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("corta");
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page.getByText("Usá al menos 8 caracteres.")).toBeVisible();
  await expect(page.getByLabel("Contraseña")).toHaveAttribute("autocomplete", "new-password");
  await page.getByLabel("Contraseña").fill("una-clave-larga");
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page).toHaveURL(/\/cuenta$/);
  await expect(page.getByText(/Confirmá tu email/)).toBeVisible();

  // Email sin confirmar: sin bienvenida, mismo precio con transferencia o MP.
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
  await expect(mp).toContainText("$ 55.803"); // 42.500 + 13.303
  await expect(page.getByRole("radio", { name: /Transferencia/ })).toContainText("$ 55.803");
  await expect(page.getByRole("main").getByText("Unite al Club Tésera")).toHaveCount(0);
  await mp.click();
  await page.getByRole("button", { name: "Confirmar y pagar con Mercado Pago" }).click();
  await expect(page).toHaveTitle("MP falso");
  await page.getByRole("button", { name: "Pagar" }).click();
  await expect(page).toHaveURL(/\/pedido\/TS-/);

  // Historial y volver a pedir.
  await page.goto("/cuenta");
  await expect(page.getByText(/^TS-/)).toHaveCount(1);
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

test("modo discreto guardado en la cuenta: se prende al entrar desde otro dispositivo", async ({
  page,
  browser,
}) => {
  const email = `discreto-${Date.now()}@tesera.test`;
  await page.goto("/cuenta/crear");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("una-clave-larga");
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page).toHaveURL(/\/cuenta$/);

  const html = page.locator("html");
  await page.getByRole("switch", { name: "Modo discreto apagado" }).click();
  await expect(html).toHaveAttribute("data-theme", "discreto");
  await expect(page.getByRole("switch", { name: "Modo discreto prendido" })).toBeVisible();

  // "Otro dispositivo": contexto nuevo, sin la cookie del modo discreto.
  const other = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    storageState: test.info().project.use.storageState,
  });
  const p2 = await other.newPage();
  await p2.goto("/cuenta/entrar");
  await expect(p2.locator("html")).not.toHaveAttribute("data-theme", "discreto");
  await p2.getByLabel("Email").fill(email);
  await p2.getByLabel("Contraseña").fill("una-clave-larga");
  await p2.getByRole("button", { name: "Entrar" }).click();
  await expect(p2).toHaveURL(/\/cuenta$/);
  await expect(p2.locator("html")).toHaveAttribute("data-theme", "discreto");

  // Apagarlo allá también lo apaga en la cuenta.
  await p2.getByRole("switch", { name: "Modo discreto prendido" }).click();
  await expect(p2.locator("html")).not.toHaveAttribute("data-theme", "discreto");
  await other.close();
});

test("avisame cuando vuelva: sin cuenta pide entrar y vuelve a la ficha", async ({ page }) => {
  await page.goto("/producto/body-de-tul");
  await page.getByRole("button", { name: "Avisame cuando vuelva" }).click();
  await expect(page).toHaveURL(/\/cuenta\/entrar\?next=%2Fproducto%2Fbody-de-tul$/);
});

test("datos de entrega: CP completo del autocompletado, error visible y provincia por la letra", async ({
  page,
}) => {
  const email = `cp-${Date.now()}@tesera.test`;
  await page.goto("/cuenta/crear");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("una-clave-larga");
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page).toHaveURL(/\/cuenta$/);

  // CP inválido: aviso arriba, campo marcado y con el foco.
  const cp = page.locator('input[name="postalCode"]');
  await cp.fill("76");
  await page.getByRole("button", { name: "Guardar datos" }).click();
  await expect(page.getByText("Revisá los datos marcados.")).toBeVisible();
  await expect(cp).toHaveAttribute("aria-invalid", "true");
  await expect(cp).toBeFocused();

  // Lo que autocompleta Chrome ("B7602XAB") se acepta; sin provincia elegida, sale de la "B".
  await cp.fill("B7602XAB");
  await cp.blur();
  await expect(page.getByLabel("Provincia")).toHaveValue(/\d+/);
  await page.getByLabel("Provincia").selectOption("");
  await page.getByRole("button", { name: "Guardar datos" }).click();
  await expect(page.getByText("Guardamos tus datos.")).toBeVisible();
  await page.reload();
  await expect(cp).toHaveValue("7602");
  await expect(page.getByLabel("Provincia").locator("option:checked")).toHaveText("Buenos Aires");
});
