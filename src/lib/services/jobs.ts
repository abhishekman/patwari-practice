import "server-only";
import { after } from "next/server";
import { tasks } from "@trigger.dev/sdk";
import { prisma } from "@/lib/prisma";
import { runJobInline, parseAndSave, markFailed } from "./pdf-import";
import type { processPdf } from "@/trigger/process-pdf";

/**
 * Hands a PDF job to the background runner.
 * - With TRIGGER_SECRET_KEY: Trigger.dev (production; survives deploys and long OCR).
 * - Without it, in development only: runs in this process after the response is sent.
 */
export async function dispatchPdfJob(jobId: string, opts: { reparseOnly?: boolean } = {}) {
  if (process.env.TRIGGER_SECRET_KEY) {
    const handle = await tasks.trigger<typeof processPdf>("process-pdf", { jobId, reparseOnly: opts.reparseOnly });
    await prisma.pDFProcessingJob.update({ where: { id: jobId }, data: { externalRunId: handle.id } });
    return;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Background processing is not configured (TRIGGER_SECRET_KEY).");
  }
  after(async () => {
    try {
      if (opts.reparseOnly) await parseAndSave(jobId);
      else await runJobInline(jobId);
    } catch (e) {
      await markFailed(jobId, e);
      console.error("[pdf-job] failed", e);
    }
  });
}
