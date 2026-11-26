/**
 * Turns extracted page lines into structured, bilingual questions.
 * Pure function: no I/O, fully unit-tested (tests/unit/parse.test.ts).
 *
 * Handles the layouts found in the HP Patwari question bank:
 *   "Q1." / "Q.1254." / "Q442. Topic / विषय" + "English:" / "हिन्दी:" / "712." / "प्रश्न 423."
 *   options "A)" "(A)" "A." "(क)", answers "Correct Answer:" "Answer:" "उत्तर:",
 *   explanations "Explanation (English):" "Explanation:" "व्याख्या (Hindi):" "व्याख्या:".
 * Never invents data: anything missing stays null and is flagged for review.
 */
import { createHash } from "node:crypto";
import type { ExtractedPage } from "./extract";

export type OptionKey = "A" | "B" | "C" | "D";
export const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

export type ParsedOption = { key: OptionKey; textEn: string | null; textHi: string | null };
export type ParsedQuestion = {
  sourceIndex: number; // order within the document (stable across re-parses)
  page: number;
  sourceNumber: string;
  topicLabel: string | null;
  textEn: string | null;
  textHi: string | null;
  options: ParsedOption[];
  correctOption: OptionKey | null;
  explanationEn: string | null;
  explanationHi: string | null;
  notes: string[];
  flags: QuestionFlag[];
  confidence: number;
  contentHash: string;
};

export type QuestionFlag =
  | "missing_answer"
  | "option_count"
  | "missing_text"
  | "missing_explanation"
  | "source_answer_disputed"
  | "accuracy_note"
  | "diagram"
  | "ocr_uncertain"
  | "single_language"
  | "merged_text";

/** Flags that block approval until a human fixes or confirms the question. */
export const BLOCKING_FLAGS: QuestionFlag[] = [
  "missing_answer",
  "option_count",
  "missing_text",
  "source_answer_disputed",
  "diagram",
  "ocr_uncertain",
  "merged_text",
];

const FLAG_PENALTY: Record<QuestionFlag, number> = {
  missing_answer: 0.5,
  option_count: 0.4,
  missing_text: 0.5,
  source_answer_disputed: 0.4,
  diagram: 0.25,
  ocr_uncertain: 0.2,
  accuracy_note: 0.1,
  missing_explanation: 0.1,
  single_language: 0.05,
  merged_text: 0.4,
};

type Line = { text: string; page: number; ocr: boolean; unreliable: boolean };

const DEV_CHAR = /[ऀ-ॿ]/g;
const LATIN_CHAR = /[A-Za-z]/g;
const HINDI_LETTER: Record<string, OptionKey> = { क: "A", ख: "B", ग: "C", घ: "D" };

const RE = {
  qStart: [
    /^Q\s?\.?\s?(\d{1,4})\s?[.):]\s*(.*)$/i,
    // not a range heading such as "प्रश्न 251 से 300"
    /^प्रश[्]?[नतर]\s*(?:सं(?:ख्या)?\.?\s*)?(\d{1,4})(?!\d)(?!\s*(?:से|-|–|to)\s*\d)\s*[.):।]?\s*(.*)$/,
    /^(\d{1,4})[.)]\s+(.*)$/,
  ],
  // "A.D. with its capital as?" (era abbreviation wrapped onto a new line) is not option A
  option: /^(?!A\.D\.|B\.C\.)\(?\s*([A-D]|[कखगघ])\s*[).]\s*(.*)$/,
  // a dash only counts as a separator with a space before it: "उत्तर-पश्चिमी" (north-western) is a word
  answer: /^(?:Correct\s+Answer|Answer|Ans|सही\s+उत्तर|उत्तर)(?:\s*[:：]|\s+[-–])\s*\(?\s*([A-D]|[कखगघ])?\s*\)?\.?\s*(.*)$/i,
  // The source's own answer is doubtful or third-party: "Website answer:", "Website-option answer:",
  // "Likely Answer:", "Source answer:", "ExamVeda Answer:" (copied from a quiz website, often with a caveat).
  // Never treated as verified; the question is held for an admin.
  disputed: /^(?:Correct\s+Answer\s*\(\s*(?:ExamVeda|Exam\s?Veda|Source|Website)[^)]*\)|Website(?:[-\s]option)?\s+answer|(?:Source|Likely|Probable|ExamVeda|Exam\s?Veda|Sanfoundry|Grammatically\s+Correct)\s+answer)\s*[:：]\s*\(?([A-D])?\)?\.?\s*(.*)$/i,
  explEn: /^Explanation\s*(\(\s*(?:English|Eng)\s*\))?\s*[:：]?\s*(.*)$/i,
  explHi: /^व्याख्या\s*(\(\s*(?:Hindi|हिन्दी|हिंदी)\s*\))?\s*[:：]?\s*(.*)$/,
  english: /^English\s*:\s*(.*)$/i,
  hindi: /^(?:हिन्दी|हिंदी|हहन्दी|Hindi)\s*:\s*(.*)$/,
  note: /^(Source|Accuracy\s+note|Note|स्रोत)\s*[:：]\s*(.*)$/i,
  section: /^(Section|Part|खंड|भाग)\s+[A-Z0-9IVX]+\s*[:\-–]/i,
  diagram: /[┌┐└┘│─├┤]|^Diagram\b|आकृति\s*[:：]/,
};

