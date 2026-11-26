/**
 * Suggests the PDF's subject page ranges for PDFDocument.subjectMap by sampling the
 * extracted pages: each page gets the majority subject of its questions (keyword
 * heuristic + script), short islands are smoothed out, and section headings found in
 * the text are listed so an admin can confirm the boundaries.
 *
 *   npm run pdf:subjects -- <extractDir> [--out subject-map.json] [--min-run 6]
 *
 * The output is a suggestion only. Check it, then apply it with
 * `npm run import:pdf -- … --subject-map subject-map.json` or paste it into
 * Admin → PDF management → Subject page ranges and click "Save & re-classify".
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ExtractedPage } from "../src/lib/pdf/extract";
import { flattenPages, parseQuestions } from "../src/lib/pdf/parse";
import { suggestSubject, type SubjectRange } from "../src/lib/services/subject-classifier";

function option(name: string, fallback?: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
}

/** Collapses per-page labels into ranges, absorbing runs shorter than minRun into neighbours. */
export function toRanges(labels: { page: number; subject: string }[], minRun: number): SubjectRange[] {
  let ranges: SubjectRange[] = [];
  for (const { page, subject } of labels) {
    const last = ranges[ranges.length - 1];
    if (last && last.subject === subject && page <= last.to + 2) last.to = page;
    else ranges.push({ from: page, to: page, subject });
  }
  for (let changed = true; changed; ) {
    changed = false;
    const shortest = ranges
      .map((r, i) => ({ i, len: r.to - r.from + 1 }))
      .filter((r) => r.len < minRun && ranges.length > 1)
      .sort((a, b) => a.len - b.len)[0];
    if (!shortest) break;
    const { i } = shortest;
    const prev = ranges[i - 1];
    const next = ranges[i + 1];
    const target = !prev ? next : !next ? prev : prev.to - prev.from >= next.to - next.from ? prev : next;
    target.from = Math.min(target.from, ranges[i].from);
    target.to = Math.max(target.to, ranges[i].to);
    ranges.splice(i, 1);
    // merge equal neighbours
    ranges = ranges.reduce<SubjectRange[]>((acc, r) => {
      const l = acc[acc.length - 1];
      if (l && l.subject === r.subject) l.to = r.to;
      else acc.push({ ...r });
      return acc;
    }, []);
    changed = true;
  }
  // close gaps so every page between the first and last is covered
  for (let i = 1; i < ranges.length; i++) ranges[i - 1].to = ranges[i].from - 1;
  return ranges;
}

async function main() {
  const dir = process.argv[2];
  if (!dir) throw new Error("usage: npm run pdf:subjects -- <extractDir> [--out file.json] [--min-run 6]");
  const minRun = Number(option("min-run", "6"));
  const files = (await readdir(dir)).filter((f) => /^\d+\.json$/.test(f)).sort();
  const pages: ExtractedPage[] = [];
  for (const f of files) pages.push(JSON.parse(await readFile(path.join(dir, f), "utf8")));

  const votes = new Map<number, Map<string, number>>();
  for (const q of parseQuestions(pages)) {
    const s = suggestSubject(q);
    const m = votes.get(q.page) ?? new Map<string, number>();
    m.set(s, (m.get(s) ?? 0) + 1);
    votes.set(q.page, m);
  }
  const labels = [...votes.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([page, m]) => ({ page, subject: [...m.entries()].sort((a, b) => b[1] - a[1])[0][0] }));

  // Section starts: numbering restarts at 1 ("1." / "Q1." / "प्रश्न 1"); the short lines just
  // before it are usually the section title, e.g. "Indian and world geography".
  const headings: string[] = [];
  const lines = flattenPages(pages);
  for (let i = 0; i < lines.length; i++) {
    if (!/^(?:Q\s?\.?\s?|प्रश्न\s*)?1\s?[.):]\s/.test(lines[i].text)) continue;
    const title: string[] = [];
    for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
      const t = lines[j].text;
      if (/[.?!।:)]$/.test(t) || t.length > 45) break;
      title.unshift(t);
    }
    headings.push(`p${lines[i].page}: ${title.join(" ") || "(no title)"}  →  ${lines[i].text.slice(0, 60)}`);
  }

  const ranges = toRanges(labels, minRun);
  console.log("Suggested subject ranges (confirm before applying):");
  for (const r of ranges) console.log(`  pp. ${String(r.from).padStart(4)}–${String(r.to).padEnd(4)}  ${r.subject}`);
  console.log(`\nSection starts (numbering restarts at 1): ${headings.length}`);
  for (const h of headings) console.log("  " + h);
  const out = option("out");
  if (out) {
    await writeFile(out, JSON.stringify(ranges, null, 2) + "\n");
    console.log(`\nWritten to ${out}`);
  }
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith("subject-ranges")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
