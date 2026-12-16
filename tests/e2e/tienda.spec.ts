import { expect, test } from "@playwright/test";

/**
 * Flujos de la tienda (Fase 4). Necesitan la base con el catálogo de ejemplo: `pnpm db:seed`.
 * Cada test arranca con cookies limpias (contexto nuevo).
 */

test("elegir CP de Mar del Plata: envío a todo el país (Interior)", async ({ page }) => {
  await page.goto("/");
  await expect(
    page
      .getByText(/Envíos discretos a toda Argentina/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "¿A dónde te lo mandamos?" })).toBeVisible();
  await page.getByRole("main").getByLabel("Código postal").fill("7600");
  await page.getByRole("main").getByRole("button", { name: "ver" }).click();
  await expect(page.getByRole("main").getByText("Envío a todo el país").first()).toBeVisible();
  const cookies = await page.context().cookies();
  expect(decodeURIComponent(cookies.find((c) => c.name === "tsr_zona")?.value ?? "")).toBe(
    "INTERIOR:7600",
  );
});

test("CP inválido muestra un error claro", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByLabel("Código postal").fill("12");
  await page.getByRole("main").getByRole("button", { name: "ver" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "código postal" })).toContainText(
    "4 números",
  );
});

test("sin stock de SM: sin stock y sin botón de compra", async ({ page, context }) => {
  await context.addCookies([
    { name: "tsr_zona", value: "AMBA:1425", url: test.info().project.use.baseURL! },
  ]);
  await page.goto("/producto/body-de-tul");
  await expect(page.getByText("Este producto está sin stock por ahora.")).toBeVisible();
  await expect(page.getByRole("button", { name: "agregar al carrito" })).toHaveCount(0);
});

test("consumible: se vende por dropship", async ({ page, context }) => {
  await context.addCookies([
    { name: "tsr_zona", value: "AMBA:1425", url: test.info().project.use.baseURL! },
  ]);
  await page.goto("/producto/gel-base-agua");
  await expect(page.getByText("Llega en 24 h").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "agregar al carrito" })).toBeVisible();
});

test("ficha: consultar por WhatsApp con el link del producto, con y sin stock", async ({
  page,
}) => {
  for (const slug of ["gel-base-agua", "body-de-tul"]) {
    await page.goto(`/producto/${slug}`);
    const href = await page
      .getByRole("link", { name: "Consultar por WhatsApp" })
      .getAttribute("href");
    expect(href).toContain("https://wa.me/5492230000000?text=");
    expect(decodeURIComponent(href!)).toContain(`/producto/${slug}`);
  }
});

test("agregar al carrito desde la ficha y cambiar cantidad", async ({ page, context }) => {
  await context.addCookies([
    { name: "tsr_zona", value: "INTERIOR:7600", url: test.info().project.use.baseURL! },
  ]);
  await page.goto("/producto/succionador-brasa");
  await expect(page.getByText("Envío a todo el país").first()).toBeVisible();
  await page.getByRole("button", { name: "agregar al carrito" }).click();
  await expect(page.getByText("Listo, está en tu pedido.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Carrito, 1 producto" })).toBeVisible();

  await page.goto("/carrito");
  await expect(page).toHaveTitle("Mi pedido");
  await expect(page.getByRole("heading", { name: "Tu envío" })).toBeVisible();
  await page.getByRole("button", { name: "Agregar una unidad" }).click();
  await expect(
    page.getByRole("group", { name: "Cantidad de Succionador Brasa" }).locator("output"),
  ).toHaveText("2");
  await expect(page.getByText(/encargo|tanda|cadete/i)).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("carrito en CABA: 24 h y barra de envío gratis", async ({ page, context }) => {
  const base = test.info().project.use.baseURL!;
  await context.addCookies([{ name: "tsr_zona", value: "AMBA:1425", url: base }]);
  await page.goto("/producto/gel-base-agua");
  await page.getByRole("button", { name: "agregar al carrito" }).click();
  await expect(page.getByText("Listo, está en tu pedido.")).toBeVisible();
  await page.goto("/carrito");
  await expect(page.getByRole("heading", { name: "Tu envío" })).toBeVisible();
  await expect(page.getByText("Llega en 24 h").first()).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Progreso hacia el envío gratis" }),
  ).toBeVisible();
  await expect(page.getByText("Te faltan $ 18.100 para el envío gratis")).toBeVisible();
  await expect(page.locator(".fs-mask")).toBeVisible(); // el antifaz de la barra
  await expect(page.getByRole("switch", { name: "Prefiero recibir todo junto" })).toHaveCount(0);
});

test("interior: el envío gratis aparece recién en el carrito", async ({ page, context }) => {
  const base = test.info().project.use.baseURL!;
  await context.addCookies([{ name: "tsr_zona", value: "INTERIOR:7600", url: base }]);
  await page.goto("/producto/gel-base-agua");
  await expect(
    page.getByText("El costo del envío lo ves en el carrito, antes de pagar."),
  ).toBeVisible();
  await expect(page.getByText(/envío gratis/i)).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await page.getByRole("button", { name: "agregar al carrito" }).click();
  await expect(page.getByText("Listo, está en tu pedido.")).toBeVisible();
  await page.goto("/carrito");
  await expect(page.getByText("Te faltan $ 48.100 para el envío gratis")).toBeVisible();
  await expect(
    page.getByText(
      "Envío gratis desde $ 60.000 en el resto del país. Se calcula sobre el precio de lista.",
    ),
  ).toBeVisible();
});

