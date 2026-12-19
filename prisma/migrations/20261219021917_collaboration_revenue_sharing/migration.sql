-- CreateEnum
CREATE TYPE "RevenueDistributionStatus" AS ENUM ('PENDING', 'DISTRIBUTED', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "RevenuePayoutStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- CreateTable
CREATE TABLE "RevenueShareRule" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "shareBps" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RevenueShareRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevenueShareDistribution" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "netCents" INTEGER NOT NULL,
    "sharedCents" INTEGER NOT NULL,
    "status" "RevenueDistributionStatus" NOT NULL DEFAULT 'PENDING',
    "failureReason" TEXT,
    "distributedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RevenueShareDistribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevenueSharePayout" (
    "id" TEXT NOT NULL,
    "distributionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "shareBps" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" "RevenuePayoutStatus" NOT NULL DEFAULT 'PENDING',
    "debitKey" TEXT NOT NULL,
    "creditKey" TEXT NOT NULL,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevenueSharePayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RevenueShareRule_workspaceId_isActive_idx" ON "RevenueShareRule"("workspaceId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "RevenueShareRule_workspaceId_userId_key" ON "RevenueShareRule"("workspaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "RevenueShareDistribution_orderId_key" ON "RevenueShareDistribution"("orderId");

-- CreateIndex
CREATE INDEX "RevenueShareDistribution_workspaceId_status_idx" ON "RevenueShareDistribution"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RevenueSharePayout_debitKey_key" ON "RevenueSharePayout"("debitKey");

-- CreateIndex
CREATE UNIQUE INDEX "RevenueSharePayout_creditKey_key" ON "RevenueSharePayout"("creditKey");

-- CreateIndex
CREATE INDEX "RevenueSharePayout_distributionId_idx" ON "RevenueSharePayout"("distributionId");

-- CreateIndex
CREATE INDEX "RevenueSharePayout_userId_createdAt_idx" ON "RevenueSharePayout"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "RevenueShareRule" ADD CONSTRAINT "RevenueShareRule_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueShareRule" ADD CONSTRAINT "RevenueShareRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueShareRule" ADD CONSTRAINT "RevenueShareRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueShareDistribution" ADD CONSTRAINT "RevenueShareDistribution_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueShareDistribution" ADD CONSTRAINT "RevenueShareDistribution_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueShareDistribution" ADD CONSTRAINT "RevenueShareDistribution_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueSharePayout" ADD CONSTRAINT "RevenueSharePayout_distributionId_fkey" FOREIGN KEY ("distributionId") REFERENCES "RevenueShareDistribution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueSharePayout" ADD CONSTRAINT "RevenueSharePayout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
