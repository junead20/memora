-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityType" ADD VALUE 'MEMBER_UPDATED';
ALTER TYPE "ActivityType" ADD VALUE 'MEMBER_REMOVED';
ALTER TYPE "ActivityType" ADD VALUE 'SETTINGS_UPDATED';
ALTER TYPE "ActivityType" ADD VALUE 'DOCUMENT_REINDEXED';

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "orgId" TEXT;

-- AlterTable
ALTER TABLE "Chunk" ADD COLUMN     "tsv" tsvector,
DROP COLUMN "embedding",
ADD COLUMN     "embedding" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[];

-- AlterTable
ALTER TABLE "Conversation" ALTER COLUMN "title" SET NOT NULL;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "embeddingModel" TEXT,
ADD COLUMN     "fileName" TEXT,
ADD COLUMN     "fileSize" INTEGER,
ADD COLUMN     "mimeType" TEXT,
ADD COLUMN     "pageCount" INTEGER,
ADD COLUMN     "reviewedById" TEXT,
ADD COLUMN     "wordCount" INTEGER,
ALTER COLUMN "fileHash" SET NOT NULL;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "parts" JSONB;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "autoApprove" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "chunkOverlap" INTEGER NOT NULL DEFAULT 150,
ADD COLUMN     "chunkSize" INTEGER NOT NULL DEFAULT 1000;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "inviteExpiresAt" TIMESTAMP(3),
ADD COLUMN     "inviteTokenHash" TEXT,
ADD COLUMN     "invitedById" TEXT,
ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Activity_orgId_createdAt_idx" ON "Activity"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "Activity_userId_idx" ON "Activity"("userId");

-- CreateIndex
CREATE INDEX "Chunk_documentId_idx" ON "Chunk"("documentId");

-- CreateIndex
CREATE INDEX "Chunk_tsv_idx" ON "Chunk" USING GIN ("tsv");

-- CreateIndex
CREATE INDEX "Conversation_userId_updatedAt_idx" ON "Conversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "Document_orgId_status_department_idx" ON "Document"("orgId", "status", "department");

-- CreateIndex
CREATE INDEX "Document_orgId_createdAt_idx" ON "Document"("orgId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Document_orgId_fileHash_key" ON "Document"("orgId", "fileHash");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_inviteTokenHash_key" ON "User"("inviteTokenHash");

-- CreateIndex
CREATE INDEX "User_orgId_idx" ON "User"("orgId");

