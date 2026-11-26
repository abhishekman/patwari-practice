import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma, type OptionKey } from "@/generated/prisma/client";
import { HttpError } from "@/lib/utils/http";
import { evaluate, type SubjectResult } from "./evaluation";

/** What the student sees for each question. Never contains the answer. */
export type ExamQuestion = {
  id: string; // AttemptQuestion id
  position: number;
  subject: { slug: string; nameEn: string; nameHi: string };
  topicLabel: string | null;
  textEn: string | null;
  textHi: string | null;
  options: { key: OptionKey; textEn: string | null; textHi: string | null }[];
};

type Snapshot = Omit<ExamQuestion, "id" | "position"> & { explanationEn: string | null; explanationHi: string | null };

/**
 * Starts a new attempt, or resumes the one already in progress for this set.
 * The questions are frozen into AttemptQuestion so later edits never affect it.
 */
export async function startOrResumeAttempt(userId: string, practiceSetId: string) {
  const set = await prisma.practiceSet.findFirst({ where: { id: practiceSetId, status: "PUBLISHED" } });
  if (!set) throw new HttpError(404, "This practice set is not available.");

  const open = await prisma.attempt.findFirst({ where: { userId, practiceSetId, status: "IN_PROGRESS" }, select: { id: true } });
  if (open) return open.id;

  const items = await prisma.practiceSetQuestion.findMany({
    where: { practiceSetId },
    orderBy: { position: "asc" },
    include: { question: { include: { options: { orderBy: { key: "asc" } }, subject: true } } },
  });
  if (items.length !== set.totalQuestions) throw new HttpError(409, "This practice set is incomplete.");
  if (items.some((i) => i.question.status !== "APPROVED" || !i.question.correctOption || !i.question.subject)) {
    throw new HttpError(409, "This practice set is being updated. Please try again later.");
  }

  for (let tries = 0; tries < 3; tries++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const last = await tx.attempt.aggregate({ where: { userId, practiceSetId }, _max: { attemptNumber: true } });
        const attempt = await tx.attempt.create({
          data: { userId, practiceSetId, attemptNumber: (last._max.attemptNumber ?? 0) + 1 },
        });
        await tx.attemptQuestion.createMany({
          data: items.map((i) => {
            const q = i.question;
            const snapshot: Snapshot = {
              subject: { slug: q.subject!.slug, nameEn: q.subject!.nameEn, nameHi: q.subject!.nameHi },
              topicLabel: q.topicLabel,
              textEn: q.textEn,
              textHi: q.textHi,
              options: q.options.map((o) => ({ key: o.key, textEn: o.textEn, textHi: o.textHi })),
              explanationEn: q.explanationEn,
              explanationHi: q.explanationHi,
            };
            return {
              attemptId: attempt.id,
              questionId: q.id,
              questionVersion: q.version,
              position: i.position,
              subjectSlug: q.subject!.slug,
              snapshot: snapshot as unknown as Prisma.InputJsonValue,
              correctOption: q.correctOption!,
            };
          }),
        });
        return attempt.id;
      });
    } catch (e) {
      // Two tabs starting at once: the unique (user, set, attemptNumber) wins once; resume it.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const again = await prisma.attempt.findFirst({ where: { userId, practiceSetId, status: "IN_PROGRESS" } });
        if (again) return again.id;
        continue;
      }
      throw e;
    }
  }
  throw new HttpError(409, "Could not start the test. Please try again.");
}

async function ownAttempt(attemptId: string, userId: string) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: { practiceSet: { select: { code: true, titleEn: true, titleHi: true } } },
  });
  // Same 404 for "missing" and "someone else's" so ids can't be probed
  if (!attempt || attempt.userId !== userId) throw new HttpError(404, "Attempt not found.");
  return attempt;
}

