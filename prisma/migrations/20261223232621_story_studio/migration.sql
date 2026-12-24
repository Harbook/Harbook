-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "mediaAnimation" TEXT,
ADD COLUMN     "mediaFilter" TEXT,
ADD COLUMN     "musicTrack" TEXT,
ADD COLUMN     "stickers" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "textColor" TEXT,
ADD COLUMN     "textFont" TEXT;
