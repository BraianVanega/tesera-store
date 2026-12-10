-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "discreet" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Order" DROP COLUMN "benefit";

-- DropEnum
DROP TYPE "Benefit";

