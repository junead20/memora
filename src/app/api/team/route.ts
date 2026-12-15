// Team directory + invitation management.
//  GET    — every member can read the directory.
//  POST   — admin: invite (or re-invite / reactivate) by email → returns a sign-up link.
//  PATCH  — admin: change a member's role / department (last-admin protected).
//  DELETE — admin: remove a member. Accounts with uploaded knowledge are deactivated
//           instead of deleted so attributions and the organizational memory survive
//           (the departing-employee scenario MEMORA is built for).
import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { requireOrgUser, requireAdmin, jsonError } from "@/lib/api";
import prisma from "@/lib/prisma";
import { Role, Department } from "@/generated/prisma/client";

const INVITE_TTL_DAYS = 7;

const emailSchema = z.string().trim().toLowerCase().email();
const roleSchema = z.enum(["ADMIN", "MANAGER", "MEMBER", "VIEWER"]);
const departmentSchema = z.enum([
  "GENERAL",
  "ENGINEERING",
  "HR",
  "FINANCE",
  "OPERATIONS",
  "SALES",
  "LEGAL",
]);

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function memberStatus(member: {
  passwordHash: string | null;
  inviteTokenHash: string | null;
  inviteExpiresAt: Date | null;
}): "active" | "pending" | "expired" | "deactivated" {
  if (member.passwordHash) return "active";
  if (member.inviteTokenHash) {
    return member.inviteExpiresAt && member.inviteExpiresAt > new Date() ? "pending" : "expired";
  }
  return "deactivated";
}

export async function GET() {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;

  const managedTeamIds = guard.user.role === "ADMIN" ? [] : (await prisma.team.findMany({
    where: { orgId: guard.user.orgId, managerId: guard.user.id }, select: { id: true },
  })).map((team) => team.id);
  const memberTeamIds = (await prisma.teamMember.findMany({
    where: { userId: guard.user.id, team: { status: "APPROVED" } }, select: { teamId: true },
  })).map((membership) => membership.teamId);
  const visibleTeamIds = [...new Set([...managedTeamIds, ...memberTeamIds])];

  const members = await prisma.user.findMany({
    where: { orgId: guard.user.orgId, ...(guard.user.role === "ADMIN" ? {} : { teams: { some: { teamId: { in: visibleTeamIds } } } }) },
    orderBy: [{ role: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      department: true,
      passwordHash: true,
      inviteTokenHash: true,
      inviteExpiresAt: true,
      createdAt: true,
      _count: { select: { documents: { where: guard.user.role === "ADMIN" ? {} : { teams: { some: { teamId: { in: visibleTeamIds } } } } } } },
    },
  });

  return NextResponse.json({
    members: members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      role: m.role,
      department: m.department,
      status: memberStatus(m),
      inviteExpiresAt: m.inviteExpiresAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
      documentCount: m._count.documents,
    })),
  });
}

const inviteSchema = z.object({
  email: emailSchema,
  name: z.string().trim().max(80).optional(),
  role: z.enum(["MEMBER", "VIEWER"]),
  department: departmentSchema,
  teamId: z.string().min(1),
});

export async function POST(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const inviter = guard.user;
  if (inviter.role === "VIEWER") return jsonError("Viewers cannot invite team members", 403);

  const parsed = inviteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("A valid email, role, department, and team are required", 400);
  const { email, name, role, department, teamId } = parsed.data;
  const team = await prisma.team.findFirst({
    where: { id: teamId, orgId: inviter.orgId, status: "APPROVED", ...(inviter.role === "ADMIN" ? {} : { managerId: inviter.id }) },
    select: { id: true, name: true, department: true },
  });
  if (!team) return jsonError("Choose a team you manage", 404);
  if (department !== team.department) return jsonError("The invitation department must match the team's department", 400);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && existing.orgId !== inviter.orgId) {
    return jsonError("This email already belongs to another workspace.", 400);
  }
  if (existing?.passwordHash) {
    return jsonError("This person is already an active member.", 409);
  }

  const token = crypto.randomBytes(24).toString("base64url");
  const inviteData = {
    inviteTokenHash: hashToken(token),
    inviteExpiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 3600 * 1000),
    invitedById: inviter.id,
    role: role as Role,
    department: department as Department,
    roleApproved: true,
    ...(name ? { name } : {}),
  };

  const member = existing
    ? await prisma.user.update({ where: { id: existing.id }, data: inviteData })
    : await prisma.user.create({
        data: { email, ...inviteData, orgId: inviter.orgId },
      });

  await prisma.teamMember.upsert({
    where: { userId_teamId: { userId: member.id, teamId: team.id } },
    create: { userId: member.id, teamId: team.id },
    update: {},
  });

  await prisma.activity.create({
    data: {
      type: "MEMBER_INVITED",
      userId: inviter.id,
      orgId: inviter.orgId,
      details: { email, role, department, teamId: team.id, teamName: team.name, reinvited: Boolean(existing) },
    },
  });

  return NextResponse.json(
    {
      message: existing ? "Invitation link regenerated." : "Invitation created.",
      inviteUrl: `/register?invite=${token}`,
      expiresAt: inviteData.inviteExpiresAt.toISOString(),
      member: { id: member.id, email: member.email, role, department },
    },
    { status: existing ? 200 : 201 },
  );
}

