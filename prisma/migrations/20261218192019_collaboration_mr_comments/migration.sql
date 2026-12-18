-- AlterEnum
ALTER TYPE "TargetType" ADD VALUE 'MERGE_REQUEST';

-- CreateTable
CREATE TABLE "CommentAnchor" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "mergeRequestId" TEXT NOT NULL,
    "blockKey" TEXT,
    "blockText" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommentAnchor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommentAnchor_commentId_key" ON "CommentAnchor"("commentId");

-- CreateIndex
CREATE INDEX "CommentAnchor_mergeRequestId_blockKey_idx" ON "CommentAnchor"("mergeRequestId", "blockKey");

-- AddForeignKey
ALTER TABLE "CommentAnchor" ADD CONSTRAINT "CommentAnchor_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentAnchor" ADD CONSTRAINT "CommentAnchor_mergeRequestId_fkey" FOREIGN KEY ("mergeRequestId") REFERENCES "MergeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentAnchor" ADD CONSTRAINT "CommentAnchor_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
