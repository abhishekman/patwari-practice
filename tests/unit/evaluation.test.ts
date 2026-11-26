import { describe, expect, it } from "vitest";
import { evaluate } from "@/lib/services/evaluation";
import { approvalProblems } from "@/lib/validations/question";
import { safeNext } from "@/lib/validations/auth";

describe("evaluate", () => {
  const qs = [
    { id: "1", subjectSlug: "english", subjectName: "English", correctOption: "A" },
    { id: "2", subjectSlug: "english", subjectName: "English", correctOption: "B" },
    { id: "3", subjectSlug: "mathematics", subjectName: "Mathematics", correctOption: "C" },
    { id: "4", subjectSlug: "mathematics", subjectName: "Mathematics", correctOption: "D" },
  ];
  it("scores +1 correct, 0 incorrect, 0 unattempted, no negative marking", () => {
    const r = evaluate(qs, new Map([["1", "A"], ["2", "C"], ["3", null]]));
    expect(r).toMatchObject({ score: 1, correct: 1, incorrect: 1, unattempted: 2, total: 4, percentage: 25 });
    expect(r.subjects.find((s) => s.subject === "english")).toMatchObject({ correct: 1, incorrect: 1, unattempted: 0 });
    expect(r.subjects.find((s) => s.subject === "mathematics")).toMatchObject({ unattempted: 2 });
  });
  it("gives the maximum score when everything is right", () => {
    expect(evaluate(qs, new Map(qs.map((q) => [q.id, q.correctOption]))).score).toBe(4);
  });
});

describe("approvalProblems", () => {
  const opts = (lang: "en" | "hi") => ["A", "B", "C", "D"].map((key) => ({ key, textEn: lang === "en" ? key : null, textHi: lang === "hi" ? key : null }));
  it("accepts a complete Hindi-only question", () => {
    expect(approvalProblems({ textEn: null, textHi: "प्रश्न", correctOption: "A", subjectId: "s", options: opts("hi") })).toEqual([]);
  });
  it("refuses a question without a verified answer", () => {
    expect(approvalProblems({ textEn: "Q", textHi: null, correctOption: null, subjectId: "s", options: opts("en") })).toContain("Correct answer is missing.");
  });
  it("refuses mismatched languages (English question, Hindi options)", () => {
    expect(approvalProblems({ textEn: "Q", textHi: null, correctOption: "A", subjectId: "s", options: opts("hi") }).length).toBe(1);
  });
});

describe("safeNext", () => {
  it("allows relative paths and blocks open redirects", () => {
    expect(safeNext("/practice-sets")).toBe("/practice-sets");
    expect(safeNext("//evil.example")).toBe("/dashboard");
    expect(safeNext("https://evil.example")).toBe("/dashboard");
    expect(safeNext("/\\evil")).toBe("/dashboard");
  });
});
