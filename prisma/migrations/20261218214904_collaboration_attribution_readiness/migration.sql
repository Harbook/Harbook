-- CreateEnum
CREATE TYPE "ContributionKind" AS ENUM ('WRITING', 'REVISION', 'CHAPTER_CREATED', 'RESEARCH', 'EDITING', 'REVIEW', 'REFERENCES', 'TRANSLATION', 'OTHER');

-- CreateEnum
CREATE TYPE "CreditKind" AS ENUM ('PRIMARY_AUTHOR', 'CO_AUTHOR', 'EDITOR', 'RESEARCHER', 'CONTRIBUTOR', 'ACKNOWLEDGEMENT');

-- AlterTable
ALTER TABLE "CollaborationWorkspace" ADD COLUMN     "publicationApprovedAt" TIMESTAMP(3),
ADD COLUMN     "publicationApprovedById" TEXT;

-- CreateTable
CREATE TABLE "ContributionRecord" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ContributionKind" NOT NULL,
    "chapterId" TEXT,
    "chapterRevisionId" TEXT,
    "articleRevisionId" TEXT,
    "mergeRequestId" TEXT,
    "assignmentId" TEXT,
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "sourceKey" TEXT,
    "recordedById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContributionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContributorCredit" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT,
    "displayName" TEXT,
    "kind" "CreditKind" NOT NULL,
    "chapterId" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContributorCredit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContributionRecord_sourceKey_key" ON "ContributionRecord"("sourceKey");

-- CreateIndex
CREATE INDEX "ContributionRecord_workspaceId_userId_idx" ON "ContributionRecord"("workspaceId", "userId");

-- CreateIndex
CREATE INDEX "ContributionRecord_workspaceId_kind_idx" ON "ContributionRecord"("workspaceId", "kind");

-- CreateIndex
CREATE INDEX "ContributionRecord_userId_createdAt_idx" ON "ContributionRecord"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ContributorCredit_workspaceId_kind_orderIndex_idx" ON "ContributorCredit"("workspaceId", "kind", "orderIndex");

-- CreateIndex
CREATE INDEX "ContributorCredit_userId_idx" ON "ContributorCredit"("userId");

-- AddForeignKey
ALTER TABLE "CollaborationWorkspace" ADD CONSTRAINT "CollaborationWorkspace_publicationApprovedById_fkey" FOREIGN KEY ("publicationApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_chapterRevisionId_fkey" FOREIGN KEY ("chapterRevisionId") REFERENCES "ChapterRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_articleRevisionId_fkey" FOREIGN KEY ("articleRevisionId") REFERENCES "ArticleRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_mergeRequestId_fkey" FOREIGN KEY ("mergeRequestId") REFERENCES "MergeRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ChapterAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRecord" ADD CONSTRAINT "ContributionRecord_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributorCredit" ADD CONSTRAINT "ContributorCredit_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributorCredit" ADD CONSTRAINT "ContributorCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributorCredit" ADD CONSTRAINT "ContributorCredit_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributorCredit" ADD CONSTRAINT "ContributorCredit_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
