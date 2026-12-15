// Notifications API - returns recent document uploads for admin review
import { NextResponse } from "next/server";
import { requireOrgUser } from "@/lib/api";
import prisma from "@/lib/prisma";

export async function GET(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  // Only admins can view notifications
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "Only admins can view notifications" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get("limit") || "20", 10) || 20, 100);
  const unreadOnly = searchParams.get("unread") === "true";

  // Get document upload activities from non-admin members
  const activities = await prisma.activity.findMany({
    where: {
      orgId: user.orgId,
      type: "DOCUMENT_UPLOADED",
      details: {
        path: ["notifyAdmins"],
        equals: true,
      },
    },
    take: limit,
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          department: true,
        },
      },
    },
  });

  return NextResponse.json({
    notifications: activities.map((activity) => {
      const details = (activity.details ?? {}) as Record<string, unknown>;
      return {
        id: activity.id,
        type: activity.type,
        documentId: details.documentId as string | undefined,
        documentTitle: details.documentTitle as string | undefined,
        department: details.department as string | undefined,
        status: details.status as string | undefined,
        uploader: activity.user,
        createdAt: activity.createdAt.toISOString(),
      };
    }),
    total: activities.length,
  });
}
