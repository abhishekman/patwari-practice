"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Lang = "en" | "hi";
const KEY = "pps:lang";
const listeners = new Set<() => void>();

function read(): Lang {
  try {
    return localStorage.getItem(KEY) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}

/** Display language, remembered per browser. Changing it never touches answers. */
export function useLang(): [Lang, (l: Lang) => void] {
  const lang = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "en" as Lang,
  );
  const set = useCallback((l: Lang) => {
    try {
      localStorage.setItem(KEY, l);
    } catch {}
    listeners.forEach((cb) => cb());
  }, []);
  return [lang, set];
}

/** Picks the requested language, falling back to the other one if it's missing. */
export function pick(lang: Lang, en: string | null, hi: string | null): { text: string; fallback: boolean } {
  const want = lang === "hi" ? hi : en;
  if (want) return { text: want, fallback: false };
  return { text: (lang === "hi" ? en : hi) ?? "", fallback: true };
}
