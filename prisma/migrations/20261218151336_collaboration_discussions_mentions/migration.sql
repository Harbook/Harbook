-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TargetType" ADD VALUE 'WORKSPACE';
ALTER TYPE "TargetType" ADD VALUE 'WORKSPACE_CHAPTER';

-- CreateTable
CREATE TABLE "DiscussionChannel" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "postCapability" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscussionChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscussionThread" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "rootCommentId" TEXT NOT NULL,
    "chapterId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "contextUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscussionThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscussionMention" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscussionMention_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiscussionChannel_workspaceId_sortOrder_idx" ON "DiscussionChannel"("workspaceId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "DiscussionChannel_workspaceId_key_key" ON "DiscussionChannel"("workspaceId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "DiscussionThread_rootCommentId_key" ON "DiscussionThread"("rootCommentId");

-- CreateIndex
CREATE INDEX "DiscussionThread_workspaceId_resolvedAt_idx" ON "DiscussionThread"("workspaceId", "resolvedAt");

-- CreateIndex
CREATE INDEX "DiscussionThread_chapterId_idx" ON "DiscussionThread"("chapterId");

-- CreateIndex
CREATE INDEX "DiscussionMention_userId_createdAt_idx" ON "DiscussionMention"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "DiscussionMention_workspaceId_idx" ON "DiscussionMention"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "DiscussionMention_commentId_userId_key" ON "DiscussionMention"("commentId", "userId");

-- AddForeignKey
ALTER TABLE "DiscussionChannel" ADD CONSTRAINT "DiscussionChannel_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionThread" ADD CONSTRAINT "DiscussionThread_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionThread" ADD CONSTRAINT "DiscussionThread_rootCommentId_fkey" FOREIGN KEY ("rootCommentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionThread" ADD CONSTRAINT "DiscussionThread_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionThread" ADD CONSTRAINT "DiscussionThread_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionMention" ADD CONSTRAINT "DiscussionMention_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionMention" ADD CONSTRAINT "DiscussionMention_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionMention" ADD CONSTRAINT "DiscussionMention_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
