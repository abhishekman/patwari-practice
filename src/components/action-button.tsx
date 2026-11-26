"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/utils/http";

/** Runs a Server Action, shows its message, refreshes the page data. */
export function ActionButton({
  action,
  children,
  confirm,
  variant,
  size,
}: {
  action: () => Promise<ActionResult | void>;
  children: React.ReactNode;
  confirm?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => {
            const r = await action();
            if (r) setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
            router.refresh();
          });
        }}
      >
        {pending && <Loader2 className="animate-spin" />}
        {children}
      </Button>
      {msg && (
        <span role="status" className={msg.ok ? "text-xs text-success" : "text-xs text-destructive"}>
          {msg.text}
        </span>
      )}
    </span>
  );
}
