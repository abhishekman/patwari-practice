/**
 * Page extraction: text layer + targeted Hindi OCR.
 *
 * The question-bank PDFs embed Devanagari fonts whose Unicode maps are broken
 * (copying "बिहार" yields "धिहार"), while their Latin text and digits are perfect.
 * OCR is the reverse: good Hindi, unreliable Latin/digits. So for each page we:
 *   1. read every word + bounding box from the text layer (poppler `pdftotext -bbox-layout`)
 *   2. OCR the page image once with Tesseract (`hin`) to get Hindi words + boxes
 *   3. replace each run of Devanagari words in the text layer with the OCR words
 *      that sit inside the same box. Latin words and digits are never replaced.
 *
 * Needs the system tools `pdftotext`, `pdftoppm` (poppler-utils) and `tesseract`
 * with `hin` language data. They're installed in the Trigger.dev image (trigger.config.ts)
 * and are easy to install locally. Runs anywhere Node runs; never inside a Vercel function.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const OCR_DPI = 300;
const PT_PER_PX = 72 / OCR_DPI;

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Word = Box & { text: string };
export type ExtractedLine = {
  column: 0 | 1;
  y: number;
  text: string;
  /** true when Hindi on this line came from OCR */
  ocr: boolean;
  /** true when Devanagari remained from the broken text layer (OCR found nothing) */
  unreliable: boolean;
};
export type ExtractedPage = { page: number; width: number; lines: ExtractedLine[] };

const DEVANAGARI = /[ऀ-ॿ]/;
export const hasDevanagari = (s: string) => DEVANAGARI.test(s);
/**
 * Devanagari *letters*, ignoring the danda "।" / "॥". Words like "1992।" or "= 455।" are
 * digits + punctuation, which the text layer gets right; sending them to OCR turned
 * "1992।" into "992|" and "15" into "5".
 */
const DEVANAGARI_LETTER = /[ऀ-ॣ०-ॿ]/;
export const hasDevanagariLetter = (s: string) => DEVANAGARI_LETTER.test(s);

function unescapeXml(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export function parseBboxLayout(html: string): { width: number; words: Word[] } {
  const width = Number(/<page width="([\d.]+)"/.exec(html)?.[1] ?? 595);
  const words: Word[] = [];
  const re = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g;
  for (let m; (m = re.exec(html)); ) {
    words.push({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], text: unescapeXml(m[5]) });
  }
  return { width, words };
}

export function parseTesseractTsv(tsv: string): Word[] {
  const out: Word[] = [];
  for (const row of tsv.split("\n").slice(1)) {
    const c = row.split("\t");
    if (c.length < 12 || c[0] !== "5") continue;
    const text = c[11]?.trim();
    if (!text || Number(c[10]) < 0) continue;
    const [l, t, w, h] = [c[6], c[7], c[8], c[9]].map(Number);
    out.push({ x0: l * PT_PER_PX, y0: t * PT_PER_PX, x1: (l + w) * PT_PER_PX, y1: (t + h) * PT_PER_PX, text });
  }
  return out;
}

/** Groups words into lines per column (two-column layout), top to bottom. */
export function groupLines(words: Word[], pageWidth: number): { column: 0 | 1; words: Word[] }[] {
  const mid = pageWidth / 2;
  const lines: { column: 0 | 1; yc: number; words: Word[] }[] = [];
  const sorted = [...words].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  for (const w of sorted) {
    const column: 0 | 1 = (w.x0 + w.x1) / 2 < mid ? 0 : 1;
    const yc = (w.y0 + w.y1) / 2;
    const line = lines.find((l) => l.column === column && Math.abs(l.yc - yc) < 3.5);
    if (line) line.words.push(w);
    else lines.push({ column, yc, words: [w] });
  }
  for (const l of lines) l.words.sort((a, b) => a.x0 - b.x0);
  return lines.sort((a, b) => a.column - b.column || a.yc - b.yc);
}

/** Replaces each run of Devanagari words with the OCR words inside the same region. */
export function mergeLine(words: Word[], ocrWords: Word[]): { text: string; ocr: boolean; unreliable: boolean } {
  const parts: string[] = [];
  let ocr = false;
  let unreliable = false;
  let i = 0;
  while (i < words.length) {
    if (!hasDevanagariLetter(words[i].text)) {
      const t = words[i].text;
      const prev = parts[parts.length - 1] ?? "";
      // OCR output often already includes trailing punctuation such as "?" or ")"
      const dupPunct = /^[?)|।.,:;!]+$/.test(t) && ocr && prev.endsWith(t);
      if (!dupPunct) parts.push(t);
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < words.length && hasDevanagariLetter(words[j + 1].text)) j++;
    const run = words.slice(i, j + 1);
    const box = {
      x0: Math.min(...run.map((w) => w.x0)) - 3,
      x1: Math.max(...run.map((w) => w.x1)) + 3,
      y0: Math.min(...run.map((w) => w.y0)) - 2.5,
      y1: Math.max(...run.map((w) => w.y1)) + 2.5,
    };
    const hits = ocrWords
      .filter((o) => {
        const cx = (o.x0 + o.x1) / 2;
        const cy = (o.y0 + o.y1) / 2;
        return cx >= box.x0 && cx <= box.x1 && cy >= box.y0 && cy <= box.y1;
      })
      .sort((a, b) => a.x0 - b.x0);
    if (hits.some((h) => hasDevanagari(h.text))) {
      parts.push(hits.map((h) => h.text).join(" "));
      ocr = true;
    } else {
      parts.push(run.map((w) => w.text).join(" "));
      unreliable = true;
    }
    i = j + 1;
  }
  return { text: parts.join(" ").replace(/\s+/g, " ").trim(), ocr, unreliable };
}

export async function extractPage(pdfPath: string, page: number): Promise<ExtractedPage> {
  const { stdout: html } = await run("pdftotext", ["-f", `${page}`, "-l", `${page}`, "-bbox-layout", pdfPath, "-"], {
    maxBuffer: 32 * 1024 * 1024,
  });
  const { width, words } = parseBboxLayout(html);
  if (words.length === 0) return { page, width, lines: [] };

  let ocrWords: Word[] = [];
  if (words.some((w) => hasDevanagariLetter(w.text))) {
    const dir = await mkdtemp(path.join(tmpdir(), "ocr-"));
    try {
      const prefix = path.join(dir, "p");
      await run("pdftoppm", ["-f", `${page}`, "-l", `${page}`, "-r", `${OCR_DPI}`, "-gray", "-png", "-singlefile", pdfPath, prefix]);
      const { stdout } = await run("tesseract", [`${prefix}.png`, "stdout", "-l", "hin", "--psm", "3", "tsv"], {
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, OMP_THREAD_LIMIT: "1" },
      });
      ocrWords = parseTesseractTsv(stdout);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const lines = groupLines(words, width).map((l) => {
    const merged = mergeLine(l.words, ocrWords);
    return { column: l.column, y: Math.round(l.words[0].y0 * 10) / 10, ...merged };
  });
  return { page, width, lines };
}

export async function getPageCount(pdfPath: string): Promise<number> {
  const { stdout } = await run("pdfinfo", [pdfPath]);
  const m = /Pages:\s+(\d+)/.exec(stdout);
  if (!m) throw new Error("Could not read page count");
  return Number(m[1]);
}

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}
