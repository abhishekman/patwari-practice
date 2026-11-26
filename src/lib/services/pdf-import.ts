/**
 * PDF import pipeline, shared by the Trigger.dev task, the local dev runner and the
 * offline CLI. Every step is idempotent so any batch can be retried safely:
 *   extract (per page → PdfPageText) → parse (whole document) → save (pending questions)
 * Questions are only ever created as PENDING_REVIEW or NEEDS_CORRECTION, and a re-run
 * never overwrites a question an admin has already reviewed.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { extractPage, getPageCount, type ExtractedPage } from "@/lib/pdf/extract";
import { isBlocked, parseQuestions, type ParsedQuestion } from "@/lib/pdf/parse";
import { downloadToFile } from "@/lib/storage";
import { subjectFromMap, subjectMapSchema, suggestSubject } from "./subject-classifier";

export const PAGE_BATCH = 40;

async function jobWithDoc(jobId: string) {
  return prisma.pDFProcessingJob.findUniqueOrThrow({ where: { id: jobId }, include: { pdfDocument: true } });
}

async function recordError(jobId: string, page: number | null, message: string) {
  const job = await prisma.pDFProcessingJob.findUniqueOrThrow({ where: { id: jobId }, select: { errors: true } });
  const errors = (Array.isArray(job.errors) ? job.errors : []) as { page: number | null; message: string }[];
  errors.push({ page, message: message.slice(0, 500) });
  await prisma.pDFProcessingJob.update({ where: { id: jobId }, data: { errors: errors.slice(-200) } });
}

/** Step 0: download the PDF and count pages. Returns the local file path (caller cleans up). */
export async function preparePdf(jobId: string): Promise<{ file: string; dir: string; pageCount: number }> {
  const job = await jobWithDoc(jobId);
  const dir = await mkdtemp(path.join(tmpdir(), "pdfjob-"));
  const file = path.join(dir, "source.pdf");
  await downloadToFile(job.pdfDocument.storageKey, file);
  const pageCount = await getPageCount(file);
  await prisma.$transaction([
    prisma.pDFDocument.update({ where: { id: job.pdfDocumentId }, data: { pageCount, status: "PROCESSING" } }),
    prisma.pDFProcessingJob.update({
      where: { id: jobId },
      data: { pagesTotal: pageCount, status: "RUNNING", stage: "EXTRACTING", startedAt: job.startedAt ?? new Date() },
    }),
  ]);
  return { file, dir, pageCount };
}

/** Step 1: extract a range of pages. Pages already stored are skipped. */
export async function extractBatch(jobId: string, file: string, from: number, to: number) {
  const job = await jobWithDoc(jobId);
  const done = new Set(
    (
      await prisma.pdfPageText.findMany({
        where: { pdfDocumentId: job.pdfDocumentId, page: { gte: from, lte: to } },
        select: { page: true },
      })
    ).map((p) => p.page),
  );
  for (let page = from; page <= to; page++) {
    if (done.has(page)) continue;
    try {
      const extracted = await extractPage(file, page);
      await savePageText(job.pdfDocumentId, extracted);
    } catch (e) {
      await recordError(jobId, page, (e as Error).message);
    }
  }
  const pagesProcessed = await prisma.pdfPageText.count({ where: { pdfDocumentId: job.pdfDocumentId } });
  await prisma.pDFProcessingJob.update({ where: { id: jobId }, data: { pagesProcessed } });
}

export async function savePageText(pdfDocumentId: string, p: ExtractedPage) {
  await prisma.pdfPageText.upsert({
    where: { pdfDocumentId_page: { pdfDocumentId, page: p.page } },
    create: { pdfDocumentId, page: p.page, lines: p.lines as unknown as Prisma.InputJsonValue },
    update: { lines: p.lines as unknown as Prisma.InputJsonValue },
  });
}

/** Steps 2+3: parse every stored page and save questions as pending. */
export async function parseAndSave(jobId: string) {
  const job = await jobWithDoc(jobId);
  await prisma.pDFProcessingJob.update({ where: { id: jobId }, data: { stage: "PARSING" } });

  const rows = await prisma.pdfPageText.findMany({
    where: { pdfDocumentId: job.pdfDocumentId },
    orderBy: { page: "asc" },
  });
  const pages: ExtractedPage[] = rows.map((r) => ({
    page: r.page,
    width: 595,
    lines: r.lines as unknown as ExtractedPage["lines"],
  }));
  const parsed = parseQuestions(pages);

  await prisma.pDFProcessingJob.update({ where: { id: jobId }, data: { stage: "SAVING", questionsFound: parsed.length } });
  const result = await saveParsedQuestions(job.pdfDocumentId, parsed, job.pdfDocument.subjectMap);

  await prisma.$transaction([
    prisma.pDFProcessingJob.update({
      where: { id: jobId },
      data: {
        status: "SUCCEEDED",
        stage: "DONE",
        finishedAt: new Date(),
        questionsFound: parsed.length,
        questionsFlagged: result.flagged,
        duplicatesFound: result.duplicates,
      },
    }),
    prisma.pDFDocument.update({ where: { id: job.pdfDocumentId }, data: { status: "PROCESSED" } }),
  ]);
  return result;
}

