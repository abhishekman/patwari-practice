/**
 * Runs against the database in DATABASE_URL (local or a disposable branch).
 * Skipped automatically when no database is configured.
 * Every test runs inside a transaction that is rolled back, so no data is left behind.
 */
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@/generated/prisma/client";

const url = process.env.DATABASE_URL;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

class Rollback extends Error {}

async function inRollback(fn: (tx: Prisma.TransactionClient) => Promise<void>) {
  await expect(
    prisma!.$transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

describe.skipIf(!prisma)("database schema", () => {
  afterAll(() => prisma?.$disconnect());

  it("connects and has the seeded subjects", async () => {
    const english = await prisma!.subject.findUnique({ where: { slug: "english" } });
    expect(english?.setBucket).toBe("ENGLISH");
  });

  it("rejects the same question twice in one practice set", () =>
    inRollback(async (tx) => {
      const subject = await tx.subject.findUniqueOrThrow({ where: { slug: "english" } });
      const q = await tx.question.create({
        data: { textEn: "integration-test question", contentHash: "test-hash", subjectId: subject.id },
      });
      const set = await tx.practiceSet.create({ data: { code: "TEST-SET", titleEn: "Test" } });
      await tx.practiceSetQuestion.create({ data: { practiceSetId: set.id, questionId: q.id, position: 1 } });
      await expect(
        tx.practiceSetQuestion.create({ data: { practiceSetId: set.id, questionId: q.id, position: 2 } }),
      ).rejects.toMatchObject({ code: "P2002" });
    }));

  it("allows only one option per key on a question", () =>
    inRollback(async (tx) => {
      const q = await tx.question.create({ data: { textEn: "x", contentHash: "h" } });
      await tx.questionOption.create({ data: { questionId: q.id, key: "A", textEn: "one" } });
      await expect(
        tx.questionOption.create({ data: { questionId: q.id, key: "A", textEn: "dup" } }),
      ).rejects.toMatchObject({ code: "P2002" });
    }));

  it("keeps a submission idempotency key unique across attempts", () =>
    inRollback(async (tx) => {
      const user = await tx.user.create({ data: { name: "T", email: "t@example.test" } });
      const set = await tx.practiceSet.create({ data: { code: "TEST-SET-2", titleEn: "Test" } });
      await tx.attempt.create({
        data: { userId: user.id, practiceSetId: set.id, attemptNumber: 1, submissionKey: "k1" },
      });
      await expect(
        tx.attempt.create({
          data: { userId: user.id, practiceSetId: set.id, attemptNumber: 2, submissionKey: "k1" },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    }));
});
