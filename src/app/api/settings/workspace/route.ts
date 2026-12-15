import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, jsonError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import prisma from "@/lib/prisma";

const deleteWorkspaceSchema = z.object({
  confirmationName: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(128),
});

export async function DELETE(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  const admin = guard.user;

  const limit = rateLimit(`delete-workspace:${admin.id}`, 3, 15 * 60_000);
  if (!limit.ok) return jsonError("Too many deletion attempts. Try again later.", 429);

  const parsed = deleteWorkspaceSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter the workspace name and your current password to continue.", 400);

  const [organization, account] = await Promise.all([
    prisma.organization.findUnique({ where: { id: admin.orgId }, select: { name: true } }),
    prisma.user.findUnique({ where: { id: admin.id }, select: { passwordHash: true } }),
  ]);
  if (!organization) return jsonError("Workspace not found.", 404);
  if (!account?.passwordHash || !(await bcrypt.compare(parsed.data.password, account.passwordHash))) {
    return jsonError("Your current password is incorrect.", 403);
  }
  if (parsed.data.confirmationName !== organization.name) {
    return jsonError("The workspace name does not match.", 400);
  }

  await prisma.$transaction(async (tx) => {
    const orgFilter = { orgId: admin.orgId };

    // Remove records with restrictive user/document relations before their parents.
    await tx.activity.deleteMany({ where: { OR: [{ orgId: admin.orgId }, { user: orgFilter }] } });
    await tx.teamJoinRequest.deleteMany({ where: { OR: [{ team: orgFilter }, { user: orgFilter }] } });
    await tx.teamMember.deleteMany({ where: { OR: [{ team: orgFilter }, { user: orgFilter }] } });
    await tx.documentTeam.deleteMany({ where: { OR: [{ document: orgFilter }, { team: orgFilter }] } });
    await tx.conversation.deleteMany({ where: { user: orgFilter } });
    await tx.document.deleteMany({ where: orgFilter });
    await tx.team.deleteMany({ where: orgFilter });
    await tx.passwordResetToken.deleteMany({ where: { user: orgFilter } });
    await tx.user.deleteMany({ where: orgFilter });
    await tx.organization.delete({ where: { id: admin.orgId } });
  }, { maxWait: 10_000, timeout: 120_000 });

  return NextResponse.json({ message: "Workspace and all associated data were deleted." });
}
