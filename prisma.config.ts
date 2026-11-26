import "dotenv/config";
import { defineConfig } from "prisma/config";

// Migrations and other CLI commands use the DIRECT (unpooled) connection.
// The running app uses DATABASE_URL (pooled) via the driver adapter in src/lib/prisma.ts.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Not using env() here: it throws when DIRECT_URL is unset, which broke
    // `npm install` (postinstall runs `prisma generate`) before .env existed.
    // `generate` needs no connection; migrate/seed fail clearly without one.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
