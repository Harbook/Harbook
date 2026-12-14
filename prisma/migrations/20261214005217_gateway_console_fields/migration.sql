-- AlterTable
ALTER TABLE "PaymentGateway" ADD COLUMN     "lastTestMessage" TEXT,
ADD COLUMN     "lastTestStatus" TEXT,
ADD COLUMN     "lastTestedAt" TIMESTAMP(3),
ADD COLUMN     "maxAmountCents" INTEGER,
ADD COLUMN     "minAmountCents" INTEGER,
ADD COLUMN     "webhookEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "webhookEvents" JSONB NOT NULL DEFAULT '[]';