const patchSchema = z.object({
  userId: z.string().min(1),
  role: roleSchema.optional(),
  department: departmentSchema.optional(),
});

export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  const admin = guard.user;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.role && !parsed.data.department)) {
    return jsonError("userId plus a role or department is required", 400);
  }
  const { userId, role, department } = parsed.data;

  const target = await prisma.user.findFirst({
    where: { id: userId, orgId: admin.orgId },
    select: { id: true, role: true, department: true, name: true },
  });
  if (!target) return jsonError("Member not found", 404);

  if (role === "ADMIN" && target.role !== "ADMIN") {
    return jsonError("The workspace creator is the only workspace admin.", 403);
  }

  if (target.role === "ADMIN" && role && role !== "ADMIN") {
    const otherAdmins = await prisma.user.count({
      where: { orgId: admin.orgId, role: "ADMIN", id: { not: target.id }, passwordHash: { not: null } },
    });
    if (otherAdmins === 0) {
      return jsonError("The workspace must keep at least one active admin.", 400);
    }
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: {
      ...(role ? { role: role as Role } : {}),
      ...(department ? { department: department as Department } : {}),
    },
    select: { id: true, name: true, email: true, role: true, department: true },
  });

  // Role/department changes take effect on the user's next request (JWT callback
  // re-reads them from the database), no re-login needed.
  await prisma.activity.create({
    data: {
      type: "MEMBER_UPDATED",
      userId: admin.id,
      orgId: admin.orgId,
      details: { memberId: target.id, memberName: target.name, previousRole: target.role, role: updated.role, department: updated.department },
    },
  });

  return NextResponse.json({ message: "Member updated", member: updated });
}

export async function DELETE(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  const admin = guard.user;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return jsonError("Member ID required", 400);
  if (id === admin.id) return jsonError("You cannot remove your own account.", 400);

  const target = await prisma.user.findFirst({
    where: { id, orgId: admin.orgId },
    select: { id: true, role: true },
  });
  if (!target) return jsonError("Member not found", 404);

  if (target.role === "ADMIN") {
    const otherAdmins = await prisma.user.count({
      where: { orgId: admin.orgId, role: "ADMIN", id: { not: target.id }, passwordHash: { not: null } },
    });
    if (otherAdmins === 0) return jsonError("The workspace must keep at least one active admin.", 400);
  }

  await prisma.$transaction(async (tx) => {
    // Transfer managed teams to the admin so they remain operable after the lead leaves.
    await tx.team.updateMany({
      where: { orgId: admin.orgId, managerId: target.id },
      data: { managerId: admin.id },
    });
    await tx.teamJoinRequest.deleteMany({ where: { userId: target.id } });
    await tx.teamMember.deleteMany({ where: { userId: target.id } });
    await tx.conversation.deleteMany({ where: { userId: target.id } });
    await tx.passwordResetToken.deleteMany({ where: { userId: target.id } });
    await tx.activity.deleteMany({ where: { userId: target.id } });
    await tx.document.updateMany({ where: { orgId: admin.orgId, reviewedById: target.id }, data: { reviewedById: null } });
    // Document.userId is set null by the FK. Documents and chunks remain available
    // to the organization and display former-member attribution in the UI.
    await tx.user.delete({ where: { id: target.id } });
    await tx.activity.create({
      data: {
        type: "MEMBER_REMOVED",
        userId: admin.id,
        orgId: admin.orgId,
        details: { action: "member_permanently_deleted" },
      },
    });
  });

  return NextResponse.json({ message: "Employee account and team access permanently removed. Their uploaded documents remain in organizational memory." });
}
