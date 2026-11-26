/**
 * Seeds reference data only: the examination subjects.
 * It never creates questions; those come exclusively from verified PDF imports.
 * Safe to run repeatedly (upsert by slug).
 *
 *   npx prisma db seed
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { DEFAULT_SUBJECTS } from "../src/config/subjects";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error("DIRECT_URL or DATABASE_URL must be set");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function main() {
  for (const s of DEFAULT_SUBJECTS) {
    await prisma.subject.upsert({
      where: { slug: s.slug },
      create: s,
      // Names may have been edited by an admin; only keep the bucket rule in sync.
      update: { setBucket: s.setBucket },
    });
  }
  const count = await prisma.subject.count();
  console.log(`Subjects in database: ${count}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
