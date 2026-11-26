import type { Metadata } from "next";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PdfUpload } from "@/components/admin/pdf-upload";
import { JobProgress } from "@/components/admin/job-progress";
import { SubjectMapEditor } from "@/components/admin/subject-map-editor";
import { ActionButton } from "@/components/action-button";
import { retryJobAction } from "@/actions/admin";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "PDF management" };

export default async function PdfManagementPage() {
  await requireAdmin();
  const [docs, subjects] = await Promise.all([
    prisma.pDFDocument.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        uploadedBy: { select: { name: true } },
        jobs: { orderBy: { createdAt: "desc" } },
        _count: { select: { questions: true } },
      },
    }),
    prisma.subject.findMany({ orderBy: { sortOrder: "asc" }, select: { slug: true, nameEn: true } }),
  ]);
  const statusCounts = await prisma.question.groupBy({ by: ["pdfDocumentId", "status"], _count: true });

  return (
    <>
      <PageHeader
        title="PDF management"
        description="Upload question-bank PDFs. Text is extracted (with Hindi OCR) in the background; questions arrive as pending and only go live after review."
      />
      <PdfUpload />
      <div className="mt-6 grid gap-4">
        {docs.length === 0 && <p className="text-muted-foreground">No PDFs uploaded yet.</p>}
        {docs.map((d) => {
          const job = d.jobs[0];
          const counts = Object.fromEntries(statusCounts.filter((c) => c.pdfDocumentId === d.id).map((c) => [c.status, c._count]));
          const running = job && (job.status === "RUNNING" || job.status === "QUEUED");
          return (
            <Card key={d.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="break-all">{d.originalName}</CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {(d.sizeBytes / 1024 / 1024).toFixed(1)} MB · {d.pageCount ?? "?"} pages · uploaded {formatDateTime(d.createdAt)}
                      {d.uploadedBy && ` by ${d.uploadedBy.name}`}
                    </p>
                  </div>
                  <Badge variant={d.status === "PROCESSED" ? "success" : d.status === "FAILED" ? "destructive" : "accent"}>{d.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                {job && <JobProgress jobId={job.id} initial={{ ...job, errors: (job.errors ?? []) as { page: number | null; message: string }[] }} />}
                <div className="flex flex-wrap gap-2 text-sm">
                  <Badge variant="outline">{d._count.questions} questions</Badge>
                  {counts.APPROVED ? <Badge variant="success">{counts.APPROVED} approved</Badge> : null}
                  {counts.PENDING_REVIEW ? <Badge variant="secondary">{counts.PENDING_REVIEW} pending review</Badge> : null}
                  {counts.NEEDS_CORRECTION ? <Badge variant="accent">{counts.NEEDS_CORRECTION} need correction</Badge> : null}
                  {counts.REJECTED ? <Badge variant="destructive">{counts.REJECTED} rejected</Badge> : null}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  {!running && (
                    <ActionButton variant="outline" size="sm" action={retryJobAction.bind(null, d.id)}>
                      Retry / resume processing
                    </ActionButton>
                  )}
                </div>
                <SubjectMapEditor documentId={d.id} initial={d.subjectMap ? JSON.stringify(d.subjectMap, null, 2) : ""} subjects={subjects} />
                <p className="text-xs text-muted-foreground">
                  Import history: {d.jobs.map((j) => `#${j.attemptNo} ${j.status.toLowerCase()} ${formatDateTime(j.createdAt)}`).join(" · ")}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
