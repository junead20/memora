-- Add unique constraint on email domain (only one org can claim a domain)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Organization_emailDomain_unique'
  ) THEN
    ALTER TABLE "Organization" 
    ADD CONSTRAINT "Organization_emailDomain_unique" UNIQUE ("emailDomain");
  END IF;
END $$;

-- Make emailDomain NOT NULL (every org must have a domain)
UPDATE "Organization" 
SET "emailDomain" = LOWER(SPLIT_PART((SELECT email FROM "User" WHERE "User"."orgId" = "Organization".id ORDER BY "createdAt" LIMIT 1), '@', 2))
WHERE "emailDomain" IS NULL OR "emailDomain" = '';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Organization" WHERE "emailDomain" IS NULL OR "emailDomain" = ''
  ) THEN
    RAISE EXCEPTION 'Some organizations have no email domain. Cannot proceed.';
  END IF;
END $$;

ALTER TABLE "Organization" 
ALTER COLUMN "emailDomain" SET NOT NULL;

-- Create Team/Group table for project-based organization
CREATE TABLE IF NOT EXISTS "Team" (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "orgId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "Team_orgId_idx" ON "Team"("orgId");
CREATE UNIQUE INDEX IF NOT EXISTS "Team_orgId_name_unique" ON "Team"("orgId", LOWER("name"));

-- User-Team membership (many-to-many)
CREATE TABLE IF NOT EXISTS "TeamMember" (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  "teamId" TEXT NOT NULL REFERENCES "Team"(id) ON DELETE CASCADE,
  "joinedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TeamMember_userId_teamId_key'
  ) THEN
    ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_userId_teamId_key" UNIQUE("userId", "teamId");
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "TeamMember_userId_idx" ON "TeamMember"("userId");
CREATE INDEX IF NOT EXISTS "TeamMember_teamId_idx" ON "TeamMember"("teamId");

-- Document-Team associations (a document can be shared with multiple teams)
CREATE TABLE IF NOT EXISTS "DocumentTeam" (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "documentId" TEXT NOT NULL REFERENCES "Document"(id) ON DELETE CASCADE,
  "teamId" TEXT NOT NULL REFERENCES "Team"(id) ON DELETE CASCADE,
  "sharedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DocumentTeam_documentId_teamId_key'
  ) THEN
    ALTER TABLE "DocumentTeam" ADD CONSTRAINT "DocumentTeam_documentId_teamId_key" UNIQUE("documentId", "teamId");
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "DocumentTeam_documentId_idx" ON "DocumentTeam"("documentId");
CREATE INDEX IF NOT EXISTS "DocumentTeam_teamId_idx" ON "DocumentTeam"("teamId");

-- Add team-based access control
-- Keep department for backward compatibility but add teams
-- If a document has teams assigned, only those team members can access it
-- If no teams assigned, department-based access applies (backward compatibility)

-- Create a default "Everyone" team for each organization (matches GENERAL department)
INSERT INTO "Team" ("name", "description", "orgId", "createdAt", "updatedAt")
SELECT 
  'Everyone', 
  'Default team - all organization members', 
  id, 
  NOW(), 
  NOW()
FROM "Organization"
WHERE NOT EXISTS (
  SELECT 1 FROM "Team" WHERE "Team"."orgId" = "Organization".id AND "Team".name = 'Everyone'
);

-- Add all existing users to the "Everyone" team in their org
INSERT INTO "TeamMember" ("userId", "teamId", "joinedAt")
SELECT 
  u.id,
  t.id,
  NOW()
FROM "User" u
JOIN "Team" t ON t."orgId" = u."orgId" AND t.name = 'Everyone'
WHERE u."orgId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "TeamMember" tm WHERE tm."userId" = u.id AND tm."teamId" = t.id
  );
