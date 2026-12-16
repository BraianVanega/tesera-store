import { expect, type Page, test } from "@playwright/test";

/**
 * Checkout y pagos (Fase 5) contra SM y Mercado Pago FALSOS (tests/e2e/fakes.ts).
 * Los pedidos usan emails @tesera.test: el globalSetup los borra.
 */

async function addToCart(page: Page, slug: string) {
  await page.goto(`/producto/${slug}`);
  await page.getByRole("button", { name: "agregar al carrito" }).click();
  await expect(page.getByText("Listo, está en tu pedido.")).toBeVisible();
}

async function fillData(page: Page, opts: { province?: string } = {}): Promise<string> {
  const email = `e2e-${Date.now()}@tesera.test`;
  await page.getByLabel("Nombre y apellido").fill("Prueba E2E");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Teléfono").fill(`223${String(Date.now()).slice(-7)}`);
  if (opts.province) {
    await page.getByLabel("Localidad").fill("Lanús");
    await page.getByLabel("Provincia").selectOption({ label: opts.province });
  }
  await page.getByLabel("Calle").fill("Colón");
  await page.getByRole("textbox", { name: /^Número/ }).fill("1234");
  return email;
}

async function goToCheckout(page: Page) {
  await page.goto("/carrito");
  await page.getByRole("link", { name: "Continuar con tus datos" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
}

test("Mar del Plata con transferencia: Correo cotizado, mismo precio que MP y datos para transferir", async ({
  page,
  context,
}) => {
  const base = test.info().project.use.baseURL!;
  await context.addCookies([{ name: "tsr_zona", value: "INTERIOR:7600", url: base }]);
  await addToCart(page, "gel-base-agua");
  // Compra mínima: con una sola unidad no se puede seguir, tampoco entrando directo al checkout.
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/carrito$/);
  await expect(page.getByText("Te faltan $ 8.100 para la compra mínima")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continuar con tus datos" })).toHaveCount(0);
  await page.getByRole("button", { name: "Agregar una unidad" }).click();
  await expect(page.getByRole("link", { name: "Continuar con tus datos" })).toBeVisible();
  await goToCheckout(page);
  await expect(page).toHaveTitle("Mi pedido");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  // Sin datos no avanza: el servidor valida y explica.
  await page.getByRole("button", { name: "Continuar al envío" }).click();
  await expect(page.getByText("Escribí tu nombre y apellido.")).toBeVisible();

  const email = await fillData(page, { province: "Buenos Aires" });
  await page.getByRole("button", { name: "Continuar al envío" }).click();
  await expect(page.getByRole("radio", { name: /Cadete|Retiro en Plaza|en el día/ })).toHaveCount(
    0,
  );
  const home = page.getByRole("radio", { name: /Correo a domicilio/ });
  await expect(home).toContainText("$ 13.303"); // Interior: 23.800 no llega a los 60.000
  await home.click();
  await page.getByRole("button", { name: "Continuar al pago" }).click();

  const transfer = page.getByRole("radio", { name: /Transferencia/ });
  await expect(transfer).toContainText("$ 37.103"); // 23.800 + 13.303, sin cuenta: precio de lista
  await expect(page.getByRole("link", { name: "Unite al Club Tésera" }).last()).toBeVisible();
  await expect(page.getByRole("radio", { name: /Mercado Pago/ })).toContainText("$ 37.103");
  await page.getByRole("button", { name: "Confirmar y ver datos de transferencia" }).click();

  await expect(page).toHaveURL(/\/pedido\/TS-[A-Z0-9]{6}\?t=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("falta tu transferencia");
  await expect(page.getByText("$ 37.103").first()).toBeVisible();
  await expect(page.getByText("Tiempo para pagar")).toBeVisible();
  await expect(page.getByText("tesera.prueba")).toBeVisible();
  await expect(page.getByText("0000003100000000000001")).toBeVisible();
  await expect(page.getByText("Titular", { exact: true })).toHaveCount(0); // solo CBU y alias
  const code = page.url().match(/TS-[A-Z0-9]{6}/)![0];
  const wa = await page.getByRole("link", { name: "Enviarlo por WhatsApp" }).getAttribute("href");
  expect(decodeURIComponent(wa!)).toContain(code);
  expect(decodeURIComponent(wa!)).not.toMatch(/gel/i); // nunca nombres de producto
  await expect(page.locator('input[type="file"]')).toHaveCount(0); // el comprobante va por WhatsApp
  await expect(page).toHaveTitle("Mi pedido");
  await expect(page.getByText(/encargo|tanda|cadete/i)).toHaveCount(0);

  // El carrito quedó vacío.
  await page.goto("/carrito");
  await expect(page.getByText("Todavía no agregaste nada.")).toBeVisible();

  // Botón de arrepentimiento (desde el pie): sin cuenta, con el código y el email de la compra.
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Botón de arrepentimiento" })
    .click();
  await expect(page).toHaveURL(/\/arrepentimiento$/);
  await page.getByLabel("Código del pedido").fill(code.toLowerCase().replace("ts-", ""));
  await page.getByLabel("Email o teléfono de la compra").fill("otra@tesera.test");
  await page.getByRole("button", { name: "Pedir el arrepentimiento" }).click();
  await expect(page.getByText(/No encontramos un pedido/)).toBeVisible();
  await page.getByLabel("Email o teléfono de la compra").fill(email);
  await page.getByRole("button", { name: "Pedir el arrepentimiento" }).click();
  await expect(page.getByText(code.replace("TS-", "ARR-"))).toBeVisible();
});

test("Mercado Pago: redirect, webhook firmado y pedido pagado", async ({ page, context }) => {
  const base = test.info().project.use.baseURL!;
  await context.addCookies([{ name: "tsr_zona", value: "INTERIOR:7600", url: base }]);
  await addToCart(page, "vibrador-nocturno");
  await goToCheckout(page);
  await fillData(page, { province: "Buenos Aires" });
  await page.getByRole("button", { name: "Continuar al envío" }).click();
  await page.getByRole("radio", { name: /Correo a domicilio/ }).click();
  await page.getByRole("button", { name: "Continuar al pago" }).click();
  await page.getByRole("radio", { name: /Mercado Pago/ }).click();
  await page.getByRole("button", { name: "Confirmar y pagar con Mercado Pago" }).click();

  await expect(page).toHaveTitle("MP falso");
  await page.getByRole("button", { name: "Pagar" }).click();

  await expect(page).toHaveURL(/\/pedido\/TS-/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /¡listo, recibimos tu pedido!|tu pedido está en marcha/,
  );
  await expect(page.getByRole("heading", { name: "Llega después" })).toHaveCount(0);
});

test("GBA: opciones reales de SM, la más barata gratis y retiro en sucursal", async ({
  page,
  context,
}) => {
  const base = test.info().project.use.baseURL!;
  await context.addCookies([{ name: "tsr_zona", value: "AMBA:1824", url: base }]);
  await addToCart(page, "vibrador-nocturno"); // 42.500 ≥ 40.000 (envío gratis GBA)
  await goToCheckout(page);
  await fillData(page, { province: "Buenos Aires" });
  await page.getByRole("button", { name: "Continuar al envío" }).click();

  // Envío gratis también a domicilio: arranca elegida la opción gratis a domicilio, y se ve.
  const home = page.getByRole("radio", { name: /Envío rápido a domicilio/ });
  await expect(home).toContainText("Gratis");
  await expect(home).toHaveAttribute("aria-checked", "true");
  await expect(home).toHaveClass(/\bm-opt on\b/);
  const suc = page.getByRole("radio", { name: /Retiro en sucursal/ });
  await expect(suc).toContainText("$ 1.185"); // 8.270 − 7.085 (el domicilio más barato)
  await expect(suc).toContainText("pagás solo la diferencia");
  await suc.click();
  await expect(suc).toHaveClass(/\bm-opt on\b/);
  await expect(home).not.toHaveClass(/\bon\b/);
  await expect(page.getByText("Diferencia de envío")).toBeVisible();
  const continuar = page.getByRole("button", { name: "Continuar al pago" });
  await expect(continuar).toBeDisabled(); // falta elegir la sucursal
  await page.getByLabel("Sucursal donde retirás").selectOption({ index: 1 });
  await expect(continuar).toBeEnabled();
  await continuar.click();
  await page.getByRole("button", { name: "Confirmar y ver datos de transferencia" }).click();
  await expect(page).toHaveURL(/\/pedido\/TS-/);
  await expect(page.getByText("Retiro en sucursal de Correo").first()).toBeVisible();
});

test("el pedido sin el token del link no existe", async ({ page }) => {
  // Con PPR el 404 es "blando" (HTTP 200): se verifica el contenido y el noindex.
  for (const url of ["/pedido/TS-ABCDEF", "/pedido/TS-ABCDEF?t=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("no encontramos ese pedido");
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await expect(page.getByText("Pedido TS-ABCDEF")).toHaveCount(0);
  }
});
