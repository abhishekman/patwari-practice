"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, CircleSlash, XCircle } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LangToggle } from "./lang-toggle";
import { pick, useLang } from "./use-lang";

type Item = {
  id: string;
  position: number;
  subject: { nameEn: string; nameHi: string };
  topicLabel: string | null;
  textEn: string | null;
  textHi: string | null;
  options: { key: string; textEn: string | null; textHi: string | null }[];
  explanationEn: string | null;
  explanationHi: string | null;
  correctOption: string;
  selectedOption: string | null;
  isCorrect: boolean | null;
};

const FILTERS = [
  ["all", "All"],
  ["incorrect", "Incorrect"],
  ["unattempted", "Not attempted"],
  ["correct", "Correct"],
] as const;

export function ReviewList({ items }: { items: Item[]; attemptId: string }) {
  const [lang, setLang] = useLang();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const shown = useMemo(
    () =>
      items.filter((i) =>
        filter === "all" ? true : filter === "correct" ? i.isCorrect === true : filter === "incorrect" ? i.selectedOption && !i.isCorrect : !i.selectedOption,
      ),
    [items, filter],
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(([value, label]) => (
            <Button key={value} size="sm" variant={filter === value ? "default" : "outline"} onClick={() => setFilter(value)}>
              {label}
            </Button>
          ))}
        </div>
        <LangToggle lang={lang} onChange={setLang} />
      </div>
      {shown.length === 0 && <p className="text-muted-foreground">No questions in this view.</p>}
      {shown.map((q) => {
        const stem = pick(lang, q.textEn, q.textHi);
        const expl = pick(lang, q.explanationEn, q.explanationHi);
        const status = q.isCorrect ? "correct" : q.selectedOption ? "incorrect" : "unattempted";
        return (
          <article key={q.id} className="rounded-xl border bg-card p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">Q{q.position}</span>
              <Badge variant="secondary">{lang === "hi" ? q.subject.nameHi : q.subject.nameEn}</Badge>
              {status === "correct" && <Badge variant="success"><CheckCircle2 /> Correct</Badge>}
              {status === "incorrect" && <Badge variant="destructive"><XCircle /> Incorrect</Badge>}
              {status === "unattempted" && <Badge variant="outline"><CircleSlash /> Not attempted</Badge>}
            </div>
            <p className="mb-4 whitespace-pre-line">{stem.text}</p>
            <ul className="grid gap-2">
              {q.options.map((o) => {
                const t = pick(lang, o.textEn, o.textHi);
                const isCorrect = o.key === q.correctOption;
                const isChosen = o.key === q.selectedOption;
                return (
                  <li
                    key={o.key}
                    className={cn(
                      "flex items-start gap-3 rounded-md border px-3 py-2 text-sm",
                      isCorrect && "border-success bg-success/10",
                      isChosen && !isCorrect && "border-destructive bg-destructive/10",
                    )}
                  >
                    <span className="font-semibold">{o.key}</span>
                    <span className="flex-1 whitespace-pre-line">{t.text}</span>
                    {isCorrect && <span className="text-xs font-medium text-success">Correct answer</span>}
                    {isChosen && !isCorrect && <span className="text-xs font-medium text-destructive">Your answer</span>}
                  </li>
                );
              })}
            </ul>
            {expl.text && (
              <div className="mt-4 rounded-md bg-secondary/60 p-3 text-sm">
                <p className="mb-1 font-medium">{lang === "hi" ? "व्याख्या" : "Explanation"}</p>
                <p className="whitespace-pre-line text-muted-foreground">{expl.text}</p>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
