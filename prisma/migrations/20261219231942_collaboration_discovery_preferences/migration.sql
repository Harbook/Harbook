-- CreateEnum
CREATE TYPE "CollaborationFeedFrequency" AS ENUM ('OFF', 'LOW', 'NORMAL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OpportunityInteractionKind" ADD VALUE 'SHOW_LESS';
ALTER TYPE "OpportunityInteractionKind" ADD VALUE 'HIDE_PROJECT';

-- AlterTable
ALTER TABLE "OpportunityInteraction" ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "ownerId" TEXT;

-- CreateTable
CREATE TABLE "UserCollaborationPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "preferredRoles" TEXT[],
    "preferredCategoryIds" TEXT[],
    "skills" TEXT[],
    "projectTypes" TEXT[],
    "feedFrequency" "CollaborationFeedFrequency" NOT NULL DEFAULT 'NORMAL',
    "allowInvitations" BOOLEAN NOT NULL DEFAULT true,
    "showInSuggestions" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnMatch" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserCollaborationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserCollaborationPreference_userId_key" ON "UserCollaborationPreference"("userId");

-- CreateIndex
CREATE INDEX "UserCollaborationPreference_isEnabled_showInSuggestions_all_idx" ON "UserCollaborationPreference"("isEnabled", "showInSuggestions", "allowInvitations");

-- AddForeignKey
ALTER TABLE "UserCollaborationPreference" ADD CONSTRAINT "UserCollaborationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
