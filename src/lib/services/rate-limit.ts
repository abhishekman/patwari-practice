import "server-only";
import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/utils/http";

/**
 * Fixed-window rate limit stored in Postgres (shared by all serverless instances).
 * Uses the same RateLimit table as Better Auth, with an "app:" key prefix.
 */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const now = Date.now();
  const windowStart = now - windowSeconds * 1000;
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("id", "key", "count", "lastRequest")
    VALUES (${crypto.randomUUID()}, ${"app:" + key}, 1, ${BigInt(now)})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."lastRequest" < ${BigInt(windowStart)} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "lastRequest" = CASE WHEN "RateLimit"."lastRequest" < ${BigInt(windowStart)} THEN ${BigInt(now)} ELSE "RateLimit"."lastRequest" END
    RETURNING "count"`;
  if (row.count > max) throw new HttpError(429, "Too many requests. Please slow down.");
}
