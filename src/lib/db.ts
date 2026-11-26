import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Single Prisma client per process. Used directly by background jobs and scripts;
 * Next.js code imports it through "@/lib/prisma", which adds the server-only guard.
 *
 * Prisma 7 talks to Postgres through a driver adapter (node-postgres). In production
 * DATABASE_URL points at the provider's pooled endpoint (e.g. Neon's "-pooler" host),
 * so many short-lived Vercel function instances share few real connections.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const production = process.env.NODE_ENV === "production";
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, max: production ? 5 : 10 }),
    log: production ? ["error"] : ["warn", "error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