function script(s: string): "hi" | "en" | "none" {
  const dev = s.match(DEV_CHAR)?.length ?? 0;
  const lat = s.match(LATIN_CHAR)?.length ?? 0;
  if (dev === 0 && lat === 0) return "none";
  return dev >= lat ? "hi" : "en";
}

function clean(s: string) {
  // "**Answer: (A) …**" — markdown emphasis copied into the source
  return s.replace(/�/g, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

function joinLines(lines: string[]): string | null {
  // Keep line structure for worked solutions and bullet lists; join wrapped prose.
  const out: string[] = [];
  for (const raw of lines) {
    const l = clean(raw);
    if (!l) continue;
    const prev = out[out.length - 1];
    const startsNewLine =
      /^(•|-|\*|=|\d+[.)]|Step\b|Given\b|Examples?:|Correct sentence:)/.test(l) || /[=⇒∴]/.test(l);
    const prevEnds = prev === undefined || /[.?!:।=|]$/.test(prev) || /[=⇒∴]/.test(prev);
    if (!startsNewLine && !prevEnds) out[out.length - 1] += " " + l;
    else out.push(l);
  }
  const text = out.join("\n").trim();
  return text || null;
}

/** "Uttar Pradesh (उत्तर प्रदेश)" / "Every month / प्रत्येक महीने" / "325" / "(क) आई". */
export function splitBilingual(text: string): { en: string | null; hi: string | null } {
  // "False / / गलत" (doubled separator) and stray separators at either end
  const t = clean(text)
    .replace(/\s\/(\s*\/)+\s/g, " / ")
    .replace(/^\/\s+|\s+\/$/g, "");
  if (!t) return { en: null, hi: null };
  const slash = t.lastIndexOf(" / ");
  if (slash > 0) {
    const left = t.slice(0, slash).trim();
    const right = t.slice(slash + 3).trim();
    if (script(right) === "hi" && script(left) !== "hi") return { en: left, hi: right };
  }
  const paren = /^(.*?)\s*\(([^()]*[ऀ-ॿ][^()]*)\)\s*\)?$/.exec(t);
  if (paren && script(paren[1]) !== "hi" && paren[1].trim()) return { en: paren[1].trim(), hi: paren[2].trim() };
  const s = script(t);
  if (s === "none") return { en: t, hi: t }; // numbers, symbols, formulas are language-neutral
  return s === "hi" ? { en: null, hi: t } : { en: t, hi: null };
}

function toKey(letter: string | undefined): OptionKey | null {
  if (!letter) return null;
  if (HINDI_LETTER[letter]) return HINDI_LETTER[letter];
  const up = letter.toUpperCase();
  return (OPTION_KEYS as string[]).includes(up) ? (up as OptionKey) : null;
}

/** "strong" = explicit marker (Q12. / प्रश्न 12), "plain" = bare "12." which can also be a list item. */
function matchStart(text: string): { number: string; rest: string; strong: boolean } | null {
  for (const [i, re] of RE.qStart.entries()) {
    const m = re.exec(text);
    if (m) return { number: m[1], rest: m[2] ?? "", strong: i < 2 };
  }
  return null;
}

