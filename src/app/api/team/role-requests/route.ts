// Role request management - admin can approve/reject manager role requests
import { NextResponse } from "next/server";
import { requireOrgUser, jsonError } from "@/lib/api";
import { Role } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";

// GET - List pending role requests
export async function GET(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  if (user.role !== "ADMIN") {
    return jsonError("Only admins can view role requests", 403);
  }

  const requests = await prisma.user.findMany({
    where: {
      orgId: user.orgId,
      roleApproved: false,
      requestedRole: { not: null },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      requestedRole: true,
      department: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ requests });
}

// POST - Approve or reject role request
export async function POST(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  if (user.role !== "ADMIN") {
    return jsonError("Only admins can approve role requests", 403);
  }

  const body = await req.json().catch(() => null);
  const { userId, action, reason } = body || {};

  if (!userId || !action || !["approve", "reject"].includes(action)) {
    return jsonError("Invalid request. Need userId and action (approve/reject)", 400);
  }

  const targetUser = await prisma.user.findFirst({
    where: {
      id: userId,
      orgId: user.orgId,
      roleApproved: false,
      requestedRole: { not: null },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      requestedRole: true,
    },
  });

  if (!targetUser) {
    return jsonError("User not found or no pending role request", 404);
  }

  if (action === "approve") {
    // Approve - grant the requested role
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          role: targetUser.requestedRole as Role,
          requestedRole: null,
          roleApproved: true,
        },
      }),
      prisma.activity.create({
        data: {
          type: "ROLE_APPROVED",
          userId: targetUser.id,
          orgId: user.orgId,
          details: {
            approvedBy: user.name,
            approvedByEmail: user.email,
            previousRole: targetUser.role,
            newRole: targetUser.requestedRole,
          },
        },
      }),
    ]);

    return NextResponse.json({
      message: `${targetUser.name} has been promoted to ${targetUser.requestedRole}`,
      user: {
        id: targetUser.id,
        name: targetUser.name,
        newRole: targetUser.requestedRole,
      },
    });
  } else {
    // Reject - keep current role, clear request
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          requestedRole: null,
          roleApproved: true, // Mark as processed
        },
      }),
      prisma.activity.create({
        data: {
          type: "ROLE_REJECTED",
          userId: targetUser.id,
          orgId: user.orgId,
          details: {
            rejectedBy: user.name,
            rejectedByEmail: user.email,
            requestedRole: targetUser.requestedRole,
            reason: reason || "No reason provided",
          },
        },
      }),
    ]);

    return NextResponse.json({
      message: `Role request from ${targetUser.name} has been rejected`,
      user: {
        id: targetUser.id,
        name: targetUser.name,
      },
    });
  }
}
