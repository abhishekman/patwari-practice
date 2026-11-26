"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Progress } from "@/components/ui/progress";

type Job = {
  id: string;
  status: string;
  stage: string;
  pagesTotal: number | null;
  pagesProcessed: number;
  questionsFound: number;
  questionsFlagged: number;
  duplicatesFound: number;
  errors: { page: number | null; message: string }[] | null;
};

const STAGE_LABEL: Record<string, string> = {
  QUEUED: "Queued",
  EXTRACTING: "Extracting text and running Hindi OCR",
  PARSING: "Identifying questions",
  SAVING: "Saving questions for review",
  DONE: "Finished",
};

/** Polls the job while it runs. */
export function JobProgress({ jobId, initial }: { jobId: string; initial: Job }) {
  const [job, setJob] = useState(initial);
  const router = useRouter();
  const active = job.status === "RUNNING" || job.status === "QUEUED";

  useEffect(() => {
    if (!active) return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/admin/pdf/jobs/${jobId}`);
      if (!res.ok) return;
      const next = (await res.json()) as Job;
      setJob(next);
      if (next.status !== "RUNNING" && next.status !== "QUEUED") router.refresh();
    }, 4000);
    return () => clearInterval(t);
  }, [active, jobId, router]);

  const pct = job.pagesTotal ? (job.pagesProcessed / job.pagesTotal) * 100 : 0;
  const errors = job.errors ?? [];
  return (
    <div className="grid gap-2 rounded-md bg-secondary/50 p-3 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <span className="font-medium">{job.status === "FAILED" ? "Failed" : STAGE_LABEL[job.stage] ?? job.stage}</span>
        <span className="tabular-nums text-muted-foreground">
          {job.pagesProcessed}/{job.pagesTotal ?? "?"} pages · {job.questionsFound} questions · {job.questionsFlagged} flagged · {job.duplicatesFound} duplicates
        </span>
      </div>
      <Progress value={job.stage === "DONE" ? 100 : pct} label="Processing progress" />
      {errors.length > 0 && (
        <details>
          <summary className="cursor-pointer text-destructive">{errors.length} extraction error(s)</summary>
          <ul className="mt-2 max-h-40 overflow-y-auto text-xs text-muted-foreground">
            {errors.map((e, i) => (
              <li key={i}>{e.page ? `Page ${e.page}: ` : ""}{e.message}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
