import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Optimistic redirect only: sends visitors without a session cookie to /login.
 * Real authorisation (valid session, admin role) happens in every page,
 * Server Action and Route Handler through src/lib/session.ts.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/practice-sets/:path*",
    "/examination/:path*",
    "/results/:path*",
    "/review/:path*",
    "/history/:path*",
    "/profile/:path*",
    "/admin/:path*",
  ],
};
