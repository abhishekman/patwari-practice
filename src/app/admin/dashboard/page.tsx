import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { questionStats } from "@/lib/services/questions";
import { availability } from "@/lib/services/practice-sets";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { BUCKET_QUOTA } from "@/config/subjects";

export const metadata: Metadata = { title: "Admin dashboard" };

export default async function AdminDashboard() {
  await requireAdmin();
  const [stats, avail, students, attempts, sets] = await Promise.all([
    questionStats(),
    availability(),
    prisma.user.count({ where: { role: "STUDENT" } }),
    prisma.attempt.count({ where: { status: "SUBMITTED" } }),
    prisma.practiceSet.groupBy({ by: ["status"], _count: true }),
  ]);
  const published = sets.find((s) => s.status === "PUBLISHED")?._count ?? 0;

  return (
    <>
      <PageHeader title="Admin dashboard" actions={<Button asChild><Link href="/admin/question-bank?status=PENDING_REVIEW">Review questions</Link></Button>} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Approved questions" value={stats.status.APPROVED ?? 0} hint={`${stats.total} in total`} />
        <StatCard label="Awaiting review" value={stats.status.PENDING_REVIEW ?? 0} hint={`${stats.status.NEEDS_CORRECTION ?? 0} need correction`} />
        <StatCard label="Published sets" value={published} hint={`${avail.freshSets} more without overlap`} />
        <StatCard label="Students" value={students} hint={`${attempts} tests submitted`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Approved questions by subject</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <THead><TR><TH>Subject</TH><TH>Set group</TH><TH className="text-right">Approved</TH></TR></THead>
              <TBody>
                {stats.perSubject.map((s) => (
                  <TR key={s.id}><TD>{s.nameEn}</TD><TD className="text-muted-foreground">{s.setBucket}</TD><TD className="text-right tabular-nums">{s.approved}</TD></TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Practice set capacity</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {(Object.keys(BUCKET_QUOTA) as (keyof typeof BUCKET_QUOTA)[]).map((b) => (
              <div key={b} className="flex justify-between">
                <span>{b === "OTHER" ? "GK · Hindi · Reasoning" : b[0] + b.slice(1).toLowerCase()} <span className="text-muted-foreground">({BUCKET_QUOTA[b]} per set)</span></span>
                <span className="tabular-nums">{avail.buckets[b].approved} approved · {avail.buckets[b].unused} unused</span>
              </div>
            ))}
            <p className="mt-2 text-muted-foreground">
              {avail.canGenerate
                ? `Enough approved questions for ${avail.freshSets} more set(s) with no repeated questions.`
                : "Not enough approved questions to build a set yet. Each group needs at least 40."}
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
