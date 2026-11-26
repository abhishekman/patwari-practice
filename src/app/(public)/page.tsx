import Link from "next/link";
import { BookOpenCheck, Languages, ListChecks, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BUCKET_QUOTA, PRACTICE_SET_SIZE } from "@/config/subjects";

const features = [
  {
    icon: ListChecks,
    title: `${PRACTICE_SET_SIZE}-question mock tests`,
    titleHi: "पूर्ण मॉक टेस्ट",
    body: `${BUCKET_QUOTA.ENGLISH} English, ${BUCKET_QUOTA.MATHEMATICS} Mathematics and ${BUCKET_QUOTA.OTHER} from GK, Hindi and Reasoning in every set.`,
  },
  {
    icon: Languages,
    title: "Hindi & English",
    titleHi: "हिन्दी और अंग्रेज़ी",
    body: "Switch language at any time during the test. Your selected answers never reset.",
  },
  {
    icon: BookOpenCheck,
    title: "Authentic questions",
    titleHi: "प्रामाणिक प्रश्न",
    body: "Previous-year questions, each checked by an administrator before it enters the bank.",
  },
  {
    icon: Timer,
    title: "Detailed results",
    titleHi: "विस्तृत परिणाम",
    body: "Score, subject-wise performance and a full answer review with explanations.",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-[1.2fr_1fr] md:py-24">
        <div className="flex flex-col justify-center gap-6">
          <Badge variant="accent">HP Patwari · पटवारी परीक्षा</Badge>
          <h1 className="text-4xl font-bold tracking-tight md:text-5xl">
            Practise like the real exam.
            <span lang="hi" className="mt-2 block text-3xl font-semibold text-primary md:text-4xl">
              असली परीक्षा जैसा अभ्यास।
            </span>
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            Full-length bilingual mock tests built from authentic previous-year questions, with instant
            server-checked results and explanations in both languages.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/register">Start practising</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">I already have an account</Link>
            </Button>
          </div>
        </div>

        <Card className="self-center">
          <CardHeader>
            <CardDescription>Marking scheme · अंक योजना</CardDescription>
            <CardTitle className="text-2xl">Maximum {PRACTICE_SET_SIZE} marks</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y text-sm">
              {[
                ["Correct answer", "सही उत्तर", "+1"],
                ["Incorrect answer", "गलत उत्तर", "0"],
                ["Not attempted", "अनुत्तरित", "0"],
                ["Negative marking", "नकारात्मक अंकन", "None"],
              ].map(([en, hi, mark]) => (
                <div key={en} className="flex items-center justify-between py-3">
                  <dt>
                    {en}
                    <span lang="hi" className="block text-muted-foreground">
                      {hi}
                    </span>
                  </dt>
                  <dd className="text-base font-semibold tabular-nums">{mark}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </section>

      <section className="border-t bg-secondary/40">
        <div className="mx-auto grid max-w-6xl gap-6 px-6 py-16 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, titleHi, body }) => (
            <div key={title} className="flex flex-col gap-3">
              <Icon className="size-6 text-primary" aria-hidden />
              <h2 className="font-semibold">
                {title}
                <span lang="hi" className="block text-sm font-normal text-muted-foreground">
                  {titleHi}
                </span>
              </h2>
              <p className="text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
