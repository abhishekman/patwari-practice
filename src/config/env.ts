import "server-only";
import { z } from "zod";

/**
 * Server-side environment, validated once at first use.
 * Nothing in this file is ever bundled for the browser ("server-only").
 * Optional groups (storage, background jobs) become required in the phase
 * that introduces them; until then the app runs without them.
 */
const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Pooled connection used by the running app (Neon "-pooler" host in production).
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Direct connection used only by Prisma CLI for migrations (see prisma.config.ts).
  DIRECT_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),

  // Auth (Phase 3)
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.url().optional(),

  // Private object storage, S3-compatible e.g. Cloudflare R2 (Phase 4)
  STORAGE_ENDPOINT: z.url().optional(),
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),

  // Background jobs (Phase 4)
  TRIGGER_SECRET_KEY: z.string().optional(),
  TRIGGER_PROJECT_REF: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid server environment variables:\n${problems}`);
  }
  return result.data;
}

export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
