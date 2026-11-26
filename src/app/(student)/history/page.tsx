import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { listAttempts } from "@/lib/services/attempts";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "History" };

export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const { items, pages } = await listAttempts(user.id, page);
  return (
    <>
      <PageHeader title="Attempt history" titleHi="पिछले प्रयास" />
      {items.length === 0 ? (
        <p className="text-muted-foreground">You haven&apos;t taken any tests yet.</p>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Practice set</TH>
              <TH>Attempt</TH>
              <TH>Started</TH>
              <TH>Status</TH>
              <TH className="text-right">Score</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {items.map((a) => (
              <TR key={a.id}>
                <TD className="font-medium">{a.practiceSet.code}</TD>
                <TD>#{a.attemptNumber}</TD>
                <TD>{formatDateTime(a.startedAt)}</TD>
                <TD>
                  {a.status === "SUBMITTED" ? <Badge variant="success">Submitted</Badge> : <Badge variant="accent">In progress</Badge>}
                </TD>
                <TD className="text-right font-semibold tabular-nums">{a.score != null ? `${a.score}/120` : "—"}</TD>
                <TD className="text-right">
                  <Button asChild size="sm" variant="outline">
                    <Link href={a.status === "SUBMITTED" ? `/results/${a.id}` : `/examination/${a.id}`}>
                      {a.status === "SUBMITTED" ? "View result" : "Resume"}
                    </Link>
                  </Button>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pagination page={page} pages={pages} href={(p) => `/history?page=${p}`} />
    </>
  );
}
