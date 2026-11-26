import { describe, expect, it } from "vitest";
import { BUCKET_QUOTA, DEFAULT_SUBJECTS, PRACTICE_SET_SIZE } from "@/config/subjects";

describe("practice set rules", () => {
  it("bucket quotas add up to exactly 120", () => {
    const total = Object.values(BUCKET_QUOTA).reduce((a, b) => a + b, 0);
    expect(total).toBe(PRACTICE_SET_SIZE);
    expect(PRACTICE_SET_SIZE).toBe(120);
  });

  it("has exactly one English and one Mathematics subject feeding their buckets", () => {
    expect(DEFAULT_SUBJECTS.filter((s) => s.setBucket === "ENGLISH")).toHaveLength(1);
    expect(DEFAULT_SUBJECTS.filter((s) => s.setBucket === "MATHEMATICS")).toHaveLength(1);
  });

  it("uses unique subject slugs", () => {
    const slugs = DEFAULT_SUBJECTS.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
