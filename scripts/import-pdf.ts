/**
 * Offline bulk import: reuses page JSON written by `npm run pdf:extract` so the
 * 2,500-page OCR never has to run inside the app or a background job.
 *
 *   npm run import:pdf -- <file.pdf> <extractDir> [--subject-map map.json] [--uploaded-by admin@example.com]
 *   npm run import:pdf -- --reclassify <documentId> --subject-map map.json
 *     (stores confirmed subject ranges and re-saves unreviewed questions from the stored page text)
 *
 * 1. Creates the PDFDocument (sha256, size, page count). The same file can't be imported twice.
 * 2. Uploads the PDF to storage (R2/S3, or ./.storage locally) so it can be re-processed later.
 * 3. Loads every page JSON into PdfPageText.
 * 4. Parses all pages and saves questions, only ever as PENDING_REVIEW / NEEDS_CORRECTION.
 *    No answer or explanation is ever filled in that the source doesn't contain.
 * 5. Records a SUCCEEDED PDFProcessingJob with the counts, and prints a summary.
 */
import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/db";
import { getPageCount, type ExtractedPage } from "../src/lib/pdf/extract";
import { parseQuestions } from "../src/lib/pdf/parse";
import { putObject } from "../src/lib/storage";
import { saveParsedQuestions, savePageText } from "../src/lib/services/pdf-import";
import { subjectMapSchema } from "../src/lib/services/subject-classifier";

function option(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function readPages(dir: string): Promise<ExtractedPage[]> {
  const files = (await readdir(dir)).filter((f) => /^\d+\.json$/.test(f)).sort();
  const pages: ExtractedPage[] = [];
  for (const f of files) {
    const p = JSON.parse(await readFile(path.join(dir, f), "utf8")) as ExtractedPage;
    if (typeof p.page !== "number" || !Array.isArray(p.lines)) throw new Error(`${f}: not an extracted page`);
    pages.push(p);
  }
  return pages;
}

export async function printSummary(pdfDocumentId: string) {
  const rows = await prisma.question.groupBy({
    by: ["subjectId", "status"],
    where: { pdfDocumentId },
    _count: { _all: true },
  });
  const subjects = new Map((await prisma.subject.findMany()).map((s) => [s.id, s.slug]));
  const table: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const slug = (r.subjectId && subjects.get(r.subjectId)) || "(none)";
    table[slug] ??= {};
    table[slug][r.status] = r._count._all;
  }
  console.table(table);
}

async function reclassify(documentId: string, mapFile: string | undefined) {
  if (!mapFile) throw new Error("--reclassify needs --subject-map <file.json>");
  const subjectMap = subjectMapSchema.parse(JSON.parse(await readFile(mapFile, "utf8")));
  const doc = await prisma.pDFDocument.update({ where: { id: documentId }, data: { subjectMap } });
  const rows = await prisma.pdfPageText.findMany({ where: { pdfDocumentId: doc.id }, orderBy: { page: "asc" } });
  const pages: ExtractedPage[] = rows.map((r) => ({ page: r.page, width: 595, lines: r.lines as unknown as ExtractedPage["lines"] }));
  const result = await saveParsedQuestions(doc.id, parseQuestions(pages), subjectMap);
  console.log(`Re-classified ${result.updated} unreviewed questions (reviewed ones are never changed).`);
  await printSummary(doc.id);
}

