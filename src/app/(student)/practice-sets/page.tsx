import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { listSetsForStudent } from "@/lib/services/practice-sets";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StartButton } from "@/components/student/start-button";

export const metadata: Metadata = { title: "Practice sets" };

export default async function PracticeSetsPage() {
  const user = await requireUser();
  const sets = await listSetsForStudent(user.id);
  return (
    <>
      <PageHeader
        title="Practice sets"
        titleHi="अभ्यास सेट"
        description="Each set has 120 questions: 40 English, 40 Mathematics and 40 from GK, Hindi and Reasoning. +1 per correct answer, no negative marking."
      />
      {sets.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            No practice sets are published yet. Please check back soon.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sets.map((s) => (
            <Card key={s.id}>
              <CardHeader>
                <CardDescription>{s.code}</CardDescription>
                <CardTitle className="text-lg">{s.titleEn}</CardTitle>
                {s.titleHi && <p lang="hi" className="text-sm text-muted-foreground">{s.titleHi}</p>}
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 text-sm">
                <Badge variant="secondary">120 questions</Badge>
                {s.attempts > 0 && <Badge variant="outline">{s.attempts} attempt{s.attempts > 1 ? "s" : ""}</Badge>}
                {s.best != null && <Badge variant="success">Best {s.best}/120</Badge>}
              </CardContent>
              <CardFooter>
                <StartButton setId={s.id} label={s.inProgress ? "Resume test" : s.attempts ? "Retake test" : "Start test"} />
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