/** Exam view: questions without answers or explanations, plus saved answers. */
export async function getExamState(attemptId: string, userId: string) {
  const attempt = await ownAttempt(attemptId, userId);
  const rows = await prisma.attemptQuestion.findMany({
    where: { attemptId },
    orderBy: { position: "asc" },
    select: { id: true, position: true, snapshot: true, answer: { select: { selectedOption: true, clientSeq: true } } },
  });
  const questions: ExamQuestion[] = rows.map((r) => {
    const s = r.snapshot as unknown as Snapshot;
    return {
      id: r.id,
      position: r.position,
      subject: s.subject,
      topicLabel: s.topicLabel,
      textEn: s.textEn,
      textHi: s.textHi,
      options: s.options,
    };
  });
  const answers = Object.fromEntries(
    rows.filter((r) => r.answer).map((r) => [r.id, { option: r.answer!.selectedOption, seq: Number(r.answer!.clientSeq) }]),
  );
  return { attempt, questions, answers };
}

export type AnswerInput = { attemptQuestionId: string; selectedOption: OptionKey | null; clientSeq: number };

/**
 * Autosave. Each change carries an increasing clientSeq; an older save that arrives
 * late (slow network, retries) can never overwrite a newer one.
 */
export async function saveAnswers(attemptId: string, userId: string, answers: AnswerInput[]) {
  const attempt = await ownAttempt(attemptId, userId);
  if (attempt.status !== "IN_PROGRESS") throw new HttpError(409, "This test has already been submitted.");
  if (!answers.length) return 0;

  const valid = new Set(
    (
      await prisma.attemptQuestion.findMany({
        where: { attemptId, id: { in: answers.map((a) => a.attemptQuestionId) } },
        select: { id: true },
      })
    ).map((r) => r.id),
  );
  let saved = 0;
  for (const a of answers) {
    if (!valid.has(a.attemptQuestionId)) continue;
    saved += await prisma.$executeRaw`
      INSERT INTO "UserAnswer" ("id", "attemptId", "attemptQuestionId", "selectedOption", "clientSeq", "answeredAt", "updatedAt")
      VALUES (${crypto.randomUUID()}, ${attemptId}, ${a.attemptQuestionId}, ${a.selectedOption}::"OptionKey", ${a.clientSeq}, now(), now())
      ON CONFLICT ("attemptQuestionId") DO UPDATE
        SET "selectedOption" = EXCLUDED."selectedOption", "clientSeq" = EXCLUDED."clientSeq", "updatedAt" = now()
        WHERE "UserAnswer"."clientSeq" < EXCLUDED."clientSeq"`;
  }
  await prisma.attempt.update({ where: { id: attemptId }, data: { lastActiveAt: new Date() } });
  return saved;
}

/**
 * Final submission. Locks the attempt row, so a double click, a retry or two tabs
 * can only ever submit once; repeats return the stored result (idempotent).
 */
