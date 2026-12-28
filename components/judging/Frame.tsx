"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";

import { LiveProvider, useNow, useStale } from "@/lib/judging/client/snapshot";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import type { Viewer } from "@/lib/judging/page";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";

type Live = {
  offset: number;
  stale: boolean;
  gone: { status: number; message: string } | null;
};
export type NavLink = { href: string; label: string };

/** Header, live clock and connection state around every signed-in screen. */
export function Frame({
  viewer,
  live,
  links = [],
  home = "/judging",
  onLeave,
  className,
  children,
}: {
  viewer: Viewer;
  live: Live;
  links?: NavLink[];
  /** Where the logo and an ended session lead. */
  home?: string;
  /** Replaces the portal sign-out, for people who came in with a code. */
  onLeave?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  return (
    <LiveProvider live={live}>
      <header className="sticky top-0 z-30 border-b border-border bg-surface print:hidden">
        <div className="flex h-14 items-center gap-1 px-2 sm:px-5">
          {/* A full page load, so /judging re-checks where this person belongs. */}
          <a href={home} className="mr-1 shrink-0 sm:mr-2 rounded-full" aria-label="Judging home">
            <Image src="/logo-circle.png" alt="" width={32} height={32} className="size-8" />
          </a>
          <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto" aria-label="Judging">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-current={path === link.href ? "page" : undefined}
                className={cn(
                  "flex h-14 items-center border-b-2 border-transparent px-1 text-sm min-[420px]:px-2 sm:px-2.5 font-medium whitespace-nowrap text-textMuted hover:text-textPrimary",
                  path === link.href && "border-primary text-textPrimary",
                )}
              >
                {link.label}
              </a>
            ))}
          </nav>
          {viewer.rehearsal ? <RehearsalClock /> : null}
          <ThemeToggle className="size-10" />
          {onLeave || viewer.userId ? (
            <button
              type="button"
              onClick={onLeave ?? (() => signOut({ callbackUrl: "/judging/enter" }))}
              className="grid h-10 min-w-10 place-items-center rounded-lg px-2 text-sm whitespace-nowrap text-textMuted hover:text-textPrimary"
            >
              <LogOut className="size-4 sm:hidden" aria-hidden />
              <span className="max-sm:sr-only">Sign out</span>
            </button>
          ) : null}
        </div>
      </header>
      {live.gone ? (
        <main className="mx-auto w-full max-w-lg px-4 py-16">
          <h1 className="text-4xl text-textPrimary">
            {live.gone.status === 401 ? "Signed out" : "Access changed"}
          </h1>
          <p className="mt-2 mb-6">{live.gone.message}</p>
          <Button size="lg" onClick={() => window.location.assign(home)}>
            {live.gone.status === 401 ? "Sign in" : "Go to judging"}
          </Button>
        </main>
      ) : (
        <>
          <StaleBar />
          <main className={cn("flex-1", className)}>{children}</main>
        </>
      )}
    </LiveProvider>
  );
}

function RehearsalClock() {
  const now = useNow();
  return (
    <a
      href="/judging/rehearsal"
      className="px-1 text-sm whitespace-nowrap text-goldInk sm:px-2 tabular-nums hover:underline"
    >
      <span className="max-sm:sr-only">Rehearsal </span>
      <span aria-hidden className="min-[420px]:hidden" suppressHydrationWarning>{formatTime(now).split(" ")[0]}</span>
      <span className="max-[420px]:sr-only" suppressHydrationWarning>{formatTime(now)}</span>
    </a>
  );
}

export function StaleBar() {
  const stale = useStale();
  return (
    <div role="status">
      {stale ? (
        <p className="bg-goldSoft px-4 py-2 text-center text-sm font-medium text-goldInk">
          No connection. Times may have changed.
        </p>
      ) : null}
    </div>
  );
}