export async function saveParsedQuestions(pdfDocumentId: string, parsed: ParsedQuestion[], rawMap: unknown) {
  const map = subjectMapSchema.safeParse(rawMap).success ? subjectMapSchema.parse(rawMap) : null;
  const subjects = new Map((await prisma.subject.findMany({ select: { id: true, slug: true } })).map((s) => [s.slug, s.id]));

  // Existing questions (other documents or earlier imports) for duplicate detection
  const existing = new Map<string, string>();
  for (const q of await prisma.question.findMany({
    where: { status: { not: "REJECTED" } },
    select: { id: true, contentHash: true, pdfDocumentId: true, sourceIndex: true },
  })) {
    if (!(q.pdfDocumentId === pdfDocumentId)) existing.set(q.contentHash, q.id);
  }
  const reviewed = new Set(
    (
      await prisma.question.findMany({
        where: { pdfDocumentId, reviewedAt: { not: null } },
        select: { sourceIndex: true },
      })
    ).map((q) => q.sourceIndex),
  );

  let created = 0;
  let updated = 0;
  let flagged = 0;
  let duplicates = 0;
  const firstInDoc = new Map<string, number>();

  for (const q of parsed) {
    if (reviewed.has(q.sourceIndex)) continue; // never overwrite an admin's work

    const slug = subjectFromMap(map, q.page) ?? suggestSubject(q);
    const flags: string[] = [...q.flags];
    let duplicateOfIndex: number | undefined;
    const dupExisting = existing.get(q.contentHash);
    if (firstInDoc.has(q.contentHash)) duplicateOfIndex = firstInDoc.get(q.contentHash);
    else firstInDoc.set(q.contentHash, q.sourceIndex);
    if (dupExisting || duplicateOfIndex !== undefined) {
      flags.push("duplicate");
      duplicates++;
    }
    const blocked = isBlocked(q.flags) || flags.includes("duplicate");
    if (blocked) flagged++;

    const data = {
      status: blocked ? ("NEEDS_CORRECTION" as const) : ("PENDING_REVIEW" as const),
      subjectId: subjects.get(slug) ?? null,
      textEn: q.textEn,
      textHi: q.textHi,
      correctOption: q.correctOption,
      explanationEn: q.explanationEn,
      explanationHi: q.explanationHi,
      pdfPage: q.page,
      sourceQuestionNumber: q.sourceNumber,
      topicLabel: q.topicLabel,
      extractionConfidence: q.confidence,
      extractionNotes: q.notes.length ? q.notes.join("\n") : null,
      flags,
      contentHash: q.contentHash,
      duplicateOfId: dupExisting ?? null,
    };

    await prisma.$transaction(async (tx) => {
      const prev = await tx.question.findUnique({
        where: { pdfDocumentId_sourceIndex: { pdfDocumentId, sourceIndex: q.sourceIndex } },
        select: { id: true },
      });
      const saved = prev
        ? await tx.question.update({ where: { id: prev.id }, data })
        : await tx.question.create({ data: { ...data, pdfDocumentId, sourceIndex: q.sourceIndex } });
      await tx.questionOption.deleteMany({ where: { questionId: saved.id } });
      if (q.options.length) {
        await tx.questionOption.createMany({
          data: q.options.map((o) => ({ questionId: saved.id, key: o.key, textEn: o.textEn, textHi: o.textHi })),
        });
      }
      if (prev) updated++;
      else created++;
    });
  }

  // Link in-document duplicates to their first occurrence
  if (duplicates) {
    const byIndex = new Map(
      (
        await prisma.question.findMany({ where: { pdfDocumentId }, select: { id: true, sourceIndex: true, contentHash: true } })
      ).map((q) => [q.sourceIndex, q]),
    );
    for (const [hash, firstIndex] of firstInDoc) {
      const first = byIndex.get(firstIndex);
      if (!first) continue;
      await prisma.question.updateMany({
        where: { pdfDocumentId, contentHash: hash, sourceIndex: { not: firstIndex }, reviewedAt: null },
        data: { duplicateOfId: first.id },
      });
    }
  }
  return { created, updated, flagged, duplicates, total: parsed.length };
}

/** Full run in one process (local development and the offline CLI). */
export async function runJobInline(jobId: string) {
  let dir: string | undefined;
  try {
    const prep = await preparePdf(jobId);
    dir = prep.dir;
    for (let from = 1; from <= prep.pageCount; from += PAGE_BATCH) {
      await extractBatch(jobId, prep.file, from, Math.min(from + PAGE_BATCH - 1, prep.pageCount));
    }
    return await parseAndSave(jobId);
  } catch (e) {
    await markFailed(jobId, e);
    throw e;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

export async function markFailed(jobId: string, e: unknown) {
  await recordError(jobId, null, e instanceof Error ? e.message : String(e)).catch(() => {});
  await prisma.pDFProcessingJob
    .update({ where: { id: jobId }, data: { status: "FAILED", finishedAt: new Date() } })
    .catch(() => {});
  const job = await prisma.pDFProcessingJob.findUnique({ where: { id: jobId }, select: { pdfDocumentId: true } });
  if (job) await prisma.pDFDocument.update({ where: { id: job.pdfDocumentId }, data: { status: "FAILED" } }).catch(() => {});
}
