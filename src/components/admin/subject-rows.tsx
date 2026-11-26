"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { saveSubjectAction } from "@/actions/admin";

type S = { id: string; slug: string; nameEn: string; nameHi: string; setBucket: "ENGLISH" | "MATHEMATICS" | "OTHER"; approved: number; total: number };

function Row({ s }: { s?: S }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  return (
    <form
      className="grid items-center gap-2 border-b py-3 last:border-0 md:grid-cols-[1fr_1.2fr_1.2fr_1fr_auto_auto]"
      action={(fd) =>
        start(async () => {
          const r = await saveSubjectAction(s?.id ?? null, {
            slug: String(fd.get("slug")),
            nameEn: String(fd.get("nameEn")),
            nameHi: String(fd.get("nameHi")),
            setBucket: String(fd.get("setBucket")) as S["setBucket"],
          });
          setMsg(r.ok ? { ok: true, text: "Saved" } : { ok: false, text: r.error });
          router.refresh();
        })
      }
    >
      <Input name="slug" defaultValue={s?.slug} placeholder="slug" aria-label="Slug" required />
      <Input name="nameEn" defaultValue={s?.nameEn} placeholder="English name" aria-label="English name" required />
      <Input name="nameHi" defaultValue={s?.nameHi} placeholder="हिन्दी नाम" aria-label="Hindi name" lang="hi" required />
      <NativeSelect name="setBucket" defaultValue={s?.setBucket ?? "OTHER"} aria-label="Set group">
        <option value="ENGLISH">English group</option>
        <option value="MATHEMATICS">Mathematics group</option>
        <option value="OTHER">Other group</option>
      </NativeSelect>
      <span className="text-xs whitespace-nowrap text-muted-foreground">{s ? `${s.approved} approved / ${s.total}` : "New subject"}</span>
      <span className="flex items-center gap-2">
        <Button size="sm" type="submit" variant={s ? "outline" : "default"} disabled={pending}>{s ? "Save" : "Add"}</Button>
        {msg && <span className={msg.ok ? "text-xs text-success" : "text-xs text-destructive"}>{msg.text}</span>}
      </span>
    </form>
  );
}

export function SubjectRows({ subjects }: { subjects: S[] }) {
  return (
    <Card>
      <CardContent>
        {subjects.map((s) => <Row key={s.id} s={s} />)}
        <Row />
      </CardContent>
    </Card>
  );
}
