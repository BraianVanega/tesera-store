import { expect, test } from "@playwright/test";

test("blog: listado, artículo con respuesta corta, FAQ y JSON-LD", async ({ page }) => {
  await page.goto("/blog");
  await expect(page.getByRole("heading", { level: 1, name: "guías" })).toBeVisible();
  await page.getByRole("link", { name: /Lubricante base agua, silicona o híbrido/ }).click();

  await expect(page).toHaveURL(/\/blog\/lubricante-base-agua-silicona-o-hibrido$/);
  await expect(page.getByRole("region", { name: "Respuesta corta" })).toContainText(
    "elegí base agua",
  );
  await expect(page.getByRole("table")).toBeVisible();
  await page.getByText("¿Qué lubricante se puede usar con preservativo?").click();
  await expect(page.getByText(/debilitan el látex/).first()).toBeVisible();

  const types = await page.locator('script[type="application/ld+json"]').evaluateAll((els) =>
    els
      .map((e) => JSON.parse(e.textContent ?? ""))
      .flat()
      .map((d) => d["@type"]),
  );
  expect(types).toEqual(expect.arrayContaining(["BlogPosting", "FAQPage", "BreadcrumbList"]));

  await page
    .getByRole("navigation", { name: "Ruta" })
    .getByRole("link", { name: "Lubricantes" })
    .click();
  await expect(page).toHaveURL(/\/blog\/categoria\/lubricantes$/);
});

test("llms.txt y sitemap", async ({ request }) => {
  const llms = await request.get("/llms.txt");
  expect(await llms.text()).toContain("/blog/lubricante-base-agua-silicona-o-hibrido");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/blog/lubricante-base-agua-silicona-o-hibrido");
  expect(sitemap).not.toContain("/checkout");
});
