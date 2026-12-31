import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { auth, SESSION_COOKIE_NAME } from "@/auth";

import { safeCallbackUrl } from "@/lib/apply/callback";

const authPages = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/email-verification",
  "/reset-password",
  "/email-verification/new-code",
];

function nextWithPath(req: NextRequest) {
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-pathname", req.nextUrl.pathname);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

function staleSessionCookies(req: NextRequest) {
  return req.cookies
    .getAll()
    .map((cookie) => cookie.name)
    .filter(
      (name) =>
        name === SESSION_COOKIE_NAME ||
        name.startsWith(`${SESSION_COOKIE_NAME}.`),
    );
}

function finish(res: NextResponse, stale: string[]) {
  for (const name of stale) {
    res.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
    });
  }
  return res;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Operations verifies its own encrypted session and explicit allowlist.
  // Skip the normal DB-backed auth callback during a primary database outage.
  if (pathname === "/operations" || pathname.startsWith("/operations/")) {
    const response = nextWithPath(req);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  const session = await auth();
  if (
    session?.unavailable &&
    !pathname.startsWith("/schedule") &&
    !pathname.startsWith("/judging/display")
  )
    return new NextResponse("Reconnecting. Please retry shortly.", {
      status: 503,
      headers: { "Retry-After": "3" },
    });
  const stale = session ? [] : staleSessionCookies(req);

  // If the user is authenticated and trying to access an auth page, redirect to dashboard
  if (session && authPages.includes(pathname)) {
    const nextPath = safeCallbackUrl(
      req.nextUrl.searchParams.get("callbackUrl"),
    );
    return finish(NextResponse.redirect(new URL(nextPath, req.url)), stale);
  }

  // Allow access to profile pages without authentication
  if (pathname.startsWith("/profile/") && pathname !== "/profile/edit") {
    return finish(nextWithPath(req), stale);
  }

  // Schedule and team invite links are public. The invite page shows only
  // what the share card shows until the visitor signs in.
  if (pathname === "/schedule" || pathname.startsWith("/apply/teams/join/")) {
    return finish(nextWithPath(req), stale);
  }

  // Room screens are public. Sponsors use a code, and judges get their own
  // sign-in page. Each of these checks access for itself.
  if (
    pathname.startsWith("/judging/display") ||
    pathname === "/judging/sponsor" ||
    pathname === "/judging/enter" ||
    pathname === "/judging/rehearsal"
  ) {
    return finish(nextWithPath(req), stale);
  }
  if (!session && pathname.startsWith("/judging/judge")) {
    return finish(
      NextResponse.redirect(new URL("/judging/enter", req.url)),
      stale,
    );
  }

  // If the user is not authenticated and trying to access a protected route, redirect to login
  if (
    !session &&
    !authPages.includes(pathname) &&
    !pathname.startsWith("/reset-password/")
  ) {
    const signInUrl = new URL("/sign-in", req.url);
    signInUrl.searchParams.set("callbackUrl", pathname);
    return finish(NextResponse.redirect(signInUrl), stale);
  }

  // Otherwise, allow the request to continue
  return finish(nextWithPath(req), stale);
}

export const config = {
  matcher: [
    "/((?!static|favicon.ico|_next|.*\\..*|api|trpc|opengraph-image).*)",
    "/",
  ],
};
