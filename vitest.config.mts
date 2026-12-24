import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` tira error fuera del bundle de Next; en tests es un no-op.
      "server-only": fileURLToPath(new URL("./tests/mocks/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    // Los tests de integración comparten la base de pruebas: los archivos corren de a uno.
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: [
        "src/lib/domain/**",
        "src/lib/orders/transitions.ts",
        "src/lib/orders/code.ts",
        "src/lib/shop/**",
        "src/lib/payments/mp-status.ts",
        "src/lib/payments/webhook.ts",
        "src/lib/catalog/curate.ts",
        "src/lib/catalog/combo-art.ts",
        "src/lib/catalog/image-src.ts",
        "src/lib/panel/access.ts",
        "src/lib/panel/catalog-forms.ts",
        "src/lib/panel/order-forms.ts",
        "src/lib/panel/stock-forms.ts",
        "src/lib/panel/manual-sale-forms.ts",
        "src/lib/email/order-emails.ts",
        "src/lib/panel/sales-math.ts",
        "src/lib/panel/costs-forms.ts",
        "src/lib/panel/np-parse.ts",
        "src/lib/prelaunch.ts",
        "src/lib/analytics.ts",
        "src/lib/blog/care.ts",
        "src/lib/blog/parse.ts",
        "src/lib/blog/schema.ts",
        "src/lib/seo/**",
        "src/lib/account/forms.ts",
        "src/lib/account/password.ts",
        "src/lib/account/tokens.ts",
      ],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
      exclude: [
        "**/*.test.ts",
        "src/lib/shop/data.ts",
        "src/lib/shop/checkout-server.ts",
        "src/lib/shop/constants.ts",
      ],
    },
  },
});
