import { apiAdmin } from "@/lib/session";
import { handle, HttpError } from "@/lib/utils/http";
import { prisma } from "@/lib/prisma";

/** Progress polling for the PDF management screen. */
export async function GET(_request: Request, ctx: RouteContext<"/api/admin/pdf/jobs/[id]">) {
  return handle(async () => {
    await apiAdmin();
    const { id } = await ctx.params;
    const job = await prisma.pDFProcessingJob.findUnique({
      where: { id },
      select: {
        id: true, status: true, stage: true, pagesTotal: true, pagesProcessed: true,
        questionsFound: true, questionsFlagged: true, duplicatesFound: true, errors: true, finishedAt: true,
      },
    });
    if (!job) throw new HttpError(404, "Job not found.");
    return Response.json(job);
  });
}
