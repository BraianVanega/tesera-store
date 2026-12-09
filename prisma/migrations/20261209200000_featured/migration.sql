-- Destacados de la home (Brai, 09/12): los elige el dueño desde el panel.
ALTER TABLE "Product" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;