async function main() {
  const reclassifyId = option("reclassify");
  if (reclassifyId) return reclassify(reclassifyId, option("subject-map"));

  const [pdf, extractDir] = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && !all[i - 1]?.startsWith("--"));
  if (!pdf || !extractDir) {
    throw new Error("usage: npm run import:pdf -- <file.pdf> <extractDir> [--subject-map map.json] [--uploaded-by email]");
  }

  // Subject page ranges (admin-confirmed). Optional; without them a keyword heuristic suggests subjects.
  const mapFile = option("subject-map");
  const subjectMap = mapFile ? subjectMapSchema.parse(JSON.parse(await readFile(mapFile, "utf8"))) : null;

  const bytes = await readFile(pdf);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const existing = await prisma.pDFDocument.findUnique({ where: { sha256 } });
  if (existing) {
    throw new Error(`This PDF was already imported (document ${existing.id}, "${existing.originalName}"). Nothing changed.`);
  }
  const pageCount = await getPageCount(pdf);
  const pages = await readPages(extractDir);
  if (!pages.length) throw new Error(`No page JSON files found in ${extractDir}`);
  const outside = pages.filter((p) => p.page < 1 || p.page > pageCount);
  if (outside.length) throw new Error(`${outside.length} page files are outside 1–${pageCount}; wrong extract folder?`);

  const uploaderEmail = option("uploaded-by");
  const uploader = uploaderEmail
    ? await prisma.user.findUniqueOrThrow({ where: { email: uploaderEmail.trim().toLowerCase() } })
    : await prisma.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });

  console.log(`PDF: ${path.basename(pdf)} · ${pageCount} pages · ${(bytes.length / 1048576).toFixed(1)} MB`);
  console.log(`Extracted pages found: ${pages.length}${pages.length < pageCount ? ` (missing ${pageCount - pages.length})` : ""}`);

  const storageKey = `pdfs/${randomUUID()}.pdf`;
  await putObject(storageKey, bytes);
  console.log(`Uploaded to storage: ${storageKey}`);

  const doc = await prisma.pDFDocument.create({
    data: {
      originalName: path.basename(pdf),
      storageKey,
      sha256,
      sizeBytes: (await stat(pdf)).size,
      pageCount,
      status: "PROCESSING",
      subjectMap: subjectMap ?? undefined,
      uploadedById: uploader?.id,
    },
  });
  const job = await prisma.pDFProcessingJob.create({
    data: {
      pdfDocumentId: doc.id,
      status: "RUNNING",
      stage: "EXTRACTING",
      pagesTotal: pageCount,
      startedAt: new Date(),
      externalRunId: "offline-import",
    },
  });

  try {
    let n = 0;
    for (const p of pages) {
      await savePageText(doc.id, p);
      if (++n % 250 === 0) console.log(`  page text saved: ${n}/${pages.length}`);
    }
    await prisma.pDFProcessingJob.update({ where: { id: job.id }, data: { pagesProcessed: pages.length, stage: "PARSING" } });

    const parsed = parseQuestions(pages);
    console.log(`Parsed questions: ${parsed.length}. Saving as pending review…`);
    await prisma.pDFProcessingJob.update({ where: { id: job.id }, data: { stage: "SAVING", questionsFound: parsed.length } });
    const result = await saveParsedQuestions(doc.id, parsed, subjectMap);

    const missing = pages.length < pageCount ? [{ page: null, message: `${pageCount - pages.length} pages not extracted` }] : undefined;
    await prisma.$transaction([
      prisma.pDFProcessingJob.update({
        where: { id: job.id },
        data: {
          status: "SUCCEEDED",
          stage: "DONE",
          finishedAt: new Date(),
          questionsFound: result.total,
          questionsFlagged: result.flagged,
          duplicatesFound: result.duplicates,
          errors: missing,
        },
      }),
      prisma.pDFDocument.update({ where: { id: doc.id }, data: { status: "PROCESSED" } }),
    ]);

    console.log("\nImport finished");
    console.log(`  document id : ${doc.id}`);
    console.log(`  total       : ${result.total}`);
    console.log(`  flagged     : ${result.flagged} (NEEDS_CORRECTION)`);
    console.log(`  duplicates  : ${result.duplicates}`);
    console.log(`  pending     : ${result.total - result.flagged} (PENDING_REVIEW)`);
    console.log("Per subject:");
    await printSummary(doc.id);
    console.log("Nothing is live yet: an admin must review and approve questions in the Question bank.");
  } catch (e) {
    await prisma.pDFProcessingJob.update({
      where: { id: job.id },
      data: { status: "FAILED", finishedAt: new Date(), errors: [{ page: null, message: String((e as Error).message).slice(0, 500) }] },
    });
    await prisma.pDFDocument.update({ where: { id: doc.id }, data: { status: "FAILED" } });
    throw e;
  }
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith("import-pdf")) {
  main()
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
