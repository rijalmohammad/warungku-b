-- CreateEnum
CREATE TYPE "OrderSource" AS ENUM ('STAFF', 'QR');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "source" "OrderSource" NOT NULL DEFAULT 'STAFF';
