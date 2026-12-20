-- CreateEnum
CREATE TYPE "StoryVisibility" AS ENUM ('PUBLIC', 'FOLLOWERS', 'PRIVATE');

-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "visibility" "StoryVisibility" NOT NULL DEFAULT 'FOLLOWERS';

-- CreateIndex
CREATE INDEX "Story_visibility_expiresAt_idx" ON "Story"("visibility", "expiresAt");
