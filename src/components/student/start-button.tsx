"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startAttemptAction } from "@/actions/student";

export function StartButton({ setId, label }: { setId: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex w-full flex-col gap-1">
      <Button
        className="w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await startAttemptAction(setId); // redirects on success
            if (r && !r.ok) setError(r.error);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" />} {label}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
