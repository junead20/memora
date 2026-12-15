// Separate workspace creation, team join requests, and invite activation.
import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { slugify } from "@/lib/utils";
import prisma from "@/lib/prisma";

const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(128)
  .regex(/[A-Za-z]/, "Password must contain a letter").regex(/\d/, "Password must contain a number");
const accountFields = {
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema,
};
const workspaceSchema = z.object({
  mode: z.literal("workspace"),
  ...accountFields,
  orgName: z.string().trim().min(2).max(80),
});
const teamSchema = z.object({
  mode: z.literal("team"),
  ...accountFields,
  teamId: z.string().min(1).optional(),
  projectName: z.string().trim().min(1).max(100).optional(),
  department: z.enum(["GENERAL", "ENGINEERING", "HR", "FINANCE", "OPERATIONS", "SALES", "LEGAL"]),
});
const inviteSchema = z.object({ mode: z.literal("invite"), token: z.string().min(16), name: z.string().trim().min(1).max(80), password: passwordSchema });
const schema = z.discriminatedUnion("mode", [workspaceSchema, teamSchema, inviteSchema]);

export async function POST(req: Request) {
  const limit = rateLimit(`register:${clientKey(req)}`, 5, 10 * 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many registration attempts. Please try again later." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid registration details" }, { status: 400 });
  const data = parsed.data;

  if (data.mode === "invite") {
    const tokenHash = crypto.createHash("sha256").update(data.token).digest("hex");
    const invitee = await prisma.user.findUnique({ where: { inviteTokenHash: tokenHash }, include: { teams: { select: { teamId: true } } } });
    if (!invitee?.inviteTokenHash) return NextResponse.json({ error: "This invitation link is invalid." }, { status: 400 });
    if (invitee.inviteExpiresAt && invitee.inviteExpiresAt < new Date()) return NextResponse.json({ error: "This invitation has expired. Ask your team manager for a new link." }, { status: 400 });
    const passwordHash = await bcrypt.hash(data.password, 12);
    await prisma.user.update({ where: { id: invitee.id }, data: { name: data.name, passwordHash, inviteTokenHash: null, inviteExpiresAt: null, roleApproved: true } });
    return NextResponse.json({ message: "Account activated", email: invitee.email });
  }

  const emailDomain = data.email.split("@")[1]?.toLowerCase();
  if (!emailDomain) return NextResponse.json({ error: "Enter a valid organization email" }, { status: 400 });
  const freeDomains = new Set(["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "aol.com", "icloud.com", "protonmail.com", "mail.com", "zoho.com"]);
  if (freeDomains.has(emailDomain)) return NextResponse.json({ error: "Use your organization email address to continue." }, { status: 400 });
  const passwordHash = await bcrypt.hash(data.password, 12);

  if (data.mode === "team") {
    if (!data.teamId) {
      if (!data.projectName) return NextResponse.json({ error: "Enter the project name for the team you want to create." }, { status: 400 });
      const organization = await prisma.organization.findUnique({ where: { emailDomain }, select: { id: true, name: true } });
      if (!organization) return NextResponse.json({ error: "No workspace is registered for this email domain. Create the workspace first." }, { status: 404 });
      if (await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })) return NextResponse.json({ error: "An account with this email already exists. Sign in to request a team." }, { status: 409 });
      const teamName = data.projectName.trim();
      if (await prisma.team.findFirst({ where: { orgId: organization.id, name: { equals: teamName, mode: "insensitive" } }, select: { id: true } })) return NextResponse.json({ error: "A team with this project name already exists in the workspace. Choose Join a team instead." }, { status: 409 });
      const pending = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: { name: data.name, email: data.email, passwordHash, orgId: organization.id, department: data.department, role: "MEMBER", roleApproved: false } });
        const team = await tx.team.create({ data: { name: teamName, projectName: data.projectName!, department: data.department, status: "PENDING", managerId: user.id, orgId: organization.id } });
        await tx.activity.create({ data: { type: "ROLE_REQUESTED", userId: user.id, orgId: organization.id, details: { action: "team_creation_requested", teamId: team.id, teamName: team.name, projectName: team.projectName } } });
        return team;
      });
      return NextResponse.json({ message: `Your request to create ${pending.name} / ${pending.projectName} was sent to the workspace admin. You can sign in after approval.` }, { status: 202 });
    }
    const team = await prisma.team.findFirst({
      where: { id: data.teamId, status: "APPROVED", department: data.department, org: { emailDomain } },
      select: { id: true, name: true, projectName: true, orgId: true, org: { select: { name: true } } },
    });
    if (!team) return NextResponse.json({ error: "Choose an approved team and the department shown for its project." }, { status: 400 });
    const requestedProject = data.projectName?.trim().toLocaleLowerCase();
    if (!requestedProject || ![team.projectName, team.name].some((candidate) => candidate.trim().toLocaleLowerCase() === requestedProject)) {
      return NextResponse.json({ error: "Choose an approved project from this organization." }, { status: 400 });
    }
    const existingUser = await prisma.user.findUnique({ where: { email: data.email } });
    if (existingUser && existingUser.orgId !== team.orgId) return NextResponse.json({ error: "This email already belongs to another workspace." }, { status: 409 });
    if (existingUser?.inviteTokenHash) return NextResponse.json({ error: "This email already has an invitation. Use its invitation link to join." }, { status: 409 });
    if (existingUser?.passwordHash && !(await bcrypt.compare(data.password, existingUser.passwordHash))) return NextResponse.json({ error: "An account with this email already exists. Sign in with its password to request another team." }, { status: 409 });
    if (existingUser && await prisma.teamMember.findUnique({ where: { userId_teamId: { userId: existingUser.id, teamId: team.id } } })) return NextResponse.json({ error: "You already belong to this team." }, { status: 409 });
    const user = await prisma.$transaction(async (tx) => {
      const created = existingUser
        ? await tx.user.update({ where: { id: existingUser.id }, data: { name: data.name, department: data.department, passwordHash: existingUser.passwordHash ?? passwordHash, roleApproved: existingUser.passwordHash ? existingUser.roleApproved : false }, select: { id: true, email: true } })
        : await tx.user.create({
            data: { name: data.name, email: data.email, passwordHash, orgId: team.orgId, department: data.department, role: "MEMBER", roleApproved: false },
            select: { id: true, email: true },
          });
      await tx.teamJoinRequest.upsert({
        where: { userId_teamId: { userId: created.id, teamId: team.id } },
        create: { userId: created.id, teamId: team.id },
        update: { status: "PENDING", reviewedAt: null, createdAt: new Date() },
      });
      await tx.activity.create({ data: { type: "ROLE_REQUESTED", userId: created.id, orgId: team.orgId, details: { action: "team_join_requested", teamId: team.id, teamName: team.name, projectName: team.projectName } } });
      return created;
    });
    return NextResponse.json({ message: existingUser?.passwordHash ? `Your request to join ${team.projectName || team.name} was sent to its team manager.` : `Your request to join ${team.projectName || team.name} was sent to its team manager. You can sign in after approval.`, user }, { status: 202 });
  }

  if (await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })) return NextResponse.json({ error: "An account with this email already exists. Sign in instead." }, { status: 409 });

  const emailDomainForWorkspace = emailDomain;
  const slug = slugify(data.orgName);
  const existingWorkspace = await prisma.organization.findUnique({ where: { emailDomain: emailDomainForWorkspace }, select: { id: true } });
  if (existingWorkspace) return NextResponse.json({ error: "This email domain already has a workspace. Join a team or ask its admin for an invitation." }, { status: 409 });
  if (await prisma.organization.findUnique({ where: { slug }, select: { id: true } })) {
    return NextResponse.json({ error: "That workspace name is already in use." }, { status: 409 });
  }

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({ data: { name: data.orgName, slug, emailDomain: emailDomainForWorkspace } });
      const admin = await tx.user.create({ data: { name: data.name, email: data.email, passwordHash, role: "ADMIN", roleApproved: true, department: "GENERAL", orgId: organization.id }, select: { id: true, name: true, email: true, role: true } });
      await tx.organization.update({ where: { id: organization.id }, data: { createdById: admin.id } });
      await tx.activity.create({ data: { type: "MEMBER_INVITED", userId: admin.id, orgId: organization.id, details: { action: "workspace_created", selfRegistered: true } } });
      return { admin, organization: { id: organization.id, name: organization.name, slug: organization.slug } };
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the workspace";
    return NextResponse.json({ error: message }, { status: message.includes("admin") ? 409 : 500 });
  }
  return NextResponse.json({ message: `Workspace created! You are the administrator of ${result.organization.name}.`, user: result.admin, organization: result.organization }, { status: 201 });
}
