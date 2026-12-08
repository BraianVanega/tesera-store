-- Todo se vende por dropship de SM (Brai, 08/12). Mar del Plata pasa a ser INTERIOR y se sacan
-- el stock propio en la tienda (reservas, entrega local) y los encargos.
-- Pedidos viejos (de prueba) que usaban esos valores se reasignan para poder achicar los enums.
UPDATE "Order" SET "zone" = 'INTERIOR' WHERE "zone" = 'MDP';
UPDATE "OrderItem" SET "source" = 'DROPSHIP' WHERE "source" <> 'DROPSHIP';

-- AlterEnum
BEGIN;
CREATE TYPE "Zone_new" AS ENUM ('AMBA', 'INTERIOR');
ALTER TABLE "Order" ALTER COLUMN "zone" TYPE "Zone_new" USING ("zone"::text::"Zone_new");
ALTER TYPE "Zone" RENAME TO "Zone_old";
ALTER TYPE "Zone_new" RENAME TO "Zone";
DROP TYPE "Zone_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "FulfillmentSource_new" AS ENUM ('DROPSHIP');
ALTER TABLE "OrderItem" ALTER COLUMN "source" TYPE "FulfillmentSource_new" USING ("source"::text::"FulfillmentSource_new");
ALTER TYPE "FulfillmentSource" RENAME TO "FulfillmentSource_old";
ALTER TYPE "FulfillmentSource_new" RENAME TO "FulfillmentSource";
DROP TYPE "FulfillmentSource_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "Encargo" DROP CONSTRAINT "Encargo_orderId_fkey";

-- DropForeignKey
ALTER TABLE "Encargo" DROP CONSTRAINT "Encargo_productId_fkey";

-- DropForeignKey
ALTER TABLE "Encargo" DROP CONSTRAINT "Encargo_restockId_fkey";

-- AlterTable
ALTER TABLE "LocalStock" DROP COLUMN "reserved";

-- AlterTable
ALTER TABLE "Order" DROP COLUMN "deliverTogether",
DROP COLUMN "localDeliveredAt";

-- DropTable
DROP TABLE "Encargo";

-- DropEnum
DROP TYPE "EncargoStatus";

