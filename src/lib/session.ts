import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { HttpError } from "@/lib/utils/http";

/**
 * Data Access Layer for identity. Every page, Server Action and Route Handler
 * authorises itself through these helpers; the proxy only does optimistic redirects.
 */
export type AppUser = {
  id: string;
  name: string;
  email: string;
  role: "STUDENT" | "ADMIN";
};

export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user as typeof session.user & { role?: string; isActive?: boolean };
  if (u.isActive === false) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role === "ADMIN" ? "ADMIN" : "STUDENT" };
});

/** For pages and Server Actions: redirects when not signed in. */
export async function requireUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<AppUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/dashboard");
  return user;
}

/** For Route Handlers: throws 401/403 instead of redirecting. */
export async function apiUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Please sign in.");
  return user;
}

export async function apiAdmin(): Promise<AppUser> {
  const user = await apiUser();
  if (user.role !== "ADMIN") throw new HttpError(403, "Administrator access required.");
  return user;
}
