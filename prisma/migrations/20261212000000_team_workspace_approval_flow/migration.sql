CREATE TYPE "TeamStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "TeamJoinStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "Organization" ADD COLUMN "createdById" TEXT;
CREATE INDEX "Organization_createdById_idx" ON "Organization"("createdById");
ALTER TABLE "Organization"
  ADD CONSTRAINT "Organization_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Team"
  ADD COLUMN "projectName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "department" "Department" NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN "status" "TeamStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "managerId" TEXT;

CREATE INDEX "Team_managerId_idx" ON "Team"("managerId");
ALTER TABLE "Team"
  ADD CONSTRAINT "Team_managerId_fkey"
  FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The legacy Everyone team conflicts with project-level isolation. Its documents
-- become admin-only until explicitly assigned to an approved team.
DELETE FROM "DocumentTeam" WHERE "teamId" IN (SELECT id FROM "Team" WHERE name = 'Everyone');
DELETE FROM "TeamMember" WHERE "teamId" IN (SELECT id FROM "Team" WHERE name = 'Everyone');
DELETE FROM "Team" WHERE name = 'Everyone';

-- A document belongs to one project team at a time; admins can still see unassigned documents.
DELETE FROM "DocumentTeam" a USING "DocumentTeam" b
WHERE a."documentId" = b."documentId" AND a.id > b.id;
CREATE UNIQUE INDEX "DocumentTeam_documentId_key" ON "DocumentTeam"("documentId");

CREATE TABLE "TeamJoinRequest" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "teamId" TEXT NOT NULL,
  "status" "TeamJoinStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  CONSTRAINT "TeamJoinRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TeamJoinRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TeamJoinRequest_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TeamJoinRequest_userId_teamId_key" ON "TeamJoinRequest"("userId", "teamId");
CREATE INDEX "TeamJoinRequest_teamId_status_createdAt_idx" ON "TeamJoinRequest"("teamId", "status", "createdAt");
