import { z } from "zod";

const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const optionKeySchema = z.enum(["A", "B", "C", "D"]);

export const questionEditSchema = z.object({
  subjectId: z.string().min(1, "Choose a subject."),
  topicLabel: optional,
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).nullable().optional().transform((v) => v ?? null),
  textEn: optional,
  textHi: optional,
  options: z
    .array(z.object({ key: optionKeySchema, textEn: optional, textHi: optional }))
    .length(4, "A question needs exactly four options."),
  correctOption: optionKeySchema.nullable().optional().transform((v) => v ?? null),
  explanationEn: optional,
  explanationHi: optional,
});
export type QuestionEditInput = z.input<typeof questionEditSchema>;
export type QuestionEdit = z.output<typeof questionEditSchema>;

type Approvable = {
  textEn: string | null;
  textHi: string | null;
  correctOption: string | null;
  subjectId: string | null;
  options: { key: string; textEn: string | null; textHi: string | null }[];
};

/**
 * A question may go live only when it has a subject, a verified answer, four options,
 * and at least one language that is complete (question text + all four options).
 */
export function approvalProblems(q: Approvable): string[] {
  const problems: string[] = [];
  if (!q.subjectId) problems.push("Subject is missing.");
  if (!q.correctOption) problems.push("Correct answer is missing.");
  if (q.options.length !== 4) problems.push("Exactly four options are required.");
  const completeEn = !!q.textEn && q.options.length === 4 && q.options.every((o) => !!o.textEn);
  const completeHi = !!q.textHi && q.options.length === 4 && q.options.every((o) => !!o.textHi);
  if (!completeEn && !completeHi) problems.push("At least one language needs the question and all four options.");
  return problems;
}