export async function submitAttempt(attemptId: string, userId: string, submissionKey: string, finalAnswers: AnswerInput[]) {
  await ownAttempt(attemptId, userId);
  if (finalAnswers.length) {
    try {
      await saveAnswers(attemptId, userId, finalAnswers);
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 409)) throw e;
    }
  }

  return prisma.$transaction(
    async (tx) => {
      const [locked] = await tx.$queryRaw<{ status: string; submissionKey: string | null }[]>`
        SELECT status, "submissionKey" FROM "Attempt" WHERE id = ${attemptId} FOR UPDATE`;
      if (locked.status === "SUBMITTED") return { attemptId, alreadySubmitted: true };

      const questions = await tx.attemptQuestion.findMany({
        where: { attemptId },
        select: { id: true, subjectSlug: true, snapshot: true, correctOption: true, answer: { select: { selectedOption: true } } },
      });
      const result = evaluate(
        questions.map((q) => ({
          id: q.id,
          subjectSlug: q.subjectSlug,
          subjectName: (q.snapshot as unknown as Snapshot).subject.nameEn,
          correctOption: q.correctOption,
        })),
        new Map(questions.map((q) => [q.id, q.answer?.selectedOption ?? null])),
      );

      // Mark each saved answer right or wrong
      const right = [...result.perQuestion].filter(([, v]) => v === true).map(([id]) => id);
      const wrong = [...result.perQuestion].filter(([, v]) => v === false).map(([id]) => id);
      if (right.length) await tx.userAnswer.updateMany({ where: { attemptQuestionId: { in: right } }, data: { isCorrect: true } });
      if (wrong.length) await tx.userAnswer.updateMany({ where: { attemptQuestionId: { in: wrong } }, data: { isCorrect: false } });

      await tx.attempt.update({
        where: { id: attemptId },
        data: {
          status: "SUBMITTED",
          submittedAt: new Date(),
          submissionKey,
          score: result.score,
          correctCount: result.correct,
          incorrectCount: result.incorrect,
          unattemptedCount: result.unattempted,
          subjectBreakdown: result.subjects as unknown as Prisma.InputJsonValue,
        },
      });
      return { attemptId, alreadySubmitted: false };
    },
    { timeout: 20_000 },
  );
}

/** Results + full review. Only available after submission. */
export async function getResult(attemptId: string, userId: string) {
  const attempt = await ownAttempt(attemptId, userId);
  if (attempt.status !== "SUBMITTED") return { attempt, submitted: false as const };
  const rows = await prisma.attemptQuestion.findMany({
    where: { attemptId },
    orderBy: { position: "asc" },
    select: { id: true, position: true, snapshot: true, correctOption: true, answer: { select: { selectedOption: true, isCorrect: true } } },
  });
  const review = rows.map((r) => {
    const s = r.snapshot as unknown as Snapshot;
    return {
      id: r.id,
      position: r.position,
      ...s,
      correctOption: r.correctOption,
      selectedOption: r.answer?.selectedOption ?? null,
      isCorrect: r.answer?.isCorrect ?? null,
    };
  });
  const total = rows.length;
  return {
    attempt,
    submitted: true as const,
    total,
    percentage: total ? Math.round(((attempt.score ?? 0) / total) * 10000) / 100 : 0,
    subjects: (attempt.subjectBreakdown ?? []) as unknown as SubjectResult[],
    review,
  };
}

export async function listAttempts(userId: string, page = 1, pageSize = 20) {
  const [items, total] = await Promise.all([
    prisma.attempt.findMany({
      where: { userId },
      orderBy: { startedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { practiceSet: { select: { code: true, titleEn: true } } },
    }),
    prisma.attempt.count({ where: { userId } }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function studentStats(userId: string) {
  const submitted = await prisma.attempt.findMany({
    where: { userId, status: "SUBMITTED" },
    orderBy: { submittedAt: "asc" },
    select: { score: true, submittedAt: true, subjectBreakdown: true, practiceSet: { select: { code: true } } },
  });
  const scores = submitted.map((a) => a.score ?? 0);
  const subjects = new Map<string, { name: string; correct: number; total: number }>();
  for (const a of submitted) {
    for (const s of (a.subjectBreakdown ?? []) as unknown as SubjectResult[]) {
      const agg = subjects.get(s.subject) ?? { name: s.name, correct: 0, total: 0 };
      agg.correct += s.correct;
      agg.total += s.total;
      subjects.set(s.subject, agg);
    }
  }
  return {
    attempts: submitted.length,
    best: scores.length ? Math.max(...scores) : null,
    average: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
    recent: submitted.slice(-10).map((a) => ({ code: a.practiceSet.code, score: a.score ?? 0, at: a.submittedAt })),
    subjects: [...subjects.entries()].map(([slug, s]) => ({
      slug,
      name: s.name,
      accuracy: s.total ? Math.round((s.correct / s.total) * 100) : 0,
      total: s.total,
    })),
  };
}
