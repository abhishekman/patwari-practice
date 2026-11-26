import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/components/layout/page-header";
import { ProfileForms } from "@/components/student/profile-forms";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="Profile" titleHi="प्रोफ़ाइल" description={user.email} />
      <ProfileForms name={user.name} />
    </>
  );
}
