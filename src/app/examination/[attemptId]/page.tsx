import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getExamState } from "@/lib/services/attempts";
import { HttpError } from "@/lib/utils/http";
import { ExamClient } from "@/components/examination/exam-client";

export const metadata: Metadata = { title: "Examination" };

export default async function ExaminationPage({ params }: PageProps<"/examination/[attemptId]">) {
  const user = await requireUser();
  const { attemptId } = await params;
  let state;
  try {
    state = await getExamState(attemptId, user.id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  if (state.attempt.status === "SUBMITTED") redirect(`/results/${attemptId}`);
  return (
    <ExamClient
      attemptId={attemptId}
      title={`${state.attempt.practiceSet.titleEn} · Attempt #${state.attempt.attemptNumber}`}
      questions={state.questions}
      initialAnswers={Object.fromEntries(
        Object.entries(state.answers).map(([id, a]) => [id, { option: a.option, seq: a.seq }]),
      )}
    />
  );
}
