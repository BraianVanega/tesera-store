-- Precio de lista fijo por producto; null = se calcula con el margen (config.listPrice).
ALTER TABLE "Product" ADD COLUMN "fixedPrice" INTEGER;
