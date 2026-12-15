import crypto from "crypto";
import nodemailer from "nodemailer";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { decryptEmailSecret } from "@/lib/email-secrets";

const requestSchema = z.object({ email: z.string().trim().toLowerCase().email() });
const genericResponse = { message: "If an active account uses that email, a password reset link will be sent shortly." };
const RESET_TTL_MS = 30 * 60 * 1000;

async function handlePasswordReset(req: Request) {
  const limit = rateLimit(`password-reset:${clientKey(req)}`, 5, 15 * 60_000);
  if (!limit.ok) return Response.json({ error: "Too many reset requests. Try again later." }, { status: 429 });

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter a valid email address." }, { status: 400 });

  const appUrl = process.env.NEXTAUTH_URL || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "");
  if (!appUrl) {
    return Response.json({ error: "Password reset email is not configured. Contact your workspace administrator." }, { status: 503 });
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: {
      id: true,
      email: true,
      role: true,
      passwordHash: true,
      roleApproved: true,
      inviteTokenHash: true,
      org: { select: { gmailSmtpEmail: true, gmailSmtpPasswordEncrypted: true } },
    },
  });
  if (!user?.passwordHash || !user.roleApproved || user.inviteTokenHash) {
    return Response.json(genericResponse);
  }

  const gmailEmail = user.org?.gmailSmtpEmail ?? undefined;
  const gmailPassword = user.org?.gmailSmtpPasswordEncrypted
    ? decryptEmailSecret(user.org.gmailSmtpPasswordEncrypted)
    : undefined;
  const emailConfigured = Boolean(gmailEmail && gmailPassword);
  const developmentFallback = process.env.NODE_ENV === "development" && !emailConfigured;
  if (!emailConfigured && !developmentFallback) {
    // Keep the same response for unknown accounts and workspaces without email setup.
    console.warn("Password reset email is not configured for the account's workspace.");
    return Response.json(genericResponse);
  }

  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + RESET_TTL_MS);
  await prisma.passwordResetToken.upsert({
    where: { userId: user.id },
    create: { userId: user.id, tokenHash, expiresAt },
    update: { tokenHash, expiresAt, createdAt: new Date() },
  });

  const resetUrl = new URL("/forgot-password", appUrl);
  resetUrl.searchParams.set("token", token);
  resetUrl.searchParams.set("mode", user.role === "ADMIN" ? "workspace" : "team");
  const text = `Use this link to reset your Memora password. It expires in 30 minutes:\n\n${resetUrl.toString()}\n\nIf you did not request a reset, ignore this email.`;
  const html = `<p>Use the link below to reset your Memora password. It expires in 30 minutes.</p><p><a href="${resetUrl.toString()}">Reset password</a></p><p>If you did not request a reset, ignore this email.</p>`;

  // Local development can exercise the complete reset flow without an email provider.
  // Never return a reset URL from a production server.
  if (developmentFallback) {
    return Response.json({ ...genericResponse, developmentResetUrl: resetUrl.toString() });
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: gmailEmail!, pass: gmailPassword! },
  });
  try {
    const delivery = await transporter.sendMail({
      from: gmailEmail,
      to: user.email,
      subject: "Reset your Memora password",
      text,
      html,
    });
    const recipientAccepted = delivery.accepted.some((recipient) =>
      (typeof recipient === "string" ? recipient : recipient.address).toLowerCase() === user.email.toLowerCase(),
    );
    if (!recipientAccepted) {
      await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, tokenHash } });
      console.error("Gmail SMTP did not accept the password reset recipient.");
    } else {
      console.info("Gmail SMTP accepted a password reset message.", { messageId: delivery.messageId });
    }
  } catch (error) {
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, tokenHash } });
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "unknown";
    console.error("Password reset email delivery failed with code:", code);
  } finally {
    transporter.close();
  }

  return Response.json(genericResponse);
}

export async function POST(req: Request) {
  try {
    return await handlePasswordReset(req);
  } catch (error) {
    console.error("Password reset request failed:", error);
    return Response.json({ error: "Password reset is temporarily unavailable. Check the server logs and try again." }, { status: 500 });
  }
}
