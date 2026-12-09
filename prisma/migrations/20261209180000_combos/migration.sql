-- Combos (Brai, 09/12): un producto de la tienda que a SM se pide como varios.
CREATE TABLE "ComboItem" (
    "comboId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "ComboItem_pkey" PRIMARY KEY ("comboId","productId"),
    CONSTRAINT "ComboItem_quantity_check" CHECK ("quantity" > 0)
);

CREATE INDEX "ComboItem_productId_idx" ON "ComboItem"("productId");

ALTER TABLE "ComboItem" ADD CONSTRAINT "ComboItem_comboId_fkey" FOREIGN KEY ("comboId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ComboItem" ADD CONSTRAINT "ComboItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
