import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { listQuestions } from "@/lib/services/questions";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import { NativeSelect } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/action-button";
import { QuestionTable } from "@/components/admin/question-table";
import { approveCleanAction, rejectDuplicatesAction } from "@/actions/admin";
import type { QuestionStatus } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Question bank" };

const STATUSES: QuestionStatus[] = ["PENDING_REVIEW", "NEEDS_CORRECTION", "APPROVED", "REJECTED", "ARCHIVED"];
const FLAGS = ["missing_answer", "source_answer_disputed", "option_count", "missing_text", "ocr_uncertain", "diagram", "duplicate", "accuracy_note", "missing_explanation", "single_language", "merged_text"];

export default async function QuestionBankPage({ searchParams }: PageProps<"/admin/question-bank">) {
  await requireAdmin();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const status = STATUSES.includes(str("status") as QuestionStatus) ? (str("status") as QuestionStatus) : undefined;
  const filters = { status, subjectId: str("subject"), flag: str("flag"), q: str("q"), page: Number(str("page")) || 1 };
  const [data, subjects] = await Promise.all([listQuestions(filters), prisma.subject.findMany({ orderBy: { sortOrder: "asc" } })]);

  const qs = (page: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ status: filters.status, subject: filters.subjectId, flag: filters.flag, q: filters.q })) if (v) p.set(k, v);
    p.set("page", String(page));
    return `/admin/question-bank?${p}`;
  };

  return (
    <>
      <PageHeader
        title="Question bank"
        description={`${data.total.toLocaleString("en-IN")} question(s) match.`}
        actions={
          <>
            <ActionButton variant="outline" action={rejectDuplicatesAction} confirm="Reject every unreviewed question that duplicates another one?">
              Reject duplicates
            </ActionButton>
            <ActionButton action={approveCleanAction} confirm="Approve all pending questions that have no extraction issues (confidence ≥ 0.9, not duplicates)? Each still passes the approval rules.">
              Approve all clean
            </ActionButton>
          </>
        }
      />
      <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_2fr_auto]" action="/admin/question-bank">
        <NativeSelect name="status" defaultValue={filters.status ?? ""} aria-label="Status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ").toLowerCase()}</option>)}
        </NativeSelect>
        <NativeSelect name="subject" defaultValue={filters.subjectId ?? ""} aria-label="Subject">
          <option value="">All subjects</option>
          <option value="none">No subject</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.nameEn}</option>)}
        </NativeSelect>
        <NativeSelect name="flag" defaultValue={filters.flag ?? ""} aria-label="Flag">
          <option value="">Any flag</option>
          {FLAGS.map((f) => <option key={f} value={f}>{f.replaceAll("_", " ")}</option>)}
        </NativeSelect>
        <Input name="q" defaultValue={filters.q ?? ""} placeholder="Search text or question number" />
        <div className="flex gap-2">
          <Button type="submit">Filter</Button>
          <Button asChild variant="ghost"><Link href="/admin/question-bank">Reset</Link></Button>
        </div>
      </form>
      <QuestionTable
        items={data.items.map((q) => ({
          id: q.id,
          number: q.sourceQuestionNumber,
          page: q.pdfPage,
          text: q.textEn ?? q.textHi ?? "(no text)",
          subject: q.subject?.nameEn ?? null,
          status: q.status,
          flags: q.flags,
          confidence: q.extractionConfidence,
          answer: q.correctOption,
        }))}
      />
      <Pagination page={data.page} pages={data.pages} href={qs} />
    </>
  );
}
