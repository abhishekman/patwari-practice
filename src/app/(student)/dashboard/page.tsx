import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/session";
import { studentStats } from "@/lib/services/attempts";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const [stats, open, setCount] = await Promise.all([
    studentStats(user.id),
    prisma.attempt.findFirst({
      where: { userId: user.id, status: "IN_PROGRESS" },
      orderBy: { lastActiveAt: "desc" },
      include: { practiceSet: { select: { code: true, titleEn: true } }, _count: { select: { answers: true } } },
    }),
    prisma.practiceSet.count({ where: { status: "PUBLISHED" } }),
  ]);

  return (
    <>
      <PageHeader title={`Namaste, ${user.name.split(" ")[0]}`} titleHi="आपकी तैयारी का सारांश" />

      {open && (
        <Card className="mb-6 border-primary/40 bg-primary/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-medium">Test in progress: {open.practiceSet.titleEn}</p>
              <p className="text-sm text-muted-foreground">
                {open._count.answers} of 120 answered · last active {formatDateTime(open.lastActiveAt)}
              </p>
            </div>
            <Button asChild>
              <Link href={`/examination/${open.id}`}>
                Resume test <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Tests completed" value={stats.attempts} />
        <StatCard label="Best score" value={stats.best != null ? `${stats.best}/120` : "—"} />
        <StatCard label="Average score" value={stats.average != null ? `${stats.average}/120` : "—"} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Subject accuracy</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            {stats.subjects.length === 0 && (
              <p className="text-sm text-muted-foreground">Complete a test to see how you do in each subject.</p>
            )}
            {stats.subjects.map((s) => (
              <div key={s.slug}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{s.name}</span>
                  <span className="tabular-nums text-muted-foreground">{s.accuracy}% of {s.total}</span>
                </div>
                <Progress value={s.accuracy} label={`${s.name} accuracy`} />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent scores</CardTitle>
          </CardHeader>
          <CardContent>
            {stats.recent.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted-foreground">
                  {setCount ? `${setCount} practice set(s) are ready for you.` : "Practice sets will appear here once published."}
                </p>
                {setCount > 0 && (
                  <Button asChild>
                    <Link href="/practice-sets">Choose a practice set</Link>
                  </Button>
                )}
              </div>
            ) : (
              <ul className="divide-y text-sm">
                {[...stats.recent].reverse().map((r, i) => (
                  <li key={i} className="flex items-center justify-between py-2">
                    <span>
                      {r.code} <span className="text-muted-foreground">· {formatDateTime(r.at)}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{r.score}/120</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
