-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "gatewayFeeCents" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "SellerAccount" ADD COLUMN     "payoutGatewayKey" TEXT;
