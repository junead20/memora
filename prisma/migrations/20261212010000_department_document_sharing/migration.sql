ALTER TABLE "Document"
  ADD COLUMN "sharedWithDepartments" "public"."Department"[] NOT NULL DEFAULT ARRAY[]::"public"."Department"[];

CREATE UNIQUE INDEX "User_one_active_admin_per_organization_key"
  ON "User" ("orgId")
  WHERE "role" = 'ADMIN' AND "passwordHash" IS NOT NULL AND "orgId" IS NOT NULL;
