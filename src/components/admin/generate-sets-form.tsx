"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { generateSetsAction } from "@/actions/admin";

export function GenerateSetsForm({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      action={(fd) =>
        start(async () => {
          const r = await generateSetsAction(Number(fd.get("count")), fd.get("publish") === "on");
          setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
          router.refresh();
        })
      }
    >
      <div className="grid gap-2">
        <Label htmlFor="count">Number of sets</Label>
        <Input id="count" name="count" type="number" min={1} max={50} defaultValue={1} className="w-28" />
      </div>
      <label className="flex h-9 items-center gap-2 text-sm"><input type="checkbox" name="publish" defaultChecked /> Publish immediately</label>
      <Button type="submit" disabled={disabled || pending}>{pending && <Loader2 className="animate-spin" />} Generate</Button>
      {msg && <p role="status" className={msg.ok ? "basis-full text-sm text-success" : "basis-full text-sm text-destructive"}>{msg.text}</p>}
    </form>
  );
}
