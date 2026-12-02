-- Margen propio por producto (%); null = el de su categoría (config.listPrice).
ALTER TABLE "Product" ADD COLUMN "marginPct" INTEGER;