export function normaliseForHash(s: string) {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

export function contentHashOf(q: Pick<ParsedQuestion, "textEn" | "textHi" | "options">) {
  const base = [q.textEn ?? q.textHi ?? "", ...q.options.map((o) => o.textEn ?? o.textHi ?? "")]
    .map(normaliseForHash)
    .join("|");
  return createHash("sha256").update(base).digest("hex");
}

export function flattenPages(pages: ExtractedPage[]): Line[] {
  const lines: Line[] = [];
  for (const p of [...pages].sort((a, b) => a.page - b.page)) {
    for (const l of p.lines) {
      const text = clean(l.text);
      if (!text) continue;
      // printed page numbers (the PDF prints page-1 at the bottom)
      if (/^\d{1,4}$/.test(text) && Math.abs(Number(text) - p.page) <= 1) continue;
      // web-citation residue copied into the source, e.g. "Himachal Pradesh Government+1"
      if (/^[A-Z][\w .,&'’()-]{0,60}\+\d{1,2}$/.test(text)) continue;
      for (const part of splitInlineOptions(text)) lines.push({ text: part, page: p.page, ocr: l.ocr, unreliable: unreliableLine(l, part) });
    }
  }
  return lines;
}

/**
 * "(क) व्यक्तिवाचक (ख) जातिवाचक (ग)" → one line per option. Devanagari markers in brackets
 * never occur in prose; Latin "(B)" only splits on a line that already starts with an option.
 */
export function splitInlineOptions(text: string): string[] {
  if (RE.answer.test(text) || RE.disputed.test(text)) return [text]; // "उत्तर: (ग) भाववाचक"
  const startsWithOption = /^\(\s*(?:[A-D]|[कखगघ])\s*\)/.test(text);
  const re = startsWithOption ? /\s+(?=\(\s*(?:[B-D]|[खगघ])\s*\)(?:\s|$))/ : /\s+(?=\(\s*[खगघ]\s*\)(?:\s|$))/;
  return text.split(re).map((t) => t.trim()).filter(Boolean);
}

/** A danda-only Devanagari line ("= 455।") is digits + punctuation, not unreliable OCR. */
function unreliableLine(l: { unreliable: boolean }, text: string) {
  return l.unreliable && /[ऀ-ॣ०-ॿ]/.test(text);
}

type Mode = "stem" | "option" | "answer" | "explEn" | "explHi" | "explMixed" | "note" | "none";

type Draft = {
  page: number;
  number: string;
  topicLabel: string | null;
  stemEn: string[];
  stemHi: string[];
  stemLang: "en" | "hi" | null;
  options: Map<OptionKey, string[]>;
  currentOption: OptionKey | null;
  answer: OptionKey | null;
  disputed: boolean;
  explEn: string[];
  explHi: string[];
  notes: string[];
  ocrUncertain: boolean;
  diagram: boolean;
};

/**
 * A start line is only real if an option "A" follows before any answer line.
 * With `strict`, another question-start line in between also disqualifies it
 * (used for bare "1." lines that may be list items inside an explanation).
 */
function looksLikeQuestion(lines: Line[], i: number, strict = false): boolean {
  for (let j = i + 1; j < Math.min(lines.length, i + 45); j++) {
    const t = lines[j].text;
    if (RE.answer.test(t) || RE.disputed.test(t)) return false;
    if (strict) {
      const other = matchStart(t);
      // the Hindi stem may repeat the same number ("611. निम्नलिखित …"), and a year can wrap
      // onto its own line ("…(the Revolt of" / "1857) was an eruption …")
      const wrapped = !!other && Number(other.number) >= 1000 && /[A-Za-z,(]$/.test(lines[j - 1].text);
      if (other && !wrapped && other.number !== matchStart(lines[i].text)?.number) return false;
    }
    const opt = RE.option.exec(t);
    if (opt && toKey(opt[1]) === "A") return true;
  }
  return false;
}

export function parseQuestions(pages: ExtractedPage[]): ParsedQuestion[] {
  const lines = flattenPages(pages);
  const out: ParsedQuestion[] = [];
  let d: Draft | null = null;
  let mode: Mode = "none";
  let prevNumber: number | null = null;

  const finish = () => {
    if (d) out.push(finalise(d, out.length));
    d = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.text;

    // Bilingual layouts repeat the number on the Hindi stem ("प्रश्न 1154. …", sometimes
    // OCR-garbled as "परत 1151. …"). Same number, no options yet → it's this question's Hindi stem.
    if (d && mode === "stem" && d.options.size === 0) {
      const hiStem = hindiStemWithNumber(t, d.number);
      if (hiStem !== null) {
        d.stemLang = null;
        if (hiStem) addStem(d, hiStem);
        continue;
      }
    }

    const start = matchStart(t);
    // Explicit markers may start a question anywhere (a previous question may lack its answer);
    // bare numbers only after an answer/explanation, and must not look like a list item.
    // A question with all four options but an unrecognised answer line must not swallow the next one.
    const afterAnswer =
      mode === "none" || mode === "note" || mode.startsWith("expl") || mode === "answer" ||
      (mode === "option" && (d as Draft | null)?.options.size === 4);
    const canStart = start && (start.strong || afterAnswer);
    // Bare "12." lines can also be list items or a year wrapped mid-sentence
    // ("…on 1 November" / "1956. Its Legislative …"), so they always pass the strict look-ahead,
    // and a big forward jump right after an unfinished English sentence is not a new question.
    // (Numbering restarts per section, jumps between sections and the source repeats blocks.)
    const midSentence = /[A-Za-z,]$/.test(lines[i - 1]?.text ?? "");
    const n = start ? Number(start.number) : 0;
    const plausible =
      !start || start.strong || !midSentence || (n < 1000 && (prevNumber === null || n - prevNumber <= 50));
    const strict = !!start && !start.strong;
    if (start && canStart && plausible && looksLikeQuestion(lines, i, strict)) {
      finish();
      prevNumber = Number(start.number);
      d = {
        page: line.page,
        number: start.number,
        topicLabel: null,
        stemEn: [],
        stemHi: [],
        stemLang: null,
        options: new Map(),
        currentOption: null,
        answer: null,
        disputed: false,
        explEn: [],
        explHi: [],
        notes: [],
        ocrUncertain: false,
        diagram: false,
      };
      mode = "stem";
      const nextIsEnglishLabel = RE.english.test(lines[i + 1]?.text ?? "");
      if (nextIsEnglishLabel) d.topicLabel = clean(start.rest) || null;
      else if (start.rest) addStem(d, start.rest);
      continue;
    }
    if (!d) continue;
    const q: Draft = d;
    if (line.unreliable) q.ocrUncertain = true;
    if (RE.diagram.test(t)) q.diagram = true;

    if (RE.section.test(t)) {
      mode = "none";
      continue;
    }
    const note = RE.note.exec(t);
    if (note && mode !== "stem" && mode !== "option") {
      q.notes.push(clean(t));
      mode = "note";
      continue;
    }
    if (mode === "note") {
      q.notes[q.notes.length - 1] += " " + t;
      continue;
    }

    if (mode === "stem" || mode === "option") {
      const opt = RE.option.exec(t);
      const key = opt ? toKey(opt[1]) : null;
      const expected = OPTION_KEYS[q.options.size];
      if (key && key === expected) {
        q.options.set(key, [opt![2]]);
        q.currentOption = key;
        mode = "option";
        continue;
      }
    }

    const disputed = RE.disputed.exec(t);
    if (disputed && (mode === "option" || mode === "answer")) {
      q.disputed = true;
      q.answer = null;
      q.notes.push(clean(t));
      mode = "answer";
      continue;
    }
    const ans = RE.answer.exec(t);
    if (ans && (mode === "option" || mode === "stem")) {
      q.answer = toKey(ans[1]);
      mode = "answer";
      continue;
    }

    const en = RE.explEn.exec(t);
    if (en && (mode === "answer" || mode.startsWith("expl"))) {
      mode = en[1] ? "explEn" : "explMixed";
      if (en[2]) addExpl(q, mode, en[2]);
      continue;
    }
    const hi = RE.explHi.exec(t);
    if (hi && (mode === "answer" || mode.startsWith("expl"))) {
      mode = "explHi";
      if (hi[2]) q.explHi.push(hi[2]);
      continue;
    }

    switch (mode) {
      case "stem":
        addStem(q, t);
        break;
      case "option":
        q.options.get(q.currentOption!)!.push(t);
        break;
      case "answer":
        // continuation of a wrapped answer line, or "question/options" after a disputed answer
        break;
      case "explEn":
      case "explHi":
      case "explMixed":
        addExpl(q, mode, t);
        break;
    }
  }
  finish();
  return out;
}

/** "प्रश्न 1154. text" / "परत 1151. text" → "text" when the number matches; otherwise null. */
export function hindiStemWithNumber(text: string, number: string): string | null {
  const m = /^(\S{1,10})\s*(?:सं(?:ख्या)?\.?\s*)?(\d{1,4})\s*[.):।]\s*(.*)$/.exec(text);
  if (!m || m[2] !== number || !/[ऀ-ॿ]/.test(m[1]) || /[A-Za-z]/.test(m[1])) return null;
  return m[3].trim();
}

function addStem(d: Draft, text: string) {
  const en = RE.english.exec(text);
  if (en) {
    d.stemLang = "en";
    if (en[1]) d.stemEn.push(en[1]);
    return;
  }
  const hi = RE.hindi.exec(text);
  if (hi) {
    d.stemLang = "hi";
    if (hi[1]) d.stemHi.push(hi[1]);
    return;
  }
  if (RE.diagram.test(text)) return; // diagrams can't be represented as text; flagged instead
  const s = script(text);
  const lang = d.stemLang ?? (s === "hi" ? "hi" : s === "en" ? "en" : d.stemHi.length ? "hi" : "en");
  if (d.stemLang) (lang === "hi" ? d.stemHi : d.stemEn).push(text);
  else if (s === "hi") d.stemHi.push(text);
  else if (s === "en") d.stemEn.push(text);
  else (d.stemHi.length && !d.stemEn.length ? d.stemHi : d.stemEn).push(text);
}

function addExpl(d: Draft, mode: Mode, text: string) {
  if (mode === "explEn") d.explEn.push(text);
  else if (mode === "explHi") d.explHi.push(text);
  else {
    const s = script(text);
    if (s === "hi") d.explHi.push(text);
    else if (s === "en") d.explEn.push(text);
    else (d.explHi.length ? d.explHi : d.explEn).push(text);
  }
}

function finalise(d: Draft, sourceIndex: number): ParsedQuestion {
  const options: ParsedOption[] = OPTION_KEYS.filter((k) => d.options.has(k)).map((k) => {
    const { en, hi } = splitBilingual(d.options.get(k)!.join(" "));
    return { key: k, textEn: en, textHi: hi };
  });
  const textEn = joinLines(d.stemEn);
  const textHi = joinLines(d.stemHi);
  const explanationEn = joinLines(d.explEn);
  const explanationHi = joinLines(d.explHi);

  const flags: QuestionFlag[] = [];
  if (!d.answer) flags.push(d.disputed ? "source_answer_disputed" : "missing_answer");
  if (d.disputed && !flags.includes("source_answer_disputed")) flags.push("source_answer_disputed");
  if (options.length !== 4) flags.push("option_count");
  if (!textEn && !textHi) flags.push("missing_text");
  if (!explanationEn && !explanationHi) flags.push("missing_explanation");
  if (d.notes.some((n) => /accuracy/i.test(n))) flags.push("accuracy_note");
  // Figure-based questions (options "Figure 1…4", "the given figure (X)") can't be shown as text.
  const figureOptions = options.length > 0 && options.every((o) => /^(?:figure|fig\.?|आकृति)\s*\d/i.test(o.textEn ?? o.textHi ?? ""));
  const figureStem = /\b(?:given|following|question)\s+figures?\b|\bfigure\s*\(\s*[A-Z\d]\s*\)/i.test(textEn ?? "");
  if (d.diagram || figureOptions || figureStem) flags.push("diagram");
  // another question's number inside the text: two questions ran together (e.g. a figure question with no text options)
  const all = [textEn, textHi, ...options.flatMap((o) => [o.textEn, o.textHi])].filter(Boolean).join("\n");
  if (/(?:^|\s)Q\.?\s?\d{1,4}\.\s|ANS\d+Q\d+/.test(all)) flags.push("merged_text");
  if (d.ocrUncertain) flags.push("ocr_uncertain");
  if (!textEn || !textHi) flags.push("single_language");

  const confidence = Math.max(0, Math.round((1 - flags.reduce((s, f) => s + FLAG_PENALTY[f], 0)) * 100) / 100);
  const base = { textEn, textHi, options };
  return {
    sourceIndex,
    page: d.page,
    sourceNumber: d.number,
    topicLabel: d.topicLabel,
    textEn,
    textHi,
    options,
    correctOption: d.answer,
    explanationEn,
    explanationHi,
    notes: d.notes,
    flags,
    confidence,
    contentHash: contentHashOf(base),
  };
}

export function isBlocked(flags: QuestionFlag[]) {
  return flags.some((f) => BLOCKING_FLAGS.includes(f));
}
