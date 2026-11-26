import { z } from "zod";

const answer = z.object({
  attemptQuestionId: z.string().min(1).max(64),
  selectedOption: z.enum(["A", "B", "C", "D"]).nullable(),
  clientSeq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
});

export const saveAnswersSchema = z.object({ answers: z.array(answer).max(120) });
export const submitSchema = z.object({
  submissionKey: z.string().min(8).max(64),
  answers: z.array(answer).max(120).default([]),
});
