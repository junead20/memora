// Account + workspace settings.
//  GET   — profile, workspace ingestion settings, and live system status
//          (database, embedding provider, vector engine, chat mode).
//  PATCH — kind "profile": update display name
//          kind "password": change password (signs out every session, incl. this one)
//          kind "org": admin-only ingestion settings (chunk size / overlap / auto-approve)
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { requireOrgUser, requireAdmin, jsonError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { getEmbeddingProvider } from "@/lib/ai/embeddings";
import { getVectorEngineStatus } from "@/lib/ai/rag";
import { CHAT_MODEL, isAiConfigured } from "@/lib/ai/config";
import { capabilities, libraryWhere } from "@/lib/access";
import prisma from "@/lib/prisma";

export async function GET() {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const [org, serverVersion, vectorEngine, embedding, staleDocuments] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: user.orgId },
      select: {
        name: true,
        chunkSize: true,
        chunkOverlap: true,
        autoApprove: true,
        gmailSmtpEmail: true,
        gmailSmtpPasswordEncrypted: true,
      },
    }),
    prisma.$queryRaw<{ version: string }[]>`SHOW server_version`,
    getVectorEngineStatus(),
    getEmbeddingProvider(),
    prisma.document.count({ where: { AND: [libraryWhere(user), { embeddingModel: { not: getEmbeddingProvider().model } }] } }),
  ]);

  return NextResponse.json({
    profile: { name: user.name, email: user.email, role: user.role, department: user.department },
    org: org ? {
      name: org.name,
      chunkSize: org.chunkSize,
      chunkOverlap: org.chunkOverlap,
      autoApprove: org.autoApprove,
      gmailSmtpConfigured: Boolean(org.gmailSmtpEmail && org.gmailSmtpPasswordEncrypted),
      gmailSmtpEmail: org.gmailSmtpEmail,
    } : null,
    system: {
      database: { status: "connected", version: serverVersion[0]?.version ?? "unknown" },
      embedding: { provider: embedding.provider, model: embedding.model, dims: embedding.dims },
      chat: { mode: isAiConfigured ? "gpt-4o" : "extractive", model: CHAT_MODEL },
      vectorEngine,
      staleDocuments,
    },
    capabilities: capabilities(user.role),
  });
}

const passwordSchema = z
  .string()
  .min(8, "New password must be at least 8 characters")
  .max(128, "Password is too long")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/\d/, "Password must contain a number");

const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("profile"), name: z.string().trim().min(1, "Name is required").max(80) }),
  z.object({
    kind: z.literal("password"),
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordSchema,
  }),
  z.object({
    kind: z.literal("org"),
    chunkSize: z.number().int().min(400).max(4000).optional(),
    chunkOverlap: z.number().int().min(0).max(2000).optional(),
    autoApprove: z.boolean().optional(),
  }),
]);

export async function PATCH(req: Request) {
  const guard = await requireOrgUser();
  if ("error" in guard) return guard.error;
  const user = guard.user;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  const body = parsed.data;

  if (body.kind === "profile") {
    await prisma.user.update({ where: { id: user.id }, data: { name: body.name } });
    return NextResponse.json({ message: "Profile updated", name: body.name });
  }

  if (body.kind === "password") {
    const limit = rateLimit(`password:${user.id}`, 5, 15 * 60_000);
    if (!limit.ok) return jsonError("Too many attempts. Please try again later.", 429);

    const account = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
    if (!account?.passwordHash || !(await bcrypt.compare(body.currentPassword, account.passwordHash))) {
      return jsonError("Current password is incorrect", 400);
    }
    if (body.newPassword === body.currentPassword) {
      return jsonError("New password must be different from the current one", 400);
    }

    const passwordHash = await bcrypt.hash(body.newPassword, 12);
    // sessionVersion bump invalidates every existing JWT (see src/auth.ts jwt callback).
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    return NextResponse.json({ message: "Password updated. Please sign in again.", reauthenticate: true });
  }

  // kind === "org"
  const admin = await requireAdmin();
  if ("error" in admin) return admin.error;

  const current = await prisma.organization.findUnique({ where: { id: admin.user.orgId } });
  if (!current) return jsonError("Organization not found", 404);

  const chunkSize = body.chunkSize ?? current.chunkSize;
  const chunkOverlap = body.chunkOverlap ?? current.chunkOverlap;
  if (chunkOverlap > chunkSize / 2) {
    return jsonError("Overlap must be at most half of the chunk size.", 400);
  }

  const org = await prisma.organization.update({
    where: { id: admin.user.orgId },
    data: {
      chunkSize,
      chunkOverlap,
      autoApprove: body.autoApprove ?? current.autoApprove,
    },
    select: { name: true, chunkSize: true, chunkOverlap: true, autoApprove: true },
  });

  await prisma.activity.create({
    data: {
      type: "SETTINGS_UPDATED",
      userId: admin.user.id,
      orgId: admin.user.orgId,
      details: { chunkSize: org.chunkSize, chunkOverlap: org.chunkOverlap, autoApprove: org.autoApprove },
    },
  });

  return NextResponse.json({ message: "Ingestion settings saved", org });
}
