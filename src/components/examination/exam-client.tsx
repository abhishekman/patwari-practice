"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, CloudOff, Eraser, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";
import type { ExamQuestion } from "@/lib/services/attempts";
import { LangToggle } from "./lang-toggle";
import { pick, useLang } from "./use-lang";

type Key = "A" | "B" | "C" | "D";
type Entry = { option: Key | null; seq: number };
type Answers = Record<string, Entry>;
type SyncState = "saved" | "saving" | "offline" | "error";

const KEYS: Key[] = ["A", "B", "C", "D"];

function storageKeys(attemptId: string) {
  return { pending: `pps:attempt:${attemptId}:pending`, submit: `pps:attempt:${attemptId}:submitKey`, pos: `pps:attempt:${attemptId}:pos` };
}

function loadPending(key: string): Answers {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") as Answers;
  } catch {
    return {};
  }
}

export function ExamClient({
  attemptId,
  title,
  questions,
  initialAnswers,
}: {
  attemptId: string;
  title: string;
  questions: ExamQuestion[];
  initialAnswers: Answers;
}) {
  const router = useRouter();
  const keys = useMemo(() => storageKeys(attemptId), [attemptId]);
  const [lang, setLang] = useLang();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [view, setView] = useState<"exam" | "review">("exam");
  const [sync, setSync] = useState<SyncState>("saved");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const pending = useRef<Answers>({});
  const seqRef = useRef(Math.max(0, ...Object.values(initialAnswers).map((a) => a.seq)));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoff = useRef(0);
  const flushing = useRef(false);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const schedule = useCallback((ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), ms);
  }, []);

  const persistPending = useCallback(() => {
    try {
      localStorage.setItem(keys.pending, JSON.stringify(pending.current));
    } catch {}
  }, [keys.pending]);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    const batch = Object.entries(pending.current).map(([attemptQuestionId, e]) => ({
      attemptQuestionId,
      selectedOption: e.option,
      clientSeq: e.seq,
    }));
    if (!batch.length) {
      setSync("saved");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSync("offline");
      return;
    }
    flushing.current = true;
    setSync("saving");
    try {
      const res = await fetch(`/api/attempts/${attemptId}/answers`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: batch }),
      });
      if (res.status === 409) {
        router.replace(`/results/${attemptId}`); // submitted elsewhere (another tab)
        return;
      }
      if (res.status === 401) {
        router.replace(`/login?next=/examination/${attemptId}`);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      // Drop only what was confirmed; newer changes made meanwhile stay queued.
      for (const b of batch) {
        if (pending.current[b.attemptQuestionId]?.seq === b.clientSeq) delete pending.current[b.attemptQuestionId];
      }
      persistPending();
      backoff.current = 0;
      setSync(Object.keys(pending.current).length ? "saving" : "saved");
      if (Object.keys(pending.current).length) schedule(300);
    } catch {
      backoff.current = Math.min(backoff.current + 1, 5);
      setSync(navigator.onLine ? "error" : "offline");
      schedule(1000 * 2 ** backoff.current);
    } finally {
      flushing.current = false;
    }
  }, [attemptId, persistPending, router, schedule]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  // On load: re-apply answers saved in this browser but not yet confirmed by the server.
  useEffect(() => {
    const local = loadPending(keys.pending);
    const merged: Answers = { ...initialAnswers };
    for (const [id, e] of Object.entries(local)) {
      if (!questions.some((q) => q.id === id)) continue;
      if (!merged[id] || merged[id].seq < e.seq) {
        merged[id] = e;
        pending.current[id] = e;
      }
      seqRef.current = Math.max(seqRef.current, e.seq);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnswers(merged);
    const pos = Number(localStorage.getItem(keys.pos));
    if (pos >= 0 && pos < questions.length) setIndex(pos);
    if (Object.keys(pending.current).length) schedule(0);
    const online = () => schedule(0);
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(keys.pos, String(index));
    } catch {}
  }, [index, keys.pos]);

  // Warn before leaving with unsaved answers.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length) e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  const choose = useCallback(
    (questionId: string, option: Key | null) => {
      // Monotonic across reloads: never lower than the last sequence the server saw.
      seqRef.current = Math.max(seqRef.current + 1, Date.now());
      const entry = { option, seq: seqRef.current };
      setAnswers((prev) => ({ ...prev, [questionId]: entry }));
      pending.current[questionId] = entry;
      persistPending();
      setSync("saving");
      schedule(500);
    },
    [persistPending, schedule],
  );

  const q = questions[index];
  const answeredCount = questions.filter((x) => answers[x.id]?.option).length;
  const go = (i: number) => {
    setIndex(Math.max(0, Math.min(questions.length - 1, i)));
    setView("exam");
  };

  // Keyboard: ←/→ navigate, 1–4 or A–D select.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (view !== "exam" || confirming || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return;
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else {
        const k = e.key.toUpperCase();
        const i = ["1", "2", "3", "4"].indexOf(k) >= 0 ? Number(k) - 1 : KEYS.indexOf(k as Key);
        if (i >= 0 && q.options[i]) choose(q.id, q.options[i].key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    let submissionKey = localStorage.getItem(keys.submit);
    if (!submissionKey) {
      submissionKey = crypto.randomUUID();
      localStorage.setItem(keys.submit, submissionKey); // retries reuse the same key
    }
    const all = Object.entries(answers).map(([attemptQuestionId, e]) => ({
      attemptQuestionId,
      selectedOption: e.option,
      clientSeq: e.seq,
    }));
    try {
      const res = await fetch(`/api/attempts/${attemptId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionKey, answers: all }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Submission failed.");
      }
      pending.current = {};
      for (const k of Object.values(keys)) localStorage.removeItem(k);
      router.replace(`/results/${attemptId}`);
    } catch (e) {
      setSubmitError(
        navigator.onLine ? (e as Error).message : "You're offline. Your answers are safe on this device. Reconnect and try again.",
      );
      setSubmitting(false);
    }
  }

  const sections = useMemo(() => {
    const groups: { name: string; items: ExamQuestion[] }[] = [];
    for (const item of questions) {
      const name = item.position <= 40 ? "English" : item.position <= 80 ? "Mathematics" : "GK · Hindi · Reasoning";
      const g = groups.find((x) => x.name === name);
      if (g) g.items.push(item);
      else groups.push({ name, items: [item] });
    }
    return groups;
  }, [questions]);

  const stem = pick(lang, q.textEn, q.textHi);
  const selected = answers[q.id]?.option ?? null;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{title}</p>
            <div className="mt-1 flex items-center gap-3">
              <Progress value={(answeredCount / questions.length) * 100} className="max-w-xs" label="Answered" />
              <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {answeredCount}/{questions.length} answered
              </span>
            </div>
          </div>
          <SyncBadge state={sync} />
          <LangToggle lang={lang} onChange={setLang} />
          <Button variant="outline" onClick={() => setView(view === "review" ? "exam" : "review")}>
            {view === "review" ? "Back to question" : "Review all"}
          </Button>
          <Button onClick={() => setConfirming(true)}>
            <Send /> Submit
          </Button>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_320px]">
        {view === "exam" ? (
          <section aria-live="polite" className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Question {q.position} of {questions.length}</span>
              <Badge variant="secondary">{lang === "hi" ? q.subject.nameHi : q.subject.nameEn}</Badge>
              {q.topicLabel && <Badge variant="outline">{q.topicLabel}</Badge>}
            </div>
            <div className="rounded-xl border bg-card p-5 md:p-6">
              <p lang={stem.fallback ? (lang === "hi" ? "en" : "hi") : lang} className="text-lg leading-relaxed whitespace-pre-line">
                {stem.text}
              </p>
              {stem.fallback && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {lang === "hi" ? "यह प्रश्न केवल अंग्रेज़ी में उपलब्ध है।" : "This question is available in Hindi only."}
                </p>
              )}
            </div>
            <div role="radiogroup" aria-label="Options" className="grid gap-3">
              {q.options.map((o) => {
                const t = pick(lang, o.textEn, o.textHi);
                const isSel = selected === o.key;
                return (
                  <button
                    key={o.key}
                    type="button"
                    role="radio"
                    aria-checked={isSel}
                    onClick={() => choose(q.id, o.key)}
                    className={cn(
                      "flex items-start gap-3 rounded-lg border bg-card p-4 text-left transition-colors hover:border-primary/60",
                      isSel && "border-primary bg-primary/5 ring-2 ring-primary/30",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full border text-sm font-semibold",
                        isSel && "border-primary bg-primary text-primary-foreground",
                      )}
                    >
                      {o.key}
                    </span>
                    <span lang={t.fallback ? undefined : lang} className="pt-0.5 whitespace-pre-line">{t.text}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="outline" onClick={() => go(index - 1)} disabled={index === 0}>
                <ChevronLeft /> Previous
              </Button>
              <Button variant="ghost" onClick={() => choose(q.id, null)} disabled={!selected}>
                <Eraser /> Clear response
              </Button>
              {index < questions.length - 1 ? (
                <Button onClick={() => go(index + 1)}>
                  Next <ChevronRight />
                </Button>
              ) : (
                <Button onClick={() => setView("review")}>Review before submitting</Button>
              )}
            </div>
          </section>
        ) : (
          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">Review before submission · जमा करने से पहले समीक्षा</h2>
            <p className="text-sm text-muted-foreground">
              {answeredCount} answered, {questions.length - answeredCount} not answered. Click any question to change your answer.
            </p>
            <div className="grid gap-2">
              {questions.map((item, i) => {
                const a = answers[item.id]?.option;
                const t = pick(lang, item.textEn, item.textHi);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(i)}
                    className="flex items-center gap-3 rounded-md border bg-card px-3 py-2 text-left text-sm hover:border-primary/60"
                  >
                    <span className="w-8 shrink-0 font-medium tabular-nums">{item.position}</span>
                    <span className="line-clamp-1 flex-1">{t.text}</span>
                    {a ? <Badge variant="success">{a}</Badge> : <Badge variant="outline">—</Badge>}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Question palette</p>
            <div className="mb-3 flex gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-success" /> Answered</span>
              <span className="flex items-center gap-1"><span className="size-3 rounded-sm border bg-background" /> Not answered</span>
            </div>
            <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
              {sections.map((s) => (
                <div key={s.name}>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">{s.name}</p>
                  <div className="grid grid-cols-8 gap-1.5">
                    {s.items.map((item) => {
                      const i = questions.indexOf(item);
                      const answered = !!answers[item.id]?.option;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => go(i)}
                          aria-label={`Question ${item.position}${answered ? ", answered" : ""}`}
                          aria-current={i === index && view === "exam" ? "true" : undefined}
                          className={cn(
                            "grid h-8 place-items-center rounded-md border text-xs tabular-nums transition-colors",
                            answered ? "border-success bg-success text-white" : "bg-background hover:border-primary",
                            i === index && view === "exam" && "ring-2 ring-primary ring-offset-1",
                          )}
                        >
                          {item.position}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {confirming && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl">
            <h2 id="confirm-title" className="text-lg font-semibold">Submit your test?</h2>
            <p lang="hi" className="text-sm text-muted-foreground">क्या आप परीक्षा जमा करना चाहते हैं?</p>
            <dl className="my-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md bg-success/10 p-3"><dt className="text-muted-foreground">Answered</dt><dd className="text-xl font-semibold tabular-nums">{answeredCount}</dd></div>
              <div className="rounded-md bg-secondary p-3"><dt className="text-muted-foreground">Not answered</dt><dd className="text-xl font-semibold tabular-nums">{questions.length - answeredCount}</dd></div>
            </dl>
            {questions.length - answeredCount > 0 && (
              <p className="mb-3 flex items-start gap-2 text-sm text-accent-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Unanswered questions score 0. You can&apos;t change answers after submitting.
              </p>
            )}
            {submitError && <p role="alert" className="mb-3 rounded-md bg-destructive/10 p-2 text-sm text-destructive">{submitError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirming(false)} disabled={submitting}>Keep working</Button>
              <Button onClick={submit} disabled={submitting}>
                {submitting ? <Loader2 className="animate-spin" /> : <Check />} Yes, submit
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SyncBadge({ state }: { state: SyncState }) {
  const map = {
    saved: { icon: <Check className="size-3.5" />, text: "All answers saved", cls: "text-success" },
    saving: { icon: <Loader2 className="size-3.5 animate-spin" />, text: "Saving…", cls: "text-muted-foreground" },
    offline: { icon: <CloudOff className="size-3.5" />, text: "Offline · saved on this device", cls: "text-accent-foreground" },
    error: { icon: <AlertTriangle className="size-3.5" />, text: "Retrying save…", cls: "text-destructive" },
  }[state];
  return (
    <span role="status" className={cn("flex items-center gap-1.5 text-xs", map.cls)}>
      {map.icon}
      {map.text}
    </span>
  );
}
