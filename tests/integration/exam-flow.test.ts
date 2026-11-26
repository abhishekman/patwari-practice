/**
 * End-to-end service flow against a real database: generate a set from approved
 * questions, start an attempt, autosave (including a stale out-of-order save),
 * edit a question afterwards, submit twice, and check the frozen result.
 * Creates its own uniquely-named data and removes it afterwards.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";

// The browser sends Date.now()-based sequence numbers; they must fit the column (BIGINT).
const SEQ = 1_795_000_000_000;
const url = process.env.DATABASE_URL;
const tag = `itest-${Date.now()}`;
let adminId = "";
let studentId = "";
let otherId = "";
const subjectIds: Record<string, string> = {};

describe.skipIf(!url)("exam flow", () => {
  beforeAll(async () => {
    // Isolate: archive existing sets' questions from selection by using fresh subjects
    for (const [slug, bucket] of [["english", "ENGLISH"], ["mathematics", "MATHEMATICS"], ["general-knowledge", "OTHER"]] as const) {
      const s = await prisma.subject.findUniqueOrThrow({ where: { slug } });
      subjectIds[bucket] = s.id;
    }
    adminId = (await prisma.user.create({ data: { name: "Admin", email: `${tag}-a@example.test`, role: "ADMIN" } })).id;
    studentId = (await prisma.user.create({ data: { name: "Student", email: `${tag}-s@example.test` } })).id;
    otherId = (await prisma.user.create({ data: { name: "Other", email: `${tag}-o@example.test` } })).id;
    for (const bucket of ["ENGLISH", "MATHEMATICS", "OTHER"]) {
      for (let i = 0; i < 40; i++) {
        await prisma.question.create({
          data: {
            status: "APPROVED",
            subjectId: subjectIds[bucket],
            textEn: `${tag} ${bucket} question ${i}`,
            correctOption: "A",
            explanationEn: "Because A.",
            contentHash: `${tag}-${bucket}-${i}`,
            options: { create: ["A", "B", "C", "D"].map((k) => ({ key: k as "A", textEn: `opt ${k}` })) },
          },
        });
      }
    }
  });

  afterAll(async () => {
    const qIds = (await prisma.question.findMany({ where: { contentHash: { startsWith: tag } }, select: { id: true } })).map((q) => q.id);
    const setIds = (await prisma.practiceSetQuestion.findMany({ where: { questionId: { in: qIds } }, select: { practiceSetId: true } })).map((s) => s.practiceSetId);
    await prisma.attempt.deleteMany({ where: { userId: { in: [studentId, otherId] } } });
    await prisma.practiceSet.deleteMany({ where: { id: { in: setIds } } });
    await prisma.question.deleteMany({ where: { id: { in: qIds } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
    await prisma.$disconnect();
  });

  it("runs generate → start → autosave → submit (idempotent) with frozen snapshots", async () => {
    const { generatePracticeSets } = await import("@/lib/services/practice-sets");
    const { startOrResumeAttempt, saveAnswers, submitAttempt, getResult, getExamState } = await import("@/lib/services/attempts");

    // Only this test's questions are approved in its subjects? Not guaranteed, so just check structure.
    const [code] = await generatePracticeSets(1, adminId, true);
    const set = await prisma.practiceSet.findUniqueOrThrow({ where: { code }, include: { questions: { include: { question: { include: { subject: true } } } } } });
    expect(set.questions).toHaveLength(120);
    expect(new Set(set.questions.map((q) => q.questionId)).size).toBe(120);
    const bucketAt = (pos: number) => set.questions.find((q) => q.position === pos)!.question.subject!.setBucket;
    expect(bucketAt(1)).toBe("ENGLISH");
    expect(bucketAt(41)).toBe("MATHEMATICS");
    expect(bucketAt(120)).toBe("OTHER");

    const attemptId = await startOrResumeAttempt(studentId, set.id);
    expect(await startOrResumeAttempt(studentId, set.id)).toBe(attemptId); // resume, not duplicate

    const state = await getExamState(attemptId, studentId);
    expect(JSON.stringify(state.questions)).not.toMatch(/correctOption|explanation/);
    await expect(getExamState(attemptId, otherId)).rejects.toMatchObject({ status: 404 });

    const [q1, q2] = state.questions;
    const correct1 = (await prisma.attemptQuestion.findUniqueOrThrow({ where: { id: q1.id } })).correctOption;
    await saveAnswers(attemptId, studentId, [{ attemptQuestionId: q1.id, selectedOption: correct1, clientSeq: SEQ + 10 }]);
    // stale save arriving late must not overwrite
    await saveAnswers(attemptId, studentId, [{ attemptQuestionId: q1.id, selectedOption: correct1 === "A" ? "B" : "A", clientSeq: SEQ + 5 }]);
    await saveAnswers(attemptId, studentId, [{ attemptQuestionId: q2.id, selectedOption: correct1 === "A" ? "B" : "A", clientSeq: SEQ + 11 }]);

    // Admin edits a question after the attempt started: the attempt must not change
    const live = await prisma.attemptQuestion.findUniqueOrThrow({ where: { id: q1.id } });
    await prisma.question.update({ where: { id: live.questionId }, data: { correctOption: correct1 === "A" ? "D" : "A", version: { increment: 1 } } });

    const first = await submitAttempt(attemptId, studentId, `${tag}-key`, []);
    const second = await submitAttempt(attemptId, studentId, `${tag}-key`, []);
    expect(first.alreadySubmitted).toBe(false);
    expect(second.alreadySubmitted).toBe(true);

    const result = await getResult(attemptId, studentId);
    expect(result.submitted).toBe(true);
    if (!result.submitted) return;
    expect(result.attempt.correctCount).toBeGreaterThanOrEqual(1);
    expect(result.attempt.unattemptedCount).toBe(118);
    expect(result.attempt.score! + result.attempt.incorrectCount! + result.attempt.unattemptedCount!).toBe(120);
    expect(result.review[0].correctOption).toBe(correct1); // frozen, not the edited answer
    await expect(saveAnswers(attemptId, studentId, [{ attemptQuestionId: q1.id, selectedOption: "C", clientSeq: SEQ + 99 }])).rejects.toMatchObject({ status: 409 });

    const retake = await startOrResumeAttempt(studentId, set.id);
    expect(retake).not.toBe(attemptId);
    expect((await prisma.attempt.findUniqueOrThrow({ where: { id: retake } })).attemptNumber).toBe(2);
  });
});
