import type { Metadata } from "next";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { SubjectRows } from "@/components/admin/subject-rows";

export const metadata: Metadata = { title: "Subjects" };

export default async function SubjectsPage() {
  await requireAdmin();
  const [subjects, counts] = await Promise.all([
    prisma.subject.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.question.groupBy({ by: ["subjectId", "status"], _count: true }),
  ]);
  return (
    <>
      <PageHeader
        title="Subjects"
        description="Each subject feeds one practice-set group: English (40 per set), Mathematics (40) or Other (40, shared by all remaining subjects)."
      />
      <SubjectRows
        subjects={subjects.map((s) => ({
          id: s.id,
          slug: s.slug,
          nameEn: s.nameEn,
          nameHi: s.nameHi,
          setBucket: s.setBucket,
          approved: counts.find((c) => c.subjectId === s.id && c.status === "APPROVED")?._count ?? 0,
          total: counts.filter((c) => c.subjectId === s.id).reduce((n, c) => n + c._count, 0),
        }))}
      />
    </>
  );
}
