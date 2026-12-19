-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'CHANGES_REQUESTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED');

-- CreateTable
CREATE TABLE "CollaborationApplication" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "roleId" TEXT,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "activeKey" TEXT DEFAULT 'OPEN',
    "message" TEXT NOT NULL,
    "proposedContribution" TEXT NOT NULL,
    "experience" TEXT,
    "proposedChapterTitle" TEXT,
    "references" JSONB NOT NULL DEFAULT '[]',
    "submittedAt" TIMESTAMP(3),
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decisionNote" TEXT,
    "resultingMemberId" TEXT,
    "chapterAssignmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollaborationApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContributionProposal" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "content" JSONB NOT NULL DEFAULT '{}',
    "contentText" TEXT NOT NULL DEFAULT '',
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "outline" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContributionProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationAttachment" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationEvent" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "actorId" TEXT,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CollaborationApplication_workspaceId_status_idx" ON "CollaborationApplication"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "CollaborationApplication_applicantId_status_idx" ON "CollaborationApplication"("applicantId", "status");

-- CreateIndex
CREATE INDEX "CollaborationApplication_opportunityId_status_idx" ON "CollaborationApplication"("opportunityId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CollaborationApplication_opportunityId_applicantId_activeKe_key" ON "CollaborationApplication"("opportunityId", "applicantId", "activeKey");

-- CreateIndex
CREATE INDEX "ContributionProposal_applicationId_createdAt_idx" ON "ContributionProposal"("applicationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContributionProposal_applicationId_version_key" ON "ContributionProposal"("applicationId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationAttachment_applicationId_assetId_key" ON "ApplicationAttachment"("applicationId", "assetId");

-- CreateIndex
CREATE INDEX "ApplicationEvent_applicationId_createdAt_idx" ON "ApplicationEvent"("applicationId", "createdAt");

-- AddForeignKey
ALTER TABLE "CollaborationApplication" ADD CONSTRAINT "CollaborationApplication_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "CollaborationOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationApplication" ADD CONSTRAINT "CollaborationApplication_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationApplication" ADD CONSTRAINT "CollaborationApplication_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationApplication" ADD CONSTRAINT "CollaborationApplication_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "OpportunityRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationApplication" ADD CONSTRAINT "CollaborationApplication_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationApplication" ADD CONSTRAINT "CollaborationApplication_resultingMemberId_fkey" FOREIGN KEY ("resultingMemberId") REFERENCES "WorkspaceMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationApplication" ADD CONSTRAINT "CollaborationApplication_chapterAssignmentId_fkey" FOREIGN KEY ("chapterAssignmentId") REFERENCES "ChapterAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionProposal" ADD CONSTRAINT "ContributionProposal_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "CollaborationApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionProposal" ADD CONSTRAINT "ContributionProposal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAttachment" ADD CONSTRAINT "ApplicationAttachment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "CollaborationApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAttachment" ADD CONSTRAINT "ApplicationAttachment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationEvent" ADD CONSTRAINT "ApplicationEvent_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "CollaborationApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationEvent" ADD CONSTRAINT "ApplicationEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
