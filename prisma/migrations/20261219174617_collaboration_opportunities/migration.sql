-- CreateEnum
CREATE TYPE "OpportunityStatus" AS ENUM ('DRAFT', 'OPEN', 'PAUSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "OpportunityInteractionKind" AS ENUM ('VIEWED', 'DISMISSED', 'NOT_INTERESTED');

-- CreateTable
CREATE TABLE "CollaborationOpportunity" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "description" TEXT,
    "status" "OpportunityStatus" NOT NULL DEFAULT 'DRAFT',
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "acceptingApplications" BOOLEAN NOT NULL DEFAULT false,
    "deadline" TIMESTAMP(3),
    "maxContributors" INTEGER,
    "skills" TEXT[],
    "instructions" TEXT,
    "createdById" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollaborationOpportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityRole" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "grantedRole" "WorkspaceBuiltinRole" NOT NULL DEFAULT 'WRITER',
    "customRoleId" TEXT,
    "chapterId" TEXT,
    "expectedContribution" TEXT,
    "skills" TEXT[],
    "slots" INTEGER NOT NULL DEFAULT 1,
    "filledCount" INTEGER NOT NULL DEFAULT 0,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpportunityRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityInteraction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "kind" "OpportunityInteractionKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityInteraction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CollaborationOpportunity_workspaceId_key" ON "CollaborationOpportunity"("workspaceId");

-- CreateIndex
CREATE INDEX "CollaborationOpportunity_status_isPublic_acceptingApplicati_idx" ON "CollaborationOpportunity"("status", "isPublic", "acceptingApplications");

-- CreateIndex
CREATE INDEX "CollaborationOpportunity_publishedAt_idx" ON "CollaborationOpportunity"("publishedAt");

-- CreateIndex
CREATE INDEX "OpportunityRole_opportunityId_isOpen_idx" ON "OpportunityRole"("opportunityId", "isOpen");

-- CreateIndex
CREATE INDEX "OpportunityRole_chapterId_idx" ON "OpportunityRole"("chapterId");

-- CreateIndex
CREATE INDEX "OpportunityInteraction_userId_kind_idx" ON "OpportunityInteraction"("userId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "OpportunityInteraction_userId_opportunityId_kind_key" ON "OpportunityInteraction"("userId", "opportunityId", "kind");

-- AddForeignKey
ALTER TABLE "CollaborationOpportunity" ADD CONSTRAINT "CollaborationOpportunity_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationOpportunity" ADD CONSTRAINT "CollaborationOpportunity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityRole" ADD CONSTRAINT "OpportunityRole_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "CollaborationOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityRole" ADD CONSTRAINT "OpportunityRole_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityRole" ADD CONSTRAINT "OpportunityRole_customRoleId_fkey" FOREIGN KEY ("customRoleId") REFERENCES "WorkspaceCustomRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityInteraction" ADD CONSTRAINT "OpportunityInteraction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityInteraction" ADD CONSTRAINT "OpportunityInteraction_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "CollaborationOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
