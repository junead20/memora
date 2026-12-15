import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { z } from "zod";
import { requireAdmin, jsonError } from "@/lib/api";
import { decryptEmailSecret, encryptEmailSecret } from "@/lib/email-secrets";
import prisma from "@/lib/prisma";

const emailSettingsSchema = z.object({
  gmailEmail: z.string().trim().email().max(254).optional(),
  appPassword: z.string().trim().min(12).max(64).optional(),
  clear: z.boolean().optional(),
}).strict();

export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  const parsed = emailSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid email settings", 400);
  const body = parsed.data;
  if (body.clear && (body.gmailEmail || body.appPassword)) {
    return jsonError("Clear the email settings or update them, not both at once.", 400);
  }
  if (!body.clear && !body.gmailEmail && !body.appPassword) {
    return jsonError("Enter a Gmail address or App Password to update.", 400);
  }

  const current = await prisma.organization.findUnique({
    where: { id: guard.user.orgId },
    select: { gmailSmtpEmail: true, gmailSmtpPasswordEncrypted: true },
  });
  if (!current) return jsonError("Organization not found", 404);

  if (body.clear) {
    await prisma.organization.update({
      where: { id: guard.user.orgId },
      data: {
        gmailSmtpEmail: null,
        gmailSmtpPasswordEncrypted: null,
        resendApiKeyEncrypted: null,
        resendFromEmail: null,
      },
    });
    return NextResponse.json({ message: "Workspace email settings removed", emailSettings: { configured: false, gmailEmail: null } });
  }

  const gmailSmtpEmail = body.gmailEmail ?? current.gmailSmtpEmail;
  if (!gmailSmtpEmail || (!body.appPassword && !current.gmailSmtpPasswordEncrypted)) {
    return jsonError("Add both the Gmail account address and its Google App Password.", 400);
  }

  let appPassword: string;
  let gmailSmtpPasswordEncrypted = current.gmailSmtpPasswordEncrypted;
  try {
    appPassword = body.appPassword
      ? body.appPassword.replace(/\s+/g, "")
      : decryptEmailSecret(current.gmailSmtpPasswordEncrypted!);
    if (body.appPassword) gmailSmtpPasswordEncrypted = encryptEmailSecret(appPassword);
  } catch {
    return jsonError("Could not read or encrypt the saved email credential. Check EMAIL_CREDENTIALS_ENCRYPTION_KEY and restart the app.", 503);
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: gmailSmtpEmail, pass: appPassword },
  });
  try {
    await transporter.verify();
  } catch {
    return jsonError("Gmail could not authenticate this SMTP account. Check the Gmail address, enable 2-Step Verification, and enter its Google App Password.", 400);
  } finally {
    transporter.close();
  }

  await prisma.organization.update({
    where: { id: guard.user.orgId },
    data: {
      gmailSmtpEmail,
      gmailSmtpPasswordEncrypted,
      // This workspace now uses Gmail SMTP; remove any former Resend secret.
      resendApiKeyEncrypted: null,
      resendFromEmail: null,
    },
  });
  await prisma.activity.create({
    data: {
      type: "SETTINGS_UPDATED",
      userId: guard.user.id,
      orgId: guard.user.orgId,
      details: { action: "password_reset_gmail_smtp_settings_updated", sender: gmailSmtpEmail },
    },
  });

  return NextResponse.json({
    message: "Workspace Gmail SMTP settings saved",
    emailSettings: { configured: true, gmailEmail: gmailSmtpEmail },
  });
}
