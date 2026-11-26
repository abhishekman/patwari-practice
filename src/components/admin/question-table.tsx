"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { bulkStatusAction } from "@/actions/admin";

type Row = {
  id: string;
  number: string | null;
  page: number | null;
  text: string;
  subject: string | null;
  status: string;
  flags: string[];
  confidence: number | null;
  answer: string | null;
};

const statusVariant = (s: string) =>
  s === "APPROVED" ? "success" : s === "REJECTED" ? "destructive" : s === "NEEDS_CORRECTION" ? "accent" : "secondary";

export function QuestionTable({ items }: { items: Row[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const all = items.length > 0 && items.every((i) => selected.has(i.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = (status: "APPROVED" | "REJECTED") =>
    start(async () => {
      const r = await bulkStatusAction([...selected], status);
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      setSelected(new Set());
      router.refresh();
    });

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{selected.size} selected</span>
        <Button size="sm" disabled={!selected.size || pending} onClick={() => bulk("APPROVED")}>{pending && <Loader2 className="animate-spin" />} Approve selected</Button>
        <Button size="sm" variant="outline" disabled={!selected.size || pending} onClick={() => bulk("REJECTED")}>Reject selected</Button>
        {msg && <span className={msg.ok ? "text-success" : "text-destructive"}>{msg.text}</span>}
      </div>
      <Table>
        <THead>
          <TR>
            <TH className="w-8"><input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSelected(all ? new Set() : new Set(items.map((i) => i.id)))} /></TH>
            <TH>Source</TH>
            <TH>Question</TH>
            <TH>Subject</TH>
            <TH>Answer</TH>
            <TH>Status</TH>
            <TH>Issues</TH>
          </TR>
        </THead>
        <TBody>
          {items.length === 0 && <TR><TD colSpan={7} className="py-8 text-center text-muted-foreground">No questions match these filters.</TD></TR>}
          {items.map((q) => (
            <TR key={q.id}>
              <TD><input type="checkbox" aria-label="Select question" checked={selected.has(q.id)} onChange={() => toggle(q.id)} /></TD>
              <TD className="whitespace-nowrap text-xs text-muted-foreground">#{q.number ?? "?"}<br />p.{q.page ?? "?"}</TD>
              <TD className="max-w-md">
                <Link href={`/admin/question-bank/${q.id}`} className="line-clamp-2 hover:text-primary hover:underline">{q.text}</Link>
              </TD>
              <TD className="whitespace-nowrap">{q.subject ?? <span className="text-destructive">—</span>}</TD>
              <TD>{q.answer ?? <span className="text-destructive">—</span>}</TD>
              <TD><Badge variant={statusVariant(q.status)}>{q.status.replace("_", " ").toLowerCase()}</Badge></TD>
              <TD className="max-w-48">
                <div className="flex flex-wrap gap-1">
                  {q.flags.filter((f) => f !== "single_language").map((f) => <Badge key={f} variant="outline" className="text-[10px]">{f.replaceAll("_", " ")}</Badge>)}
                  {q.confidence != null && q.confidence < 1 && <span className="text-[10px] text-muted-foreground">{Math.round(q.confidence * 100)}%</span>}
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
