import Link from "next/link";
import { ScrollText } from "lucide-react";
import type { AppUser } from "@/lib/session";
import { NavLinks, type NavItem } from "./nav-links";
import { SignOutButton } from "./sign-out-button";

export function AppShell({
  user,
  items,
  children,
  area,
}: {
  user: AppUser;
  items: NavItem[];
  children: React.ReactNode;
  area: "student" | "admin";
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="border-b bg-card md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex h-full flex-col gap-4 p-4">
          <Link href={area === "admin" ? "/admin/dashboard" : "/dashboard"} className="flex items-center gap-2 px-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
              <ScrollText className="size-4" aria-hidden />
            </span>
            <span>
              Patwari Practice
              {area === "admin" && <span className="block text-xs font-normal text-muted-foreground">Administration</span>}
            </span>
          </Link>
          <NavLinks items={items} />
          <div className="mt-auto hidden border-t pt-4 md:block">
            <p className="truncate px-2 text-sm font-medium">{user.name}</p>
            <p className="truncate px-2 text-xs text-muted-foreground">{user.email}</p>
            <div className="mt-3 flex flex-col gap-1">
              {user.role === "ADMIN" && (
                <Link
                  href={area === "admin" ? "/dashboard" : "/admin/dashboard"}
                  className="rounded-md px-2 py-1.5 text-sm text-primary hover:bg-secondary"
                >
                  {area === "admin" ? "Student view" : "Admin panel"}
                </Link>
              )}
              <SignOutButton />
            </div>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
