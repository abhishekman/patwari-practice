/**
 * Examination subjects and the 40/40/40 practice-set rule.
 * This is reference configuration (not question data), seeded into the
 * Subject table by prisma/seed.ts. Admins can add more subjects later;
 * any subject outside ENGLISH and MATHEMATICS falls into the OTHER bucket.
 */
export const SET_BUCKETS = ["ENGLISH", "MATHEMATICS", "OTHER"] as const;
export type SetBucket = (typeof SET_BUCKETS)[number];

export const PRACTICE_SET_SIZE = 120;

export const BUCKET_QUOTA: Record<SetBucket, number> = {
  ENGLISH: 40,
  MATHEMATICS: 40,
  OTHER: 40,
};

export type SubjectSeed = {
  slug: string;
  nameEn: string;
  nameHi: string;
  setBucket: SetBucket;
  sortOrder: number;
};

export const DEFAULT_SUBJECTS: SubjectSeed[] = [
  { slug: "english", nameEn: "English", nameHi: "अंग्रेज़ी", setBucket: "ENGLISH", sortOrder: 1 },
  { slug: "mathematics", nameEn: "Mathematics", nameHi: "गणित", setBucket: "MATHEMATICS", sortOrder: 2 },
  { slug: "general-knowledge", nameEn: "General Knowledge", nameHi: "सामान्य ज्ञान", setBucket: "OTHER", sortOrder: 3 },
  { slug: "hp-general-knowledge", nameEn: "Himachal Pradesh GK", nameHi: "हिमाचल प्रदेश सामान्य ज्ञान", setBucket: "OTHER", sortOrder: 4 },
  { slug: "hindi", nameEn: "Hindi", nameHi: "हिन्दी", setBucket: "OTHER", sortOrder: 5 },
  { slug: "reasoning", nameEn: "Reasoning", nameHi: "तर्कशक्ति", setBucket: "OTHER", sortOrder: 6 },
];
