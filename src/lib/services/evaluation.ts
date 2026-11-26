/**
 * Pure scoring logic (unit-tested). Correct +1, incorrect 0, unattempted 0, no negative marking.
 */
export type EvalQuestion = { id: string; subjectSlug: string; subjectName: string; correctOption: string };
export type SubjectResult = {
  subject: string;
  name: string;
  total: number;
  correct: number;
  incorrect: number;
  unattempted: number;
};
export type Evaluation = {
  score: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  total: number;
  percentage: number;
  perQuestion: Map<string, boolean | null>; // null = unattempted
  subjects: SubjectResult[];
};

export function evaluate(questions: EvalQuestion[], answers: Map<string, string | null>): Evaluation {
  const perQuestion = new Map<string, boolean | null>();
  const subjects = new Map<string, SubjectResult>();
  let correct = 0;
  let incorrect = 0;
  for (const q of questions) {
    const s =
      subjects.get(q.subjectSlug) ??
      { subject: q.subjectSlug, name: q.subjectName, total: 0, correct: 0, incorrect: 0, unattempted: 0 };
    subjects.set(q.subjectSlug, s);
    s.total++;
    const selected = answers.get(q.id) ?? null;
    if (!selected) {
      perQuestion.set(q.id, null);
      s.unattempted++;
    } else if (selected === q.correctOption) {
      perQuestion.set(q.id, true);
      s.correct++;
      correct++;
    } else {
      perQuestion.set(q.id, false);
      s.incorrect++;
      incorrect++;
    }
  }
  const total = questions.length;
  return {
    score: correct,
    correct,
    incorrect,
    unattempted: total - correct - incorrect,
    total,
    percentage: total ? Math.round((correct / total) * 10000) / 100 : 0,
    perQuestion,
    subjects: [...subjects.values()],
  };
}
