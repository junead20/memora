-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityType" ADD VALUE 'ROLE_REQUESTED';
ALTER TYPE "ActivityType" ADD VALUE 'ROLE_APPROVED';
ALTER TYPE "ActivityType" ADD VALUE 'ROLE_REJECTED';

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'MANAGER';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "requestedRole" "Role",
ADD COLUMN     "roleApproved" BOOLEAN NOT NULL DEFAULT true;
