// Auth.js route handlers with a per-IP throttle on the credential endpoints
// (sign-in, sign-out) to blunt brute-force attempts.
import type { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export async function GET(req: NextRequest) {
  return handlers.GET(req);
}

export async function POST(req: NextRequest) {
  const limit = rateLimit(`auth:${clientKey(req)}`, 30, 60_000);
  if (!limit.ok) {
    return Response.json(
      { error: "Too many sign-in attempts. Please wait a minute and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  return handlers.POST(req);
}
