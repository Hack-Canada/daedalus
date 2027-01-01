"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { LogOut, WifiOff } from "lucide-react";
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
  place,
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
  /** Where this person should be sitting, for judges and timekeepers. */
  place?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  // Judges and timekeepers get their own look. See app/judging/floor.css.
  const floor = path.startsWith("/judging/judge") || path.startsWith("/judging/volunteer");
  const stacked = floor && links.length > 0;
  const nav = (
    <nav className={cn("flex min-w-0 flex-1 gap-1 overflow-x-auto", stacked && "max-md:gap-0")} aria-label="Judging">
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          aria-current={path === link.href ? "page" : undefined}
          className={cn(
            "flex h-14 items-center border-b-2 border-transparent px-1 text-sm min-[420px]:px-2 sm:px-2.5 font-medium whitespace-nowrap text-textMuted hover:text-textPrimary",
            floor && "border-b-4 pt-1 text-base sm:px-3 max-md:h-12 max-md:flex-1 max-md:justify-center",
            path === link.href && "border-primary text-textPrimary",
          )}
        >
          {link.label}
        </a>
      ))}
    </nav>
  );
  return (
    <LiveProvider live={live}>
      <header data-floor={floor || undefined} className={cn("top-0 z-30 border-border bg-surface print:hidden", stacked ? "md:sticky md:border-b" : "sticky border-b")}>
        <div className={cn("flex h-14 items-center gap-1 px-2 sm:px-5", floor && "px-3", stacked && "max-md:h-auto max-md:min-h-14 max-md:py-1")}>
          {/* A full page load, so /judging re-checks where this person belongs. */}
          <a href={home} className="mr-1 shrink-0 rounded-full sm:mr-2" aria-label="Judging home">
            <Image src="/logo-circle.png" alt="" width={32} height={32} className="size-8" />
          </a>
          {floor ? <div className="min-w-0 leading-tight max-md:flex-1 max-md:basis-0 md:mr-2 lg:mr-6">{place}</div> : null}
          {stacked ? <div className="flex-1 max-md:hidden">{nav}</div> : floor ? null : nav}
          {floor && !stacked ? <span className="flex-1 max-md:hidden" /> : null}
          {viewer.rehearsal ? <RehearsalClock /> : null}
          <ThemeToggle className={floor ? "size-11" : "size-10"} />
          {onLeave || viewer.userId ? (
            <button
              type="button"
              onClick={onLeave ?? (() => signOut({ callbackUrl: "/judging/enter" }))}
              className={cn("grid h-10 min-w-10 place-items-center rounded-lg px-2 text-sm whitespace-nowrap text-textMuted hover:text-textPrimary", floor && "h-11 min-w-11")}
            >
              <LogOut className={cn("size-4", floor ? "lg:hidden" : "sm:hidden")} aria-hidden />
              <span className={floor ? "max-lg:sr-only" : "max-sm:sr-only"}>Sign out</span>
            </button>
          ) : null}
        </div>
      </header>
      {/* On a phone the room scrolls away and the pages stay. */}
      {stacked ? <div className="sticky top-0 z-30 border-b border-border bg-surface md:hidden print:hidden">{nav}</div> : null}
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
          <StaleBar floor={floor && (path.startsWith("/judging/judge") ? "Scores are kept on this device." : "You can’t start or end demos.")} />
          <main className={cn("flex-1", floor && "[--notice:0rem] [[data-stale]+&]:[--notice:3rem]", className)}>{children}</main>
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
      <span className="max-lg:sr-only">Rehearsal </span>
      <span aria-hidden className="min-[420px]:hidden" suppressHydrationWarning>{formatTime(now).split(" ")[0]}</span>
      <span className="max-[420px]:sr-only" suppressHydrationWarning>{formatTime(now)}</span>
    </a>
  );
}

/** On the floor it says what still works. */
export function StaleBar({ floor }: { floor?: string | false }) {
  const stale = useStale();
  return (
    <div role="status" data-stale={stale || undefined}>
      {stale ? (
        <p className={floor ? "flex items-center justify-center gap-2 bg-primary px-3 py-3 font-bold max-[380px]:text-sm text-onPrimary" : "bg-goldSoft px-4 py-2 text-center text-sm font-medium text-goldInk"}>
          {floor ? <WifiOff aria-hidden className="size-5 shrink-0 max-[359px]:hidden" /> : null}
          <span>{floor ? "Offline." : "No connection."} {floor || "Times may have changed."}</span>
        </p>
      ) : null}
    </div>
  );
}
