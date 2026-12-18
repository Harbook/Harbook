-- CreateEnum
CREATE TYPE "BranchStatus" AS ENUM ('ACTIVE', 'SUBMITTED', 'MERGED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "MergeRequestStatus" AS ENUM ('DRAFT', 'OPEN', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'MERGED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('APPROVED', 'CHANGES_REQUESTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ConflictResolution" AS ENUM ('UNRESOLVED', 'TAKE_OURS', 'TAKE_THEIRS', 'MANUAL');

-- AlterTable
ALTER TABLE "ChapterRevision" ADD COLUMN     "mergeRequestId" TEXT;

-- CreateTable
CREATE TABLE "DocumentBranch" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chapterId" TEXT,
    "articleId" TEXT,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "content" JSONB NOT NULL DEFAULT '{}',
    "contentText" TEXT NOT NULL DEFAULT '',
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "baseContent" JSONB NOT NULL DEFAULT '{}',
    "baseUpdatedAt" TIMESTAMP(3) NOT NULL,
    "status" "BranchStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentBranch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MergeRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "MergeRequestStatus" NOT NULL DEFAULT 'OPEN',
    "authorId" TEXT NOT NULL,
    "requiredApprovals" INTEGER NOT NULL DEFAULT 1,
    "baseUpdatedAt" TIMESTAMP(3) NOT NULL,
    "mergedById" TEXT,
    "mergedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MergeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MergeRequestReviewer" (
    "id" TEXT NOT NULL,
    "mergeRequestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MergeRequestReviewer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MergeRequestApproval" (
    "id" TEXT NOT NULL,
    "mergeRequestId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "decision" "ReviewDecision" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MergeRequestApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MergeConflict" (
    "id" TEXT NOT NULL,
    "mergeRequestId" TEXT NOT NULL,
    "blockKey" TEXT NOT NULL,
    "baseText" TEXT,
    "oursText" TEXT,
    "theirsText" TEXT,
    "resolution" "ConflictResolution" NOT NULL DEFAULT 'UNRESOLVED',
    "resolvedNode" JSONB,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MergeConflict_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "contentText" TEXT NOT NULL DEFAULT '',
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "mergeRequestId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentBranch_workspaceId_status_idx" ON "DocumentBranch"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "DocumentBranch_chapterId_idx" ON "DocumentBranch"("chapterId");

-- CreateIndex
CREATE INDEX "DocumentBranch_articleId_idx" ON "DocumentBranch"("articleId");

-- CreateIndex
CREATE INDEX "DocumentBranch_createdById_idx" ON "DocumentBranch"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentBranch_workspaceId_name_key" ON "DocumentBranch"("workspaceId", "name");

-- CreateIndex
CREATE INDEX "MergeRequest_workspaceId_status_idx" ON "MergeRequest"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "MergeRequest_authorId_status_idx" ON "MergeRequest"("authorId", "status");

-- CreateIndex
CREATE INDEX "MergeRequest_branchId_idx" ON "MergeRequest"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "MergeRequest_workspaceId_number_key" ON "MergeRequest"("workspaceId", "number");

-- CreateIndex
CREATE INDEX "MergeRequestReviewer_userId_idx" ON "MergeRequestReviewer"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MergeRequestReviewer_mergeRequestId_userId_key" ON "MergeRequestReviewer"("mergeRequestId", "userId");

-- CreateIndex
CREATE INDEX "MergeRequestApproval_mergeRequestId_decision_idx" ON "MergeRequestApproval"("mergeRequestId", "decision");

-- CreateIndex
CREATE UNIQUE INDEX "MergeRequestApproval_mergeRequestId_reviewerId_key" ON "MergeRequestApproval"("mergeRequestId", "reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "MergeConflict_mergeRequestId_blockKey_key" ON "MergeConflict"("mergeRequestId", "blockKey");

-- CreateIndex
CREATE INDEX "ArticleRevision_articleId_createdAt_idx" ON "ArticleRevision"("articleId", "createdAt");

-- CreateIndex
CREATE INDEX "ArticleRevision_workspaceId_createdAt_idx" ON "ArticleRevision"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleRevision_articleId_version_key" ON "ArticleRevision"("articleId", "version");

-- AddForeignKey
ALTER TABLE "ChapterRevision" ADD CONSTRAINT "ChapterRevision_mergeRequestId_fkey" FOREIGN KEY ("mergeRequestId") REFERENCES "MergeRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentBranch" ADD CONSTRAINT "DocumentBranch_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentBranch" ADD CONSTRAINT "DocumentBranch_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentBranch" ADD CONSTRAINT "DocumentBranch_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentBranch" ADD CONSTRAINT "DocumentBranch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequest" ADD CONSTRAINT "MergeRequest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequest" ADD CONSTRAINT "MergeRequest_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "DocumentBranch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequest" ADD CONSTRAINT "MergeRequest_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequest" ADD CONSTRAINT "MergeRequest_mergedById_fkey" FOREIGN KEY ("mergedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequestReviewer" ADD CONSTRAINT "MergeRequestReviewer_mergeRequestId_fkey" FOREIGN KEY ("mergeRequestId") REFERENCES "MergeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequestReviewer" ADD CONSTRAINT "MergeRequestReviewer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequestApproval" ADD CONSTRAINT "MergeRequestApproval_mergeRequestId_fkey" FOREIGN KEY ("mergeRequestId") REFERENCES "MergeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeRequestApproval" ADD CONSTRAINT "MergeRequestApproval_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeConflict" ADD CONSTRAINT "MergeConflict_mergeRequestId_fkey" FOREIGN KEY ("mergeRequestId") REFERENCES "MergeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MergeConflict" ADD CONSTRAINT "MergeConflict_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleRevision" ADD CONSTRAINT "ArticleRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleRevision" ADD CONSTRAINT "ArticleRevision_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleRevision" ADD CONSTRAINT "ArticleRevision_mergeRequestId_fkey" FOREIGN KEY ("mergeRequestId") REFERENCES "MergeRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleRevision" ADD CONSTRAINT "ArticleRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
