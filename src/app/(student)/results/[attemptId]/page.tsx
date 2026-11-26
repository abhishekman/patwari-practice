import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, CircleSlash, XCircle } from "lucide-react";
import { requireUser } from "@/lib/session";
import { getResult } from "@/lib/services/attempts";
import { HttpError } from "@/lib/utils/http";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDateTime, pct } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Result" };

async function load(attemptId: string, userId: string) {
  try {
    return await getResult(attemptId, userId);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
}

export default async function ResultPage({ params }: PageProps<"/results/[attemptId]">) {
  const user = await requireUser();
  const { attemptId } = await params;
  const r = await load(attemptId, user.id);
  if (!r.submitted) redirect(`/examination/${attemptId}`);
  const a = r.attempt;

  return (
    <>
      <PageHeader
        title={`Result · ${a.practiceSet.titleEn}`}
        titleHi="परिणाम"
        description={`Attempt #${a.attemptNumber} · submitted ${formatDateTime(a.submittedAt)}`}
        actions={
          <>
            <Button asChild variant="outline"><Link href="/practice-sets">Practice sets</Link></Button>
            <Button asChild><Link href={`/review/${a.id}`}>Review answers</Link></Button>
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Score" value={`${a.score}/${r.total}`} hint={`${r.percentage}%`} />
        <StatCard label="Correct" value={<span className="flex items-center gap-2 text-success"><CheckCircle2 className="size-6" />{a.correctCount}</span>} />
        <StatCard label="Incorrect" value={<span className="flex items-center gap-2 text-destructive"><XCircle className="size-6" />{a.incorrectCount}</span>} />
        <StatCard label="Not attempted" value={<span className="flex items-center gap-2 text-muted-foreground"><CircleSlash className="size-6" />{a.unattemptedCount}</span>} />
      </div>
      <Card className="mt-6">
        <CardHeader><CardTitle>Subject-wise performance · विषयवार प्रदर्शन</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <THead>
              <TR><TH>Subject</TH><TH className="text-right">Questions</TH><TH className="text-right">Correct</TH><TH className="text-right">Incorrect</TH><TH className="text-right">Not attempted</TH><TH className="w-1/4">Accuracy</TH></TR>
            </THead>
            <TBody>
              {r.subjects.map((s) => (
                <TR key={s.subject}>
                  <TD className="font-medium">{s.name}</TD>
                  <TD className="text-right tabular-nums">{s.total}</TD>
                  <TD className="text-right tabular-nums text-success">{s.correct}</TD>
                  <TD className="text-right tabular-nums text-destructive">{s.incorrect}</TD>
                  <TD className="text-right tabular-nums">{s.unattempted}</TD>
                  <TD><div className="flex items-center gap-2"><Progress value={pct(s.correct, s.total)} /><span className="w-10 text-right text-xs tabular-nums">{pct(s.correct, s.total)}%</span></div></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
