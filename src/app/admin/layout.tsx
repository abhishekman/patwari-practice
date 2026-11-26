import { AppShell } from "@/components/layout/app-shell";
import type { NavItem } from "@/components/layout/nav-links";
import { requireAdmin } from "@/lib/session";

const items: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/admin/pdf-management", label: "PDF management", icon: "pdf" },
  { href: "/admin/question-bank", label: "Question bank", icon: "bank" },
  { href: "/admin/subjects", label: "Subjects", icon: "subjects" },
  { href: "/admin/practice-sets", label: "Practice sets", icon: "layers" },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireAdmin();
  return (
    <AppShell user={user} items={items} area="admin">
      {children}
    </AppShell>
  );
}
