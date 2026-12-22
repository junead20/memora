import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET() {
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
  const hasAuthSecret = Boolean(process.env.AUTH_SECRET);
  const backendProxy = process.env.API_BACKEND_URL ?? null;

  let database: "connected" | "error" = "error";
  let databaseError: string | undefined;

  if (hasDatabaseUrl) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      database = "connected";
    } catch (error) {
      databaseError = error instanceof Error ? error.message : "Database connection failed";
    }
  } else {
    databaseError = "DATABASE_URL is not configured";
  }

  const ok = database === "connected" && hasAuthSecret;
  return NextResponse.json(
    {
      ok,
      database,
      ...(databaseError ? { databaseError } : {}),
      authSecretConfigured: hasAuthSecret,
      authUrl: process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? null,
      apiBackendProxy: backendProxy,
    },
    { status: ok ? 200 : 503 },
  );
}
