"use client";

import { cn } from "@/lib/utils/cn";
import type { Lang } from "./use-lang";

export function LangToggle({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div role="radiogroup" aria-label="Question language" className="inline-flex rounded-md border bg-background p-0.5">
      {(
        [
          ["en", "English"],
          ["hi", "हिन्दी"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={lang === value}
          onClick={() => onChange(value)}
          className={cn(
            "rounded px-3 py-1 text-sm transition-colors",
            lang === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
