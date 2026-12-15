import nodemailer from "nodemailer";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, jsonError } from "@/lib/api";
import { decryptEmailSecret } from "@/lib/email-secrets";
import { rateLimit } from "@/lib/rate-limit";
import prisma from "@/lib/prisma";

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  const limit = rateLimit(`gmail-test:${guard.user.id}`, 3, 15 * 60_000);
  if (!limit.ok) return jsonError("Too many test emails. Try again in a few minutes.", 429);

  const parsed = z.object({ recipientEmail: z.string().trim().email().max(254) })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a valid recipient email for the test message.", 400);

  const org = await prisma.organization.findUnique({
    where: { id: guard.user.orgId },
    select: { gmailSmtpEmail: true, gmailSmtpPasswordEncrypted: true },
  });
  if (!org?.gmailSmtpEmail || !org.gmailSmtpPasswordEncrypted) {
    return jsonError("Save the organization Gmail address and App Password first.", 400);
  }

  let appPassword: string;
  try {
    appPassword = decryptEmailSecret(org.gmailSmtpPasswordEncrypted);
  } catch {
    return jsonError("Could not decrypt the saved password. Check EMAIL_CREDENTIALS_ENCRYPTION_KEY and restart the app.", 503);
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: org.gmailSmtpEmail, pass: appPassword },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
  });

  try {
    const result = await transporter.sendMail({
      from: org.gmailSmtpEmail,
      to: parsed.data.recipientEmail,
      subject: "Memora password reset email test",
      text: "This test confirms that this workspace can send password reset emails through Gmail SMTP.",
    });
    const accepted = result.accepted.some((recipient) =>
      (typeof recipient === "string" ? recipient : recipient.address).toLowerCase() === parsed.data.recipientEmail.toLowerCase(),
    );
    if (!accepted) return jsonError("Gmail did not accept the test recipient. Check the address and server logs.", 502);
    return NextResponse.json({ message: `Gmail accepted the test email for ${parsed.data.recipientEmail}. Check Inbox, Spam, or mail quarantine.` });
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code === "EAUTH") {
      return jsonError("Gmail rejected the login. Confirm 2-Step Verification is enabled and replace the App Password with a new one.", 502);
    }
    if (["ETIMEDOUT", "ECONNECTION", "ESOCKET", "EDNS"].includes(code)) {
      return jsonError("The website server could not connect to smtp.gmail.com on port 465. Check that its hosting environment allows outbound SMTP.", 502);
    }
    console.error("Gmail SMTP test failed with code:", code || "unknown");
    return jsonError(`Gmail could not send the test email${code ? ` (${code})` : ". Check the server logs."}`, 502);
  } finally {
    transporter.close();
  }
}
