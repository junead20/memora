// SQL fragments for team-based access control in retrieval queries
// 
// Workspace admins can read all documents. Everyone else is scoped to approved
// documents assigned to a team they belong to.

import type { RetrievalScope } from "./retrieval-core";

/**
 * Builds the WHERE clause fragment for team-aware access control.
 * Returns { sql, params } where params are additional bind parameters.
 */
export function buildTeamAccessWhere(scope: Pick<RetrievalScope, "teamIds" | "departments">, baseParamIndex: number): {
  sql: string;
  params: unknown[];
} {
  const params: unknown[] = [];
  let paramIdx = baseParamIndex;
  if (scope.teamIds === null && scope.departments === null) return { sql: "", params };

  const access: string[] = [];
  if (scope.teamIds !== null && scope.teamIds.length > 0) {
    access.push(`EXISTS (
      SELECT 1 FROM "DocumentTeam" dt
      JOIN "Team" t ON t.id = dt."teamId" AND t.status = 'APPROVED'
      WHERE dt."documentId" = d.id AND dt."teamId" = ANY($${paramIdx}::text[])
    )`);
    params.push(scope.teamIds);
    paramIdx += 1;
  }
  if (scope.departments !== null && scope.departments.length > 0) {
    access.push(`d."sharedWithDepartments" && $${paramIdx}::"public"."Department"[]`);
    params.push(scope.departments);
  }
  return { sql: access.length ? `AND (${access.join(" OR ")})` : "AND FALSE", params };
}

/**
 * Returns the full parameter array for a team-aware query.
 * Base params: [orgId, tsquery/vector/etc, limit]
 * Team params: appended after base params
 */
export function mergeParams(baseParams: unknown[], teamAccess: { params: unknown[] }): unknown[] {
  return [...baseParams, ...teamAccess.params];
}
