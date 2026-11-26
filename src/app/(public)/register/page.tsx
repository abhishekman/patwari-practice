import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RegisterForm } from "@/components/auth/auth-forms";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <div className="mx-auto flex max-w-md flex-col px-6 py-16">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Create your student account</CardTitle>
          <CardDescription>
            Free practice with full mock tests. <span lang="hi">निःशुल्क अभ्यास।</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RegisterForm />
        </CardContent>
      </Card>
    </div>
  );
}
