/**
 * Background PDF processing on Trigger.dev (deployed from this same repository with
 * `npx trigger.dev deploy`). Runs in a container that has poppler + Tesseract (hin),
 * so long OCR work never happens inside a Vercel function.
 * Every step is idempotent: if the run is retried it resumes where it stopped.
 */
import { logger, metadata, task } from "@trigger.dev/sdk";
import { rm } from "node:fs/promises";
import { PAGE_BATCH, extractBatch, markFailed, parseAndSave, preparePdf } from "@/lib/services/pdf-import";

export const processPdf = task({
  id: "process-pdf",
  machine: "small-2x",
  maxDuration: 60 * 60 * 6, // seconds; a 2,500-page OCR run takes ~2 hours on one core
  queue: { concurrencyLimit: 2 },
  retry: { maxAttempts: 3, minTimeoutInMs: 10_000, factor: 2 },
  run: async (payload: { jobId: string; reparseOnly?: boolean }, { ctx }) => {
    const { jobId } = payload;
    if (payload.reparseOnly) return parseAndSave(jobId);

    const { file, dir, pageCount } = await preparePdf(jobId);
    try {
      for (let from = 1; from <= pageCount; from += PAGE_BATCH) {
        const to = Math.min(from + PAGE_BATCH - 1, pageCount);
        await extractBatch(jobId, file, from, to);
        metadata.set("pagesProcessed", to);
        logger.info(`Extracted pages ${from}-${to} of ${pageCount}`);
      }
      return await parseAndSave(jobId);
    } catch (error) {
      if (ctx.attempt.number >= 3) await markFailed(jobId, error);
      throw error;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
});
