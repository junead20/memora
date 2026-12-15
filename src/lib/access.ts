// Document access rules — the single source of truth for "who can see what".
// Every route that reads or mutates documents must go through these helpers.
import type { Prisma } from "../generated/prisma/client";
import type { Role, Department, DocumentStatus } from "../generated/prisma/enums";
import type { SessionUser } from "./api";

/** Access context for org-scoped helpers (orgId is guaranteed non-null by the route guards). */
export type AccessContext = Pick<SessionUser, "id" | "role" | "department"> & { orgId: string };

/** The subset of document fields access rules need. */
export interface DocumentRef {
  id: string;
  orgId: string;
  userId: string | null;
  status: DocumentStatus;
  department: Department;
  sharedWithDepartments?: Department[];
}

/**
 * Library visibility with team-based access:
 *  - Workspace admins see every document in the organization.
 *  - Other users see approved team documents plus documents explicitly shared with their department.
 */
export function libraryWhere(user: AccessContext): Prisma.DocumentWhereInput {
  if (user.role === "ADMIN") return { orgId: user.orgId };

  return {
    orgId: user.orgId,
    status: "APPROVED",
    OR: [
      { teams: { some: { team: { status: "APPROVED", members: { some: { userId: user.id } } } } } },
      { sharedWithDepartments: { has: user.department } },
    ],
  };
}

/** True when the user may open a document they can already see in the library. */
export function canViewDocument(user: AccessContext, doc: DocumentRef & { teams?: { team: { status: string; members: { userId: string }[] } }[] }): boolean {
  if (doc.orgId !== user.orgId) return false;
  if (user.role === "ADMIN") return true;
  return doc.status === "APPROVED" && (
    Boolean(doc.teams?.some((dt) => dt.team.status === "APPROVED" && dt.team.members.some((m) => m.userId === user.id))) ||
    Boolean(doc.sharedWithDepartments?.includes(user.department))
  );
}

/** Only the uploader, manager, or an admin may delete a document. */
export function canDeleteDocument(user: AccessContext, doc: DocumentRef & { teams?: { team: { managerId: string | null } }[] }): boolean {
  return doc.orgId === user.orgId && (user.role === "ADMIN" || doc.userId === user.id || Boolean(doc.teams?.some((team) => team.team.managerId === user.id)));
}

/** Members may file knowledge into their own department or GENERAL; admins anywhere. */
export function canFileIntoDepartment(user: AccessContext, department: Department): boolean {
  return department === user.department || user.role === "ADMIN";
}

/** Role capabilities used by both the API and the sidebar. */
export function capabilities(role: Role) {
  return {
    upload: role !== "VIEWER",
    chat: true,
    deleteAnyDocument: role === "ADMIN",
    review: role === "ADMIN",
    manageTeam: role !== "VIEWER",
    analytics: role === "ADMIN",
    orgSettings: role === "ADMIN",
  };
}
