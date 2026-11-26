import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { APIError } from "better-auth/api";
import { prisma } from "@/lib/prisma";

/**
 * Better Auth: email + password, database sessions (revocable), Student/Admin role.
 * - `role` can never be supplied by the client (input: false). Admins are created
 *   with `npm run admin:create` or promoted by another admin.
 * - Deactivated users can't start new sessions.
 * - Rate limits are stored in Postgres so they hold across serverless instances.
 */
export const auth = betterAuth({
  appName: "Patwari Practice Set",
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily while active
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },
  user: {
    additionalFields: {
      role: { type: "string", input: false, defaultValue: "STUDENT", required: false },
      isActive: { type: "boolean", input: false, defaultValue: true, required: false },
    },
  },
  rateLimit: {
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60 * 10, max: 5 },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { isActive: true } });
          if (!user?.isActive) {
            throw new APIError("FORBIDDEN", { message: "This account has been deactivated." });
          }
          return { data: session };
        },
      },
    },
  },
  advanced: {
    database: { generateId: false }, // Prisma's @default(cuid()) creates ids
  },
  telemetry: { enabled: false },
  plugins: [nextCookies()], // must stay last
});

export type AuthSession = typeof auth.$Infer.Session;
