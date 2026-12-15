import crypto from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { clientKey, rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().min(32).max(128),
  password: z.string().min(8).max(128).regex(/[A-Za-z]/, "Password must contain a letter").regex(/[0-9]/, "Password must contain a number"),
});

const invalidResponse = { error: "This password reset link is invalid or has expired. Request a new link and try again." };

async function handlePasswordResetConfirmation(req: Request) {
  const limit = rateLimit(`password-reset-confirm:${clientKey(req)}`, 10, 15 * 60_000);
  if (!limit.ok) return Response.json({ error: "Too many attempts. Try again later." }, { status: 429 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Choose a password with 8–128 characters, including a letter and a number." }, { status: 400 });

  const tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
  const reset = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!reset || reset.expiresAt <= new Date()) return Response.json(invalidResponse, { status: 400 });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const completed = await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.deleteMany({
      where: { id: reset.id, tokenHash, expiresAt: { gt: new Date() } },
    });
    if (consumed.count !== 1) return false;

    const user = await tx.user.findFirst({
      where: { id: reset.userId, roleApproved: true, passwordHash: { not: null }, inviteTokenHash: null },
      select: { id: true },
    });
    if (!user) return false;

    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    return true;
  });

  if (!completed) return Response.json(invalidResponse, { status: 400 });
  return Response.json({ message: "Your password has been reset. You can now sign in." });
}

export async function POST(req: Request) {
  try {
    return await handlePasswordResetConfirmation(req);
  } catch (error) {
    console.error("Password reset confirmation failed:", error);
    return Response.json({ error: "Password reset is temporarily unavailable. Check the server logs and try again." }, { status: 500 });
  }
}
