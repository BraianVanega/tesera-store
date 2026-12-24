-- Ventas manuales con varios productos, cliente opcional (null = consumidor final) y envío cobrado
-- (Brai, 23/12). Cada venta existente pasa a ser una venta de un solo producto: no se pierde ninguna.

-- CreateTable
CREATE TABLE "ManualClient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManualClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManualSaleLine" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "unitCost" INTEGER,

    CONSTRAINT "ManualSaleLine_pkey" PRIMARY KEY ("id")
);

-- Datos: una línea por cada venta existente.
INSERT INTO "ManualSaleLine" ("id", "saleId", "productId", "quantity", "unitPrice", "unitCost")
SELECT "id" || '_l1', "id", "productId", "quantity", "unitPrice", "unitCost" FROM "ManualSale";

-- DropForeignKey
ALTER TABLE "ManualSale" DROP CONSTRAINT "ManualSale_productId_fkey";

-- AlterTable
ALTER TABLE "ManualSale" DROP COLUMN "productId",
DROP COLUMN "quantity",
DROP COLUMN "unitCost",
DROP COLUMN "unitPrice",
ADD COLUMN     "clientId" TEXT,
ADD COLUMN     "shipping" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "ManualSaleLine_saleId_idx" ON "ManualSaleLine"("saleId");

-- CreateIndex
CREATE INDEX "ManualSale_clientId_idx" ON "ManualSale"("clientId");

-- AddForeignKey
ALTER TABLE "ManualSale" ADD CONSTRAINT "ManualSale_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ManualClient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualSaleLine" ADD CONSTRAINT "ManualSaleLine_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "ManualSale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualSaleLine" ADD CONSTRAINT "ManualSaleLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
