/**
 * Assigns a subject to an imported question.
 * 1. An admin-confirmed page range on the PDF (PDFDocument.subjectMap) always wins.
 * 2. Otherwise a conservative keyword heuristic suggests one; admins can change it in review.
 */
import { z } from "zod";
import type { ParsedQuestion } from "@/lib/pdf/parse";

export const subjectRangeSchema = z.object({
  from: z.number().int().min(1),
  to: z.number().int().min(1),
  subject: z.string().min(1),
});
export const subjectMapSchema = z.array(subjectRangeSchema);
export type SubjectRange = z.infer<typeof subjectRangeSchema>;

export function subjectFromMap(map: SubjectRange[] | null | undefined, page: number): string | null {
  return map?.find((r) => page >= r.from && page <= r.to)?.subject ?? null;
}

const ENGLISH_HINTS =
  /\b(synonym|antonym|passive|active voice|narration|direct speech|indirect speech|article|preposition|tense|idiom|phrase|one word substitution|spelling|fill in the blank|correct sentence|error|plural|conjunction|adverb|adjective|pronoun|noun|verb)\b/i;
const MATH_HINTS =
  /\b(average|percentage|profit|loss|interest|ratio|proportion|speed|distance|time and work|area|volume|cylinder|triangle|circle|equation|lcm|hcf|square root|simplify|discount|mixture|partnership|perimeter|probability|series|number)\b|[=÷×√π²³]/i;
const REASONING_HINTS =
  /\b(coding|decoding|blood relation|direction|analogy|odd one out|seating|arrangement|syllogism|series completion|mirror image|venn|calendar|clock|statement|conclusion|alphabet)\b/i;
const HP_HINTS =
  /\b(himachal|shimla|kangra|mandi|kullu|chamba|kinnaur|lahaul|spiti|sirmaur|solan|una|hamirpur|bilaspur|dharamshala|pong dam|bhakra|chamba rumal|kullu dussehra)\b|हिमाचल/i;
const HINDI_GRAMMAR = /(संधि|समास|प्रत्यय|उपसर्ग|मुहावर|लोकोक्ति|पर्यायवाची|विलोम|तत्सम|तद्भव|वाक्यांश|अलंकार|रस|छंद|संज्ञा|सर्वनाम|विशेषण|क्रिया|कारक)/;

export function suggestSubject(q: Pick<ParsedQuestion, "textEn" | "textHi" | "topicLabel">): string {
  const en = `${q.topicLabel ?? ""} ${q.textEn ?? ""}`;
  const hi = q.textHi ?? "";
  if (!q.textEn && HINDI_GRAMMAR.test(hi)) return "hindi";
  if (HP_HINTS.test(en) || HP_HINTS.test(hi)) return "hp-general-knowledge";
  if (REASONING_HINTS.test(en)) return "reasoning";
  if (!q.textHi && ENGLISH_HINTS.test(en)) return "english";
  if (MATH_HINTS.test(en)) return "mathematics";
  return "general-knowledge";
}
