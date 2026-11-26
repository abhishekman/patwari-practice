import type { Metadata } from "next";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { availability } from "@/lib/services/practice-sets";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/action-button";
import { GenerateSetsForm } from "@/components/admin/generate-sets-form";
import { setStatusAction } from "@/actions/admin";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Practice sets" };

export default async function AdminSetsPage() {
  await requireAdmin();
  const [sets, avail] = await Promise.all([
    prisma.practiceSet.findMany({
      orderBy: { code: "asc" },
      include: { _count: { select: { questions: true, attempts: true } } },
    }),
    availability(),
  ]);
  return (
    <>
      <PageHeader title="Practice sets" description="Every set has exactly 120 approved questions: 40 English, 40 Mathematics, 40 from the other subjects." />
      <Card className="mb-6">
        <CardHeader><CardTitle>Generate sets</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            Approved: English {avail.buckets.ENGLISH.approved}, Mathematics {avail.buckets.MATHEMATICS.approved}, Other {avail.buckets.OTHER.approved}.{" "}
            {avail.canGenerate
              ? `${avail.freshSets} more set(s) possible without repeating a question across sets; after that, the least-used questions are reused.`
              : "Each group needs at least 40 approved questions before a set can be built."}
          </p>
          <GenerateSetsForm disabled={!avail.canGenerate} />
        </CardContent>
      </Card>
      <Table>
        <THead><TR><TH>Code</TH><TH>Title</TH><TH>Questions</TH><TH>Attempts</TH><TH>Created</TH><TH>Status</TH><TH /></TR></THead>
        <TBody>
          {sets.length === 0 && <TR><TD colSpan={7} className="py-8 text-center text-muted-foreground">No practice sets yet.</TD></TR>}
          {sets.map((s) => (
            <TR key={s.id}>
              <TD className="font-medium">{s.code}</TD>
              <TD>{s.titleEn}</TD>
              <TD className="tabular-nums">{s._count.questions}</TD>
              <TD className="tabular-nums">{s._count.attempts}</TD>
              <TD>{formatDateTime(s.createdAt)}</TD>
              <TD><Badge variant={s.status === "PUBLISHED" ? "success" : s.status === "ARCHIVED" ? "outline" : "secondary"}>{s.status.toLowerCase()}</Badge></TD>
              <TD className="text-right">
                {s.status !== "PUBLISHED" ? (
                  <ActionButton size="sm" action={setStatusAction.bind(null, s.id, "PUBLISHED")}>Publish</ActionButton>
                ) : (
                  <ActionButton size="sm" variant="outline" action={setStatusAction.bind(null, s.id, "ARCHIVED")} confirm="Hide this set from students? Past attempts are kept.">Archive</ActionButton>
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </>
  );
}
