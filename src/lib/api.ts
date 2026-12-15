// Route-handler helpers: session access + typed auth guards + JSON errors.
// Every API route resolves the session here instead of trusting the JWT blindly —
// the JWT callback refreshes role/department/orgId from the database on each request,
// so role changes and removals take effect immediately (see src/auth.ts).
import { NextResponse } from "next/server";
import { auth } from "../auth";
import type { Role, Department } from "../generated/prisma/enums";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  department: Department;
  orgId: string | null;
}

/** A user that is guaranteed to belong to an organization. */
export type OrgUser = SessionUser & { orgId: string };

export type Guard<T> = { user: T } | { error: NextResponse };

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    role: user.role,
    department: user.department,
    orgId: user.orgId ?? null,
  };
}

/** Authenticated user that belongs to an organization (required for all workspace APIs). */
export async function requireOrgUser(): Promise<Guard<OrgUser>> {
  const user = await getSessionUser();
  if (!user) return { error: jsonError("Unauthorized", 401) };
  if (!user.orgId) return { error: jsonError("No organization associated with this account", 400) };
  return { user: user as OrgUser };
}

export async function requireAdmin(): Promise<Guard<OrgUser>> {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard;
  if (guard.user.role !== "ADMIN") return { error: jsonError("Forbidden: Admins only", 403) };
  return guard;
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
