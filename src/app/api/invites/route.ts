// Invitation lookup — lets the registration screen show who is being invited and to
// which workspace before the person sets a password. Reveals nothing beyond that.
import { NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/prisma";

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token || token.length < 16) return NextResponse.json({ valid: false }, { status: 400 });

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const user = await prisma.user.findUnique({
    where: { inviteTokenHash: tokenHash },
    select: { email: true, role: true, department: true, inviteExpiresAt: true, org: { select: { name: true } }, teams: { select: { team: { select: { name: true, projectName: true, department: true } } } } },
  });

  if (!user?.org) return NextResponse.json({ valid: false });
  const expired = Boolean(user.inviteExpiresAt && user.inviteExpiresAt < new Date());

  return NextResponse.json({
    valid: !expired,
    expired,
    email: user.email,
    role: user.role,
    department: user.department,
    orgName: user.org.name,
    teamName: user.teams[0]?.team.name,
    projectName: user.teams[0]?.team.projectName,
  });
}
