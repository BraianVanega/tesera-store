-- Categorías nuevas (Brai, 09/12): "kits" se reparte entre otras. Los productos de "kits" pasan a
-- "parejas" como base; el reparto fino por nombre se hace después con la categoría sugerida.
-- "cuidado-y-bienestar" (limpiadores, preservativos, masajes) es consumible: mismo margen que
-- lubricantes, para que lo que se mueva de ahí no baje de precio.
INSERT INTO "PricingRule" ("category", "marginPct", "updatedAt")
SELECT 'cuidado-y-bienestar', "marginPct", CURRENT_TIMESTAMP FROM "PricingRule" WHERE "category" = 'lubricantes'
ON CONFLICT ("category") DO NOTHING;

UPDATE "Product" SET "category" = 'parejas' WHERE "category" = 'kits';

DELETE FROM "PricingRule" WHERE "category" = 'kits';
