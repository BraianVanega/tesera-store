-- Márgenes por categoría editables desde el panel (Fase 5.5). Se cargan los valores vigentes
-- de config.listPrice (Brai, 29/11): 25 % general y 50 % en lubricantes.
CREATE TABLE "PricingRule" (
    "category" TEXT NOT NULL,
    "marginPct" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PricingRule_pkey" PRIMARY KEY ("category")
);

INSERT INTO "PricingRule" ("category", "marginPct", "updatedAt") VALUES
  ('_default', 25, CURRENT_TIMESTAMP),
  ('succionadores', 25, CURRENT_TIMESTAMP),
  ('vibradores', 25, CURRENT_TIMESTAMP),
  ('anal', 25, CURRENT_TIMESTAMP),
  ('lubricantes', 50, CURRENT_TIMESTAMP),
  ('lenceria', 25, CURRENT_TIMESTAMP),
  ('kits', 25, CURRENT_TIMESTAMP);

-- Costo de SM con el que se calculó el precio (para avisar cuando SM cambia el costo).
ALTER TABLE "Product" ADD COLUMN "pricedCost" INTEGER;
