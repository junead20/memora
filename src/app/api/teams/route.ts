import { requireOrgUser, requireAdmin, jsonError } from "@/lib/api";
import prisma from "@/lib/prisma";
import { z } from "zod";

const department = z.enum(["GENERAL", "ENGINEERING", "HR", "FINANCE", "OPERATIONS", "SALES", "LEGAL"]);
const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  projectName: z.string().trim().min(1).max(100),
  department,
  description: z.string().trim().max(500).optional(),
  managerId: z.string().optional(),
});

export async function GET() {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;
  const workspace = await prisma.organization.findUnique({ where: { id: user.orgId }, select: { createdById: true } });
  const teams = await prisma.team.findMany({
    where: user.role === "ADMIN"
      ? { orgId: user.orgId }
      : {
          orgId: user.orgId,
          OR: [{ managerId: user.id }, { members: { some: { userId: user.id } } }],
        },
    include: {
      _count: { select: { members: true, documents: true, joinRequests: { where: { status: "PENDING" } } } },
      members: { where: { userId: user.id }, select: { id: true } },
      manager: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  return Response.json({ teams: teams.map((team) => ({
    id: team.id,
    name: team.name,
    projectName: team.projectName,
    department: team.department,
    description: team.description,
    status: team.status,
    manager: team.manager,
    memberCount: team._count.members,
    documentCount: team._count.documents,
    pendingJoinRequests: team._count.joinRequests,
    isMember: team.members.length > 0,
    createdAt: team.createdAt.toISOString(),
  })), canApproveTeamRequests: user.role === "ADMIN" && (!workspace?.createdById || workspace.createdById === user.id) });
}

export async function POST(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;
  if (user.role === "ADMIN" || user.role === "VIEWER") {
    return jsonError("Workspace admins approve teams; employees can submit team requests", 403);
  }
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid team details", 400);
  const { name, projectName, department: teamDepartment, description } = parsed.data;

  const existing = await prisma.team.findFirst({
    where: { orgId: user.orgId, name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) return jsonError("A team with this name already exists in the workspace", 409);

  const status = "PENDING" as const;
  if (parsed.data.managerId) return jsonError("The employee requesting the team will lead it after approval", 400);
  const assignedManagerId = user.id;
  const team = await prisma.team.create({
    data: {
      name,
      projectName,
      department: teamDepartment,
      description,
      status,
      managerId: assignedManagerId,
      orgId: user.orgId,
    },
  });

  await prisma.activity.create({
    data: {
      type: "MEMBER_UPDATED",
      userId: user.id,
      orgId: user.orgId,
      details: { action: status === "PENDING" ? "team_requested" : "team_created", teamId: team.id, teamName: name, projectName },
    },
  });
  return Response.json({ team, message: "Team request sent to the workspace admin for approval." }, { status: 201 });
}

const reviewSchema = z.object({ teamId: z.string().min(1), action: z.enum(["approve", "reject"]) });

export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  const parsed = reviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("A team request and approve/reject action are required", 400);
  const workspace = await prisma.organization.findUnique({ where: { id: guard.user.orgId }, select: { createdById: true } });
  if (workspace?.createdById && workspace.createdById !== guard.user.id) return jsonError("Only the workspace creator can approve team requests", 403);
  const { teamId, action } = parsed.data;
  const team = await prisma.team.findFirst({ where: { id: teamId, orgId: guard.user.orgId, status: "PENDING" } });
  if (!team) return jsonError("Pending team request not found", 404);

  await prisma.$transaction(async (tx) => {
    if (action === "approve") {
      await tx.team.update({ where: { id: team.id }, data: { status: "APPROVED" } });
    } else {
      await tx.team.delete({ where: { id: team.id } });
    }
    if (action === "approve" && team.managerId) {
      await tx.teamMember.upsert({
        where: { userId_teamId: { userId: team.managerId, teamId: team.id } },
        create: { userId: team.managerId, teamId: team.id },
        update: {},
      });
    }
    if (team.managerId) await tx.user.update({ where: { id: team.managerId }, data: { roleApproved: true } });
    await tx.activity.create({
      data: {
        type: action === "approve" ? "ROLE_APPROVED" : "ROLE_REJECTED",
        userId: guard.user.id,
        orgId: guard.user.orgId,
        details: { action: action === "approve" ? "team_approved" : "team_rejected", teamId: team.id, teamName: team.name, managerId: team.managerId },
      },
    });
  });
  return Response.json({ message: action === "approve" ? "Team request approved." : "Team request rejected; the team was not created." });
}
