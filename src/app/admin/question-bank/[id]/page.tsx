import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getQuestion } from "@/lib/services/questions";
import { approvalProblems } from "@/lib/validations/question";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { QuestionEditor } from "@/components/admin/question-editor";
import { ActionButton } from "@/components/action-button";
import { bulkStatusAction } from "@/actions/admin";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Edit question" };

export default async function QuestionPage({ params }: PageProps<"/admin/question-bank/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const [q, subjects] = await Promise.all([getQuestion(id), prisma.subject.findMany({ orderBy: { sortOrder: "asc" } })]);
  if (!q) notFound();
  const problems = approvalProblems(q);
  const opts = ["A", "B", "C", "D"].map((key) => {
    const o = q.options.find((x) => x.key === key);
    return { key: key as "A" | "B" | "C" | "D", textEn: o?.textEn ?? "", textHi: o?.textHi ?? "" };
  });

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2"><Link href="/admin/question-bank"><ChevronLeft /> Question bank</Link></Button>
      <PageHeader
        title={`Question ${q.sourceQuestionNumber ? "#" + q.sourceQuestionNumber : ""}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge>{q.status.replace("_", " ").toLowerCase()}</Badge>
            <span>Version {q.version}</span>
            {q.pdfDocument && <span>· {q.pdfDocument.originalName}, page {q.pdfPage}</span>}
            {q.extractionConfidence != null && <span>· extraction confidence {Math.round(q.extractionConfidence * 100)}%</span>}
          </span>
        }
        actions={
          q.status !== "REJECTED" ? (
            <ActionButton variant="outline" action={bulkStatusAction.bind(null, [q.id], "REJECTED")} confirm="Reject this question?">Reject</ActionButton>
          ) : null
        }
      />
      {(q.flags.length > 0 || q.extractionNotes || q.duplicateOf) && (
        <Card className="mb-6 border-accent bg-accent/30">
          <CardContent className="grid gap-2 text-sm">
            {q.flags.length > 0 && <p><span className="font-medium">Extraction flags:</span> {q.flags.map((f) => f.replaceAll("_", " ")).join(", ")}</p>}
            {q.extractionNotes && <p className="whitespace-pre-line"><span className="font-medium">Notes from source:</span> {q.extractionNotes}</p>}
            {q.duplicateOf && (
              <p><span className="font-medium">Possible duplicate of </span><Link className="text-primary underline" href={`/admin/question-bank/${q.duplicateOf.id}`}>{(q.duplicateOf.textEn ?? q.duplicateOf.textHi ?? "").slice(0, 90)}</Link></p>
            )}
            <p className="text-muted-foreground">Check against the original PDF page before approving. Never fill in an answer that isn&apos;t in the source.</p>
          </CardContent>
        </Card>
      )}
      <QuestionEditor
        id={q.id}
        problems={problems}
        subjects={subjects.map((s) => ({ id: s.id, name: s.nameEn }))}
        initial={{
          subjectId: q.subjectId ?? "",
          topicLabel: q.topicLabel ?? "",
          difficulty: q.difficulty,
          textEn: q.textEn ?? "",
          textHi: q.textHi ?? "",
          options: opts,
          correctOption: q.correctOption,
          explanationEn: q.explanationEn ?? "",
          explanationHi: q.explanationHi ?? "",
        }}
      />
      {q.revisions.length > 0 && (
        <Card className="mt-6">
          <CardHeader><CardTitle>Revision history</CardTitle></CardHeader>
          <CardContent>
            <ul className="text-sm">
              {q.revisions.map((r) => (
                <li key={r.id} className="border-b py-2 last:border-0">
                  Version {r.version} replaced {formatDateTime(r.createdAt)}{r.editedBy && ` by ${r.editedBy.name}`}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Past test attempts keep the exact version the student saw.</p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
