-- CreateEnum
CREATE TYPE "ChapterWorkflowStatus" AS ENUM ('NOT_STARTED', 'ASSIGNED', 'DRAFT', 'IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AssignmentPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'SUBMITTED', 'CHANGES_REQUESTED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ChapterCollaboration" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "workflowStatus" "ChapterWorkflowStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "description" TEXT,
    "saveCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterCollaboration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterReviewer" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChapterReviewer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterAssignment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chapterId" TEXT,
    "assigneeId" TEXT NOT NULL,
    "assignerId" TEXT NOT NULL,
    "reviewerId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "deliverables" TEXT,
    "instructions" TEXT,
    "deadline" TIMESTAMP(3),
    "priority" "AssignmentPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "AssignmentStatus" NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "contentText" TEXT NOT NULL DEFAULT '',
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChapterRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChapterCollaboration_chapterId_key" ON "ChapterCollaboration"("chapterId");

-- CreateIndex
CREATE INDEX "ChapterCollaboration_workspaceId_workflowStatus_idx" ON "ChapterCollaboration"("workspaceId", "workflowStatus");

-- CreateIndex
CREATE INDEX "ChapterReviewer_workspaceId_idx" ON "ChapterReviewer"("workspaceId");

-- CreateIndex
CREATE INDEX "ChapterReviewer_userId_idx" ON "ChapterReviewer"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterReviewer_chapterId_userId_key" ON "ChapterReviewer"("chapterId", "userId");

-- CreateIndex
CREATE INDEX "ChapterAssignment_workspaceId_status_idx" ON "ChapterAssignment"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "ChapterAssignment_assigneeId_status_idx" ON "ChapterAssignment"("assigneeId", "status");

-- CreateIndex
CREATE INDEX "ChapterAssignment_deadline_idx" ON "ChapterAssignment"("deadline");

-- CreateIndex
CREATE INDEX "ChapterRevision_chapterId_createdAt_idx" ON "ChapterRevision"("chapterId", "createdAt");

-- CreateIndex
CREATE INDEX "ChapterRevision_workspaceId_createdAt_idx" ON "ChapterRevision"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterRevision_chapterId_version_key" ON "ChapterRevision"("chapterId", "version");

-- AddForeignKey
ALTER TABLE "ChapterCollaboration" ADD CONSTRAINT "ChapterCollaboration_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterCollaboration" ADD CONSTRAINT "ChapterCollaboration_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterCollaboration" ADD CONSTRAINT "ChapterCollaboration_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterReviewer" ADD CONSTRAINT "ChapterReviewer_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterReviewer" ADD CONSTRAINT "ChapterReviewer_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterReviewer" ADD CONSTRAINT "ChapterReviewer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterAssignment" ADD CONSTRAINT "ChapterAssignment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterAssignment" ADD CONSTRAINT "ChapterAssignment_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterAssignment" ADD CONSTRAINT "ChapterAssignment_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterAssignment" ADD CONSTRAINT "ChapterAssignment_assignerId_fkey" FOREIGN KEY ("assignerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterAssignment" ADD CONSTRAINT "ChapterAssignment_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterRevision" ADD CONSTRAINT "ChapterRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CollaborationWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterRevision" ADD CONSTRAINT "ChapterRevision_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterRevision" ADD CONSTRAINT "ChapterRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
