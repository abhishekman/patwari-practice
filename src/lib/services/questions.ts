import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma, type QuestionStatus } from "@/generated/prisma/client";
import { HttpError } from "@/lib/utils/http";
import { approvalProblems, type QuestionEdit } from "@/lib/validations/question";

const withOptions = { options: { orderBy: { key: "asc" } } } as const;

export type QuestionFilters = {
  status?: QuestionStatus;
  subjectId?: string;
  flag?: string;
  q?: string;
  page?: number;
};

export const PAGE_SIZE = 25;

export async function listQuestions(f: QuestionFilters) {
  const where: Prisma.QuestionWhereInput = {
    ...(f.status && { status: f.status }),
    ...(f.subjectId && { subjectId: f.subjectId === "none" ? null : f.subjectId }),
    ...(f.flag && { flags: { has: f.flag } }),
    ...(f.q && {
      OR: [
        { textEn: { contains: f.q, mode: "insensitive" } },
        { textHi: { contains: f.q } },
        { sourceQuestionNumber: f.q },
      ],
    }),
  };
  const page = Math.max(1, f.page ?? 1);
  const [items, total] = await Promise.all([
    prisma.question.findMany({
      where,
      orderBy: [{ pdfDocumentId: "asc" }, { sourceIndex: "asc" }, { createdAt: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { subject: { select: { nameEn: true } }, ...withOptions },
    }),
    prisma.question.count({ where }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getQuestion(id: string) {
  return prisma.question.findUnique({
    where: { id },
    include: {
      ...withOptions,
      subject: true,
      pdfDocument: { select: { id: true, originalName: true } },
      duplicateOf: { select: { id: true, textEn: true, textHi: true } },
      reviewedBy: { select: { name: true } },
      revisions: { orderBy: { version: "desc" }, take: 10, include: { editedBy: { select: { name: true } } } },
    },
  });
}

type FullQuestion = NonNullable<Awaited<ReturnType<typeof getQuestion>>>;

function snapshotOf(q: Pick<FullQuestion, "textEn" | "textHi" | "correctOption" | "explanationEn" | "explanationHi" | "subjectId" | "topicLabel" | "difficulty" | "status"> & { options: { key: string; textEn: string | null; textHi: string | null }[] }) {
  return {
    status: q.status,
    subjectId: q.subjectId,
    topicLabel: q.topicLabel,
    difficulty: q.difficulty,
    textEn: q.textEn,
    textHi: q.textHi,
    options: q.options.map((o) => ({ key: o.key, textEn: o.textEn, textHi: o.textHi })),
    correctOption: q.correctOption,
    explanationEn: q.explanationEn,
    explanationHi: q.explanationHi,
  };
}

/**
 * Saves an admin edit as a new version. The previous version is stored in
 * QuestionRevision; past attempts keep their own frozen copy and never change.
 */
export async function updateQuestion(id: string, input: QuestionEdit, adminId: string, approve: boolean) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.question.findUnique({ where: { id }, include: withOptions });
    if (!current) throw new HttpError(404, "Question not found.");

    const problems = approvalProblems({ ...input, options: input.options });
    let status: QuestionStatus = current.status;
    if (approve) {
      if (problems.length) throw new HttpError(400, problems.join(" "));
      status = "APPROVED";
    } else if (current.status === "APPROVED" && problems.length) {
      status = "NEEDS_CORRECTION"; // an approved question must stay valid
    } else if (current.status === "NEEDS_CORRECTION" && !problems.length) {
      status = "PENDING_REVIEW";
    }

    await tx.questionRevision.create({
      data: { questionId: id, version: current.version, snapshot: snapshotOf(current), editedById: adminId },
    });
    const updated = await tx.question.update({
      where: { id },
      data: {
        version: { increment: 1 },
        status,
        subjectId: input.subjectId,
        topicLabel: input.topicLabel,
        difficulty: input.difficulty,
        textEn: input.textEn,
        textHi: input.textHi,
        correctOption: input.correctOption,
        explanationEn: input.explanationEn,
        explanationHi: input.explanationHi,
        // Human-reviewed now: clear parser flags that the edit resolved
        flags: current.flags.filter((f) => f === "duplicate" && !!current.duplicateOfId),
        reviewedById: adminId,
        reviewedAt: new Date(),
      },
    });
    for (const o of input.options) {
      await tx.questionOption.upsert({
        where: { questionId_key: { questionId: id, key: o.key } },
        create: { questionId: id, key: o.key, textEn: o.textEn, textHi: o.textHi },
        update: { textEn: o.textEn, textHi: o.textHi },
      });
    }
    return updated;
  });
}

export async function setQuestionStatus(ids: string[], status: "APPROVED" | "REJECTED" | "ARCHIVED", adminId: string) {
  if (!ids.length) return { changed: 0, skipped: [] as { id: string; reason: string }[] };
  const questions = await prisma.question.findMany({ where: { id: { in: ids } }, include: withOptions });
  const ok: string[] = [];
  const skipped: { id: string; reason: string }[] = [];
  for (const q of questions) {
    if (status === "APPROVED") {
      const problems = approvalProblems(q);
      if (problems.length) {
        skipped.push({ id: q.id, reason: problems[0] });
        continue;
      }
    }
    ok.push(q.id);
  }
  const res = await prisma.question.updateMany({
    where: { id: { in: ok } },
    data: { status, reviewedById: adminId, reviewedAt: new Date() },
  });
  return { changed: res.count, skipped };
}

/**
 * Approves every pending question the parser found nothing wrong with
 * (no flags that block approval) and that passes the approval rules.
 */
export async function approveClean(adminId: string, minConfidence = 0.9) {
  const candidates = await prisma.question.findMany({
    where: { status: "PENDING_REVIEW", extractionConfidence: { gte: minConfidence }, duplicateOfId: null },
    select: { id: true },
  });
  return setQuestionStatus(
    candidates.map((c) => c.id),
    "APPROVED",
    adminId,
  );
}

export async function questionStats() {
  const [byStatus, approvedBySubject, subjects] = await Promise.all([
    prisma.question.groupBy({ by: ["status"], _count: true }),
    prisma.question.groupBy({ by: ["subjectId"], where: { status: "APPROVED" }, _count: true }),
    prisma.subject.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Partial<Record<QuestionStatus, number>>;
  const approvedCount = new Map(approvedBySubject.map((s) => [s.subjectId, s._count]));
  const perSubject = subjects.map((s) => ({ ...s, approved: approvedCount.get(s.id) ?? 0 }));
  const bucket = (b: string) => perSubject.filter((s) => s.setBucket === b).reduce((n, s) => n + s.approved, 0);
  return {
    status,
    total: byStatus.reduce((n, s) => n + s._count, 0),
    perSubject,
    buckets: { ENGLISH: bucket("ENGLISH"), MATHEMATICS: bucket("MATHEMATICS"), OTHER: bucket("OTHER") },
  };
}
