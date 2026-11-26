import { describe, expect, it } from "vitest";
import { toRanges } from "../../scripts/subject-ranges";

const label = (from: number, to: number, subject: string) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ page: from + i, subject }));

describe("toRanges (subject page-range suggestion)", () => {
  it("collapses consecutive pages and absorbs short islands", () => {
    const labels = [...label(2, 40, "general-knowledge"), ...label(41, 42, "mathematics"), ...label(43, 80, "general-knowledge"), ...label(81, 120, "english")];
    expect(toRanges(labels, 6)).toEqual([
      { from: 2, to: 80, subject: "general-knowledge" },
      { from: 81, to: 120, subject: "english" },
    ]);
  });

  it("covers gaps between ranges so every page maps to a subject", () => {
    const labels = [...label(1, 10, "english"), ...label(14, 30, "mathematics")];
    expect(toRanges(labels, 3)).toEqual([
      { from: 1, to: 13, subject: "english" },
      { from: 14, to: 30, subject: "mathematics" },
    ]);
  });
});
