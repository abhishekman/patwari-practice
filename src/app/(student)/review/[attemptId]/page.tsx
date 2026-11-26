import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getResult } from "@/lib/services/attempts";
import { HttpError } from "@/lib/utils/http";
import { PageHeader } from "@/components/layout/page-header";
import { ReviewList } from "@/components/examination/review-list";

export const metadata: Metadata = { title: "Answer review" };

export default async function ReviewPage({ params }: PageProps<"/review/[attemptId]">) {
  const user = await requireUser();
  const { attemptId } = await params;
  let r;
  try {
    r = await getResult(attemptId, user.id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  if (!r.submitted) redirect(`/examination/${attemptId}`);
  return (
    <>
      <PageHeader title="Answer review" titleHi="उत्तर समीक्षा" description={`${r.attempt.practiceSet.titleEn} · ${r.attempt.score}/${r.total}`} />
      <ReviewList items={r.review} attemptId={attemptId} />
    </>
  );
}
