"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { saveSubjectMapAction } from "@/actions/admin";

export function SubjectMapEditor({ documentId, initial, subjects }: { documentId: string; initial: string; subjects: { slug: string; nameEn: string }[] }) {
  const [value, setValue] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const save = (reparse: boolean) =>
    start(async () => {
      const r = await saveSubjectMapAction(documentId, value, reparse);
      setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
      router.refresh();
    });

  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium">Subject page ranges</summary>
      <p className="my-2 text-muted-foreground">
        Tell the importer which pages belong to which subject. Questions on pages not listed get a suggested subject you can change during review.
        Subjects: {subjects.map((s) => <code key={s.slug} className="mr-1 rounded bg-secondary px-1">{s.slug}</code>)}
      </p>
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={6}
        className="font-mono text-xs"
        placeholder='[{ "from": 2, "to": 880, "subject": "general-knowledge" }, { "from": 881, "to": 1150, "subject": "english" }]'
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={pending} onClick={() => save(false)}>{pending && <Loader2 className="animate-spin" />} Save</Button>
        <Button size="sm" disabled={pending} onClick={() => save(true)}>Save and re-classify unreviewed questions</Button>
        {msg && <span className={msg.ok ? "text-success" : "text-destructive"}>{msg.text}</span>}
      </div>
    </details>
  );
}
