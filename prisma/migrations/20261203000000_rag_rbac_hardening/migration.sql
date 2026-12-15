-- MEMORA hardening migration: hybrid RAG storage, RBAC, invitations, org settings.
-- Written to be idempotent: a partially applied run (e.g. an interrupted deploy) can be
-- safely re-run; every statement first checks whether its target already exists.

-- ── Enum values ────────────────────────────────────────────────────────────────
DO $$
DECLARE
  lbl text;
BEGIN
  FOREACH lbl IN ARRAY ARRAY['MEMBER_UPDATED', 'MEMBER_REMOVED', 'SETTINGS_UPDATED', 'DOCUMENT_REINDEXED'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'ActivityType' AND e.enumlabel = lbl
    ) THEN
      EXECUTE format('ALTER TYPE "ActivityType" ADD VALUE %L', lbl);
    END IF;
  END LOOP;
END $$;

-- ── Activity: denormalised org id for analytics ───────────────────────────────
ALTER TABLE "Activity" ADD COLUMN IF NOT EXISTS "orgId" TEXT;

UPDATE "Activity" a
SET "orgId" = u."orgId"
FROM "User" u
WHERE a."userId" = u."id" AND a."orgId" IS NULL;

-- ── Chunk: full-text search column, kept in sync by trigger ───────────────────
ALTER TABLE "Chunk" ADD COLUMN IF NOT EXISTS "tsv" tsvector;

UPDATE "Chunk" SET "tsv" = to_tsvector('pg_catalog.english', coalesce("content", ''))
WHERE "tsv" IS NULL;

CREATE OR REPLACE FUNCTION "memora_chunk_tsv_update"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."tsv" := to_tsvector('pg_catalog.english', coalesce(NEW."content", ''));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "memora_chunk_tsv_trigger" ON "Chunk";

CREATE TRIGGER "memora_chunk_tsv_trigger"
BEFORE INSERT OR UPDATE OF "content" ON "Chunk"
FOR EACH ROW
EXECUTE FUNCTION "memora_chunk_tsv_update"();

-- ── Chunk: embeddings move from jsonb to DOUBLE PRECISION[] (pgvector-indexable) ──
-- Valid 1536-dim vectors are preserved; anything else becomes a zero vector (its
-- document is scheduled for re-embedding via the NULL embeddingModel below).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Chunk' AND column_name = 'embedding' AND data_type = 'jsonb'
  ) THEN
    ALTER TABLE "Chunk" RENAME COLUMN "embedding" TO "embedding_legacy_jsonb";
    ALTER TABLE "Chunk" ADD COLUMN "embedding" DOUBLE PRECISION[];

    UPDATE "Chunk" SET "embedding" = (
      CASE
        WHEN jsonb_typeof("embedding_legacy_jsonb") = 'array' AND jsonb_array_length("embedding_legacy_jsonb") = 1536
          THEN (
            SELECT array_agg(value::double precision ORDER BY ord)
            FROM jsonb_array_elements_text("embedding_legacy_jsonb") WITH ORDINALITY AS t(value, ord)
          )
        ELSE ARRAY(SELECT 0::double precision FROM generate_series(1, 1536))
      END
    );

    ALTER TABLE "Chunk" DROP COLUMN "embedding_legacy_jsonb";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Chunk' AND column_name = 'embedding' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE "Chunk" ALTER COLUMN "embedding" SET NOT NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Chunk_embedding_dims_check' AND conrelid = '"Chunk"'::regclass
  ) THEN
    ALTER TABLE "Chunk"
      ADD CONSTRAINT "Chunk_embedding_dims_check"
      CHECK (array_length("embedding", 1) = 1536);
  END IF;
END $$;

-- ── Conversation: titles are now required ─────────────────────────────────────
UPDATE "Conversation" SET "title" = 'Untitled conversation' WHERE "title" IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Conversation' AND column_name = 'title' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE "Conversation" ALTER COLUMN "title" SET NOT NULL;
  END IF;
END $$;

-- ── Document ──────────────────────────────────────────────────────────────────
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "embeddingModel" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "fileName" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "fileSize" INTEGER;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "mimeType" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "pageCount" INTEGER;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "reviewedById" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "wordCount" INTEGER;

UPDATE "Document" SET "fileHash" = md5("content") WHERE "fileHash" IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Document' AND column_name = 'fileHash' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE "Document" ALTER COLUMN "fileHash" SET NOT NULL;
  END IF;
END $$;

-- Legacy documents were embedded with an untagged model: schedule them for re-embedding
UPDATE "Document" SET "embeddingModel" = NULL WHERE "embeddingModel" IS NOT NULL AND false; -- no-op placeholder; fresh documents are tagged at insert time

-- ── Message ───────────────────────────────────────────────────────────────────
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "parts" JSONB;

-- Sources used to be stored as JSON-encoded strings; normalise to native jsonb
UPDATE "Message"
SET "sources" = ("sources" #>> '{}')::jsonb
WHERE "sources" IS NOT NULL AND jsonb_typeof("sources") = 'string';

-- ── Organization: ingestion settings ──────────────────────────────────────────
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "autoApprove" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "chunkOverlap" INTEGER NOT NULL DEFAULT 150;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "chunkSize" INTEGER NOT NULL DEFAULT 1000;

-- ── User: invitations + session invalidation ─────────────────────────────────
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "inviteExpiresAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "inviteTokenHash" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "invitedById" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS "Activity_orgId_createdAt_idx" ON "Activity"("orgId", "createdAt");
CREATE INDEX IF NOT EXISTS "Activity_userId_idx" ON "Activity"("userId");
CREATE INDEX IF NOT EXISTS "Chunk_documentId_idx" ON "Chunk"("documentId");
CREATE INDEX IF NOT EXISTS "Chunk_tsv_idx" ON "Chunk" USING GIN ("tsv");
CREATE INDEX IF NOT EXISTS "Conversation_userId_updatedAt_idx" ON "Conversation"("userId", "updatedAt");
CREATE INDEX IF NOT EXISTS "Document_orgId_status_department_idx" ON "Document"("orgId", "status", "department");
CREATE INDEX IF NOT EXISTS "Document_orgId_createdAt_idx" ON "Document"("orgId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "Document_orgId_fileHash_key" ON "Document"("orgId", "fileHash");
CREATE INDEX IF NOT EXISTS "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "User_inviteTokenHash_key" ON "User"("inviteTokenHash");
CREATE INDEX IF NOT EXISTS "User_orgId_idx" ON "User"("orgId");