test("modo discreto: antifaz flotante en cualquier página, persiste y título neutro", async ({
  page,
}) => {
  await page.goto("/sex-shop");
  const fab = page.locator("[data-discrete-fab]");
  await expect(fab).toBeVisible();
  await expect(fab).toHaveCSS("position", "fixed");
  await fab.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "discreto");
  await expect(fab).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveTitle("Mi pedido");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "discreto");
  await expect(page).toHaveTitle("Mi pedido");
  // Favicon neutro (punto gris) desde el primer pintado.
  for (const href of await page
    .locator('link[rel~="icon"]')
    .evaluateAll((ls) => ls.map((l) => l.getAttribute("href"))))
    expect(href).toMatch(/^data:image\/svg\+xml/);
  await page.getByRole("link", { name: "Lubricantes" }).first().click();
  await expect(page).toHaveURL(/lubricantes/);
  await expect(page).toHaveTitle("Mi pedido");
  // Ya no hay "Salir ya" (Brai, 13/12).
  await expect(page.getByRole("button", { name: "Salir ya" })).toHaveCount(0);
  // Se apaga desde el mismo antifaz, en otra página.
  await page.locator("[data-discrete-fab]").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "discreto");
});

test("apagar el modo discreto restaura el título real", async ({ page }) => {
  await page.goto("/sex-shop");
  const real = await page.title();
  const toggle = page.getByRole("switch", { name: "Modo discreto" });
  const icon = page.locator('link[rel="icon"][type="image/svg+xml"]');
  const realIcon = await icon.getAttribute("href");
  await toggle.click();
  await expect(page).toHaveTitle("Mi pedido");
  await expect(icon).toHaveAttribute("href", /^data:/);
  await toggle.click();
  await expect(page).toHaveTitle(real);
  await expect(icon).toHaveAttribute("href", realIcon!);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "claro");
});

test("tarjeta: + agrega y después − n + suma o quita sin salir de la página", async ({ page }) => {
  await page.goto("/sex-shop/lubricantes");
  await page
    .getByRole("button", { name: /^Agregar .+ al carrito$/ })
    .first()
    .click();
  const qty = page.locator("[data-quick-qty]").first();
  await expect(qty).toHaveText("1");
  await expect(page.getByRole("link", { name: "Carrito, 1 producto" })).toBeVisible();
  await page
    .getByRole("button", { name: /^Sumar uno de / })
    .first()
    .click();
  await expect(qty).toHaveText("2");
  await expect(page.getByRole("link", { name: "Carrito, 2 productos" })).toBeVisible();
  await expect(page).toHaveURL(/\/sex-shop\/lubricantes$/);
  // Al recargar, la tarjeta recuerda lo que hay en el pedido.
  await page.reload();
  await expect(page.locator("[data-quick-qty]").first()).toHaveText("2");
  await page
    .getByRole("button", { name: /^Quitar uno de / })
    .first()
    .click();
  await expect(page.locator("[data-quick-qty]").first()).toHaveText("1");
  await page
    .getByRole("button", { name: /^Quitar uno de / })
    .first()
    .click();
  await expect(page.locator("[data-quick-qty]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Carrito, vacío" })).toBeVisible();
  // La tarjeta sigue llevando a la ficha.
  await page.locator(".p-card a").first().click();
  await expect(page).toHaveURL(/\/producto\//);
});

test.describe("aviso de edad", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("la primera vez pregunta la edad y después lo recuerda", async ({ page }) => {
    await page.goto("/");
    const gate = page.getByRole("dialog", { name: "Solo para mayores de 18" });
    await expect(gate).toBeVisible();
    await expect(gate.getByRole("link", { name: "No, salir" })).toHaveAttribute(
      "href",
      /google\.com/,
    );
    await gate.getByRole("button", { name: "Sí, tengo 18 o más" }).click();
    await expect(gate).toHaveCount(0);
    await page.reload();
    await expect(page.locator("#contenido")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test("lencería: talle de la ficha; banner con el 10 % y +18 en el pie", async ({ page }) => {
  await page.goto("/producto/conjunto-de-encaje");
  await expect(page.getByText("Talle:")).toBeVisible();
  await expect(page.getByRole("link", { name: "consultanos por WhatsApp" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/\d+\?text=.*conjunto-de-encaje/,
  );
  await expect(
    page.getByRole("link", { name: "Club Tésera: 10% OFF en tu primera compra" }),
  ).toBeVisible();
  await expect(page.getByRole("contentinfo").getByText("Solo mayores de 18 años")).toBeVisible();
});

test("pie sin datos del vendedor (van en las páginas legales)", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByText(/CUIT/)).toHaveCount(0);
  await expect(
    footer.getByRole("link", { name: /Defensa de las y los consumidores/ }),
  ).toHaveAttribute("href", /argentina\.gob\.ar/);
  for (const [link, h1] of [
    ["Términos y condiciones", "términos y condiciones"],
    ["Privacidad", "política de privacidad"],
    ["Cambios y devoluciones", "cambios y devoluciones"],
  ] as const) {
    await page.getByRole("contentinfo").getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(page.getByText("Braian Vanega").first()).toBeVisible();
  }
});
