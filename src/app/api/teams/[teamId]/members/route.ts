// Team member management - Add/remove users from teams
import { requireOrgUser, jsonError } from "@/lib/api";
import prisma from "@/lib/prisma";
import { z } from "zod";

const memberSchema = z.object({
  userId: z.string().cuid(),
});

// GET /api/teams/[teamId]/members - List team members
export async function GET(
  req: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const { teamId } = await params;

  const team = await prisma.team.findFirst({
    where: { id: teamId, orgId: user.orgId, ...(user.role === "ADMIN" ? {} : { OR: [{ managerId: user.id }, { members: { some: { userId: user.id } } }] }) },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              department: true,
            },
          },
        },
        orderBy: { joinedAt: 'asc' },
      },
    },
  });

  if (!team) {
    return jsonError("Team not found", 404);
  }

  return Response.json({
    members: team.members.map((m) => ({
      id: m.id,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      role: m.user.role,
      department: m.user.department,
      joinedAt: m.joinedAt,
    })),
  });
}

// POST /api/teams/[teamId]/members - Add member to team (Admin only)
export async function POST(
  req: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  if (user.role !== "ADMIN") {
    return jsonError("Only administrators can manage team members", 403);
  }

  const { teamId } = await params;

  const body = await req.json().catch(() => null);
  const parsed = memberSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid request", 400);
  }

  const { userId } = parsed.data;

  // Verify team exists in user's org
  const team = await prisma.team.findFirst({
    where: { id: teamId, orgId: user.orgId },
    select: { id: true, name: true },
  });

  if (!team) {
    return jsonError("Team not found", 404);
  }

  // Verify target user exists in same org
  const targetUser = await prisma.user.findFirst({
    where: { id: userId, orgId: user.orgId },
    select: { id: true, name: true, email: true },
  });

  if (!targetUser) {
    return jsonError("User not found in your organization", 404);
  }

  // Check if already a member
  const existing = await prisma.teamMember.findUnique({
    where: {
      userId_teamId: { userId, teamId },
    },
  });

  if (existing) {
    return jsonError("User is already a member of this team", 409);
  }

  const membership = await prisma.teamMember.create({
    data: {
      userId,
      teamId,
    },
  });

  await prisma.activity.create({
    data: {
      type: "MEMBER_UPDATED",
      userId: user.id,
      orgId: user.orgId,
      details: {
        action: "team_member_added",
        teamId,
        teamName: team.name,
        addedUserId: userId,
        addedUserEmail: targetUser.email,
      },
    },
  });

  return Response.json({
    membership: {
      id: membership.id,
      userId: membership.userId,
      teamId: membership.teamId,
      joinedAt: membership.joinedAt,
    },
  }, { status: 201 });
}

// DELETE /api/teams/[teamId]/members?userId=xxx - Remove member from team
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  if (user.role !== "ADMIN") {
    return jsonError("Only administrators can manage team members", 403);
  }

  const { teamId } = await params;
  const url = new URL(req.url);
  const userId = url.searchParams.get("userId");

  if (!userId) {
    return jsonError("userId query parameter is required", 400);
  }

  // Verify the team exists in this workspace.
  const team = await prisma.team.findFirst({
    where: { id: teamId, orgId: user.orgId },
    select: { id: true, name: true },
  });

  if (!team) {
    return jsonError("Team not found", 404);
  }

  const membership = await prisma.teamMember.findUnique({
    where: {
      userId_teamId: { userId, teamId },
    },
  });

  if (!membership) {
    return jsonError("User is not a member of this team", 404);
  }

  await prisma.teamMember.delete({
    where: { id: membership.id },
  });

  await prisma.activity.create({
    data: {
      type: "MEMBER_UPDATED",
      userId: user.id,
      orgId: user.orgId,
      details: {
        action: "team_member_removed",
        teamId,
        teamName: team.name,
        removedUserId: userId,
      },
    },
  });

  return Response.json({ success: true });
}
