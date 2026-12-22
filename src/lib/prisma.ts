import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

declare global {
  var prisma: PrismaClient | undefined;
}

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL ?? "";
  const requiresSsl =
    connectionString.includes("sslmode=require") ||
    connectionString.includes(".render.com") ||
    connectionString.includes("neon.tech") ||
    connectionString.includes("supabase.co");

  const adapter = new PrismaPg({
    connectionString,
    max: process.env.VERCEL ? 5 : 10,
    ...(requiresSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  return new PrismaClient({
    adapter,
    log: ["error"],
  });
}

const prisma = globalThis.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = prisma;
}

export default prisma;
