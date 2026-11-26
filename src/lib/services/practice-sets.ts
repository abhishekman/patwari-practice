import "server-only";
import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/utils/http";
import { BUCKET_QUOTA, PRACTICE_SET_SIZE, SET_BUCKETS, type SetBucket } from "@/config/subjects";

/**
 * Builds practice sets of exactly 120 approved questions:
 * 40 English (positions 1–40), 40 Mathematics (41–80), 40 from all other subjects (81–120).
 * Questions used in the fewest existing sets are picked first, so sets don't overlap
 * until the bank runs out; a question never appears twice in one set.
 * If a bucket has fewer than 40 approved questions, nothing is created and the
 * shortfall is reported. Questions are never generated or invented.
 */
export async function availability() {
  const rows = await prisma.$queryRaw<{ bucket: SetBucket; approved: bigint; unused: bigint }[]>`
    SELECT s."setBucket" AS bucket,
           COUNT(*) AS approved,
           COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM "PracticeSetQuestion" p WHERE p."questionId" = q.id)) AS unused
    FROM "Question" q JOIN "Subject" s ON s.id = q."subjectId"
    WHERE q.status = 'APPROVED'
    GROUP BY s."setBucket"`;
  const result = Object.fromEntries(SET_BUCKETS.map((b) => [b, { approved: 0, unused: 0 }])) as Record<
    SetBucket,
    { approved: number; unused: number }
  >;
  for (const r of rows) result[r.bucket] = { approved: Number(r.approved), unused: Number(r.unused) };
  const freshSets = Math.min(...SET_BUCKETS.map((b) => Math.floor(result[b].unused / BUCKET_QUOTA[b])));
  const canGenerate = SET_BUCKETS.every((b) => result[b].approved >= BUCKET_QUOTA[b]);
  return { buckets: result, freshSets, canGenerate };
}

async function pickForBucket(bucket: SetBucket, count: number, exclude: string[]) {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT q.id
    FROM "Question" q
    JOIN "Subject" s ON s.id = q."subjectId"
    LEFT JOIN (SELECT "questionId", COUNT(*) AS uses FROM "PracticeSetQuestion" GROUP BY "questionId") u
      ON u."questionId" = q.id
    WHERE q.status = 'APPROVED' AND s."setBucket" = ${bucket}::"SetBucket"
      AND NOT (q.id = ANY(${exclude}::text[]))
    ORDER BY COALESCE(u.uses, 0) ASC, random()
    LIMIT ${count}`;
  return rows.map((r) => r.id);
}

async function nextCode() {
  const last = await prisma.practiceSet.findFirst({ orderBy: { code: "desc" }, select: { code: true } });
  const n = last ? Number(last.code.replace(/\D/g, "")) + 1 : 1;
  return `SET-${String(n).padStart(3, "0")}`;
}

export async function generatePracticeSets(count: number, adminId: string, publish: boolean) {
  if (count < 1 || count > 50) throw new HttpError(400, "Generate between 1 and 50 sets at a time.");
  const created: string[] = [];
  for (let i = 0; i < count; i++) {
    const ids: string[] = [];
    const shortfall: string[] = [];
    for (const bucket of SET_BUCKETS) {
      const picked = await pickForBucket(bucket, BUCKET_QUOTA[bucket], ids);
      if (picked.length < BUCKET_QUOTA[bucket]) {
        shortfall.push(`${bucket.toLowerCase()}: ${picked.length} of ${BUCKET_QUOTA[bucket]} available`);
      }
      ids.push(...picked);
    }
    if (shortfall.length) {
      throw new HttpError(
        409,
        `Not enough approved questions to build ${created.length ? "another" : "a"} set (${shortfall.join("; ")}).` +
          (created.length ? ` ${created.length} set(s) were created before this.` : ""),
      );
    }
    if (new Set(ids).size !== PRACTICE_SET_SIZE) throw new Error("Internal error: duplicate question in set");

    const code = await nextCode();
    const set = await prisma.practiceSet.create({
      data: {
        code,
        titleEn: `Practice Set ${Number(code.slice(4))}`,
        titleHi: `अभ्यास सेट ${Number(code.slice(4))}`,
        status: publish ? "PUBLISHED" : "DRAFT",
        createdById: adminId,
        questions: { create: ids.map((questionId, idx) => ({ questionId, position: idx + 1 })) },
      },
    });
    created.push(set.code);
  }
  return created;
}

export async function setPracticeSetStatus(id: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
  const set = await prisma.practiceSet.findUnique({ where: { id }, include: { _count: { select: { questions: true } } } });
  if (!set) throw new HttpError(404, "Practice set not found.");
  if (status === "PUBLISHED") {
    if (set._count.questions !== PRACTICE_SET_SIZE) throw new HttpError(400, "A set must have exactly 120 questions.");
    const notApproved = await prisma.practiceSetQuestion.count({
      where: { practiceSetId: id, question: { status: { not: "APPROVED" } } },
    });
    if (notApproved) throw new HttpError(400, `${notApproved} question(s) in this set are no longer approved.`);
  }
  return prisma.practiceSet.update({ where: { id }, data: { status } });
}

/** Published sets with the student's own attempt summary. */
export async function listSetsForStudent(userId: string) {
  const sets = await prisma.practiceSet.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { code: "asc" },
    include: {
      attempts: {
        where: { userId },
        select: { id: true, status: true, score: true, attemptNumber: true },
        orderBy: { attemptNumber: "desc" },
      },
    },
  });
  return sets.map((s) => ({
    id: s.id,
    code: s.code,
    titleEn: s.titleEn,
    titleHi: s.titleHi,
    attempts: s.attempts.length,
    inProgress: s.attempts.find((a) => a.status === "IN_PROGRESS")?.id ?? null,
    best: s.attempts.reduce<number | null>((b, a) => (a.score != null && (b == null || a.score > b) ? a.score : b), null),
  }));
}
