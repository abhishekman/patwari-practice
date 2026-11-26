"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import { questionEditSchema, type QuestionEditInput } from "@/lib/validations/question";
import { saveQuestionAction } from "@/actions/admin";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

type Form = QuestionEditInput & { options: { key: "A" | "B" | "C" | "D"; textEn: string; textHi: string }[] };

export function QuestionEditor({
  id,
  initial,
  subjects,
  problems,
}: {
  id: string;
  initial: Form;
  subjects: { id: string; name: string }[];
  problems: string[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const form = useForm<Form>({ resolver: zodResolver(questionEditSchema) as never, defaultValues: initial });
  const { register, handleSubmit, formState } = form;

  const submit = (approve: boolean) =>
    handleSubmit((values) =>
      start(async () => {
        const r = await saveQuestionAction(id, values, approve);
        setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
        if (r.ok) router.refresh();
      }),
    );

  return (
    <form className="grid gap-6" onSubmit={(e) => e.preventDefault()}>
      <Card>
        <CardHeader><CardTitle>Classification</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="subjectId">Subject</Label>
            <NativeSelect id="subjectId" {...register("subjectId")}>
              <option value="">Choose…</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </NativeSelect>
            {formState.errors.subjectId && <p className="text-sm text-destructive">{formState.errors.subjectId.message}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="topicLabel">Topic</Label>
            <Input id="topicLabel" {...register("topicLabel")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="difficulty">Difficulty</Label>
            <NativeSelect id="difficulty" {...register("difficulty", { setValueAs: (v) => (v === "" ? null : v) })}>
              <option value="">Not set</option>
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
            </NativeSelect>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Question</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="textEn">English</Label>
            <Textarea id="textEn" rows={4} {...register("textEn")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="textHi">हिन्दी</Label>
            <Textarea id="textHi" lang="hi" rows={4} {...register("textHi")} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Options and correct answer</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          {initial.options.map((o, i) => (
            <div key={o.key} className="grid items-start gap-2 md:grid-cols-[auto_1fr_1fr]">
              <label className="flex items-center gap-2 pt-2 text-sm font-semibold">
                <input type="radio" value={o.key} {...register("correctOption")} aria-label={`Option ${o.key} is correct`} />
                {o.key}
              </label>
              <Input aria-label={`Option ${o.key} English`} placeholder="English" {...register(`options.${i}.textEn`)} />
              <Input aria-label={`Option ${o.key} Hindi`} lang="hi" placeholder="हिन्दी" {...register(`options.${i}.textHi`)} />
              <input type="hidden" {...register(`options.${i}.key`)} />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Select the radio button next to the correct option. Leave it empty if the source doesn&apos;t give an answer.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Explanation</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="explanationEn">English</Label>
            <Textarea id="explanationEn" rows={6} {...register("explanationEn")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="explanationHi">हिन्दी</Label>
            <Textarea id="explanationHi" lang="hi" rows={6} {...register("explanationHi")} />
          </div>
        </CardContent>
      </Card>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t bg-background/95 py-3 backdrop-blur">
        <Button type="button" variant="outline" disabled={pending} onClick={submit(false)}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Save
        </Button>
        <Button type="button" disabled={pending} onClick={submit(true)}>
          <CheckCircle2 /> Save and approve
        </Button>
        {msg ? (
          <span role="status" className={msg.ok ? "text-sm text-success" : "text-sm text-destructive"}>{msg.text}</span>
        ) : (
          problems.length > 0 && <span className="text-sm text-muted-foreground">Before approval: {problems.join(" ")}</span>
        )}
      </div>
    </form>
  );
}
