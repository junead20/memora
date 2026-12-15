import { requireOrgUser, jsonError } from "@/lib/api";
import prisma from "@/lib/prisma";
import { z } from "zod";

async function authorizedTeamManager(teamId: string, user: { id: string; orgId: string; role: string }) {
  return prisma.team.findFirst({
    where: {
      id: teamId,
      orgId: user.orgId,
      managerId: user.id,
    },
    select: { id: true, name: true, status: true },
  });
}

export async function GET(_req: Request, { params }: { params: Promise<{ teamId: string }> }) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const { teamId } = await params;
  const team = await authorizedTeamManager(teamId, guard.user);
  if (!team) return jsonError("Team not found or you cannot manage it", 404);
  const requests = await prisma.teamJoinRequest.findMany({
    where: { teamId, status: "PENDING" },
    include: { user: { select: { id: true, name: true, email: true, department: true, createdAt: true } } },
    orderBy: { createdAt: "asc" },
  });
  return Response.json({ requests: requests.map(({ user, ...request }) => ({ ...request, user })) });
}

const actionSchema = z.object({ requestId: z.string().min(1), action: z.enum(["approve", "reject"]) });

export async function POST(req: Request, { params }: { params: Promise<{ teamId: string }> }) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const { teamId } = await params;
  const team = await authorizedTeamManager(teamId, guard.user);
  if (!team || team.status !== "APPROVED") return jsonError("Team not found or not approved", 404);
  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("A request and approve/reject action are required", 400);
  const { requestId, action } = parsed.data;
  const request = await prisma.teamJoinRequest.findFirst({
    where: { id: requestId, teamId, status: "PENDING" },
    select: { id: true, userId: true },
  });
  if (!request) return jsonError("Pending join request not found", 404);

  await prisma.$transaction(async (tx) => {
    await tx.teamJoinRequest.update({
      where: { id: request.id },
      data: { status: action === "approve" ? "APPROVED" : "REJECTED", reviewedAt: new Date() },
    });
    if (action === "approve") {
      await tx.teamMember.upsert({
        where: { userId_teamId: { userId: request.userId, teamId } },
        create: { userId: request.userId, teamId },
        update: {},
      });
    }
    const otherPending = await tx.teamJoinRequest.count({ where: { userId: request.userId, status: "PENDING", id: { not: request.id } } });
    await tx.user.update({ where: { id: request.userId }, data: { roleApproved: action === "approve" || otherPending === 0 } });
    await tx.activity.create({
      data: {
        type: action === "approve" ? "ROLE_APPROVED" : "ROLE_REJECTED",
        userId: guard.user.id,
        orgId: guard.user.orgId,
        details: { action: `team_member_${action === "approve" ? "approved" : "rejected"}`, teamId, requestId, memberId: request.userId },
      },
    });
  });
  return Response.json({ message: action === "approve" ? "Member approved and added to the team." : "Join request rejected." });
}
