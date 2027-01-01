"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Star } from "lucide-react";

import { isBeaverPath } from "@/config/navigation";
import { useHackathonPhase } from "@/hooks/useHackathonPhase";
import { cn } from "@/lib/utils";

type Props = {
  points: number;
  compact?: boolean;
  className?: string;
};

// The dashboard layout doesn't re-render on client navigation, so the pill refetches the
// balance on every route change to pick up redemptions, bets and organizer adjustments.
export const PointsPill = ({ points: initial, compact, className }: Props) => {
  const pathname = usePathname();
  const { isEventActive } = useHackathonPhase();
  // A fetched balance only counts while the server value it was fetched over is still current.
  const [fetched, setFetched] = useState<{ over: number; value: number }>();
  const points = fetched?.over === initial ? fetched.value : initial;

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/points/me", { cache: "no-store", signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (typeof data?.points === "number")
          setFetched({ over: initial, value: data.points });
      })
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch per route, not per render
  }, [pathname]);

  const pillClass = cn(
    "border-border bg-surface shadow-card flex items-center gap-2 rounded-xl border py-1.5 pr-4 pl-1.5 transition-colors hover:border-primary/40",
    compact && "py-1 pr-3 pl-1",
    className,
  );

  const body = (
    <>
      <span className="bg-brandSoft text-brand grid size-7 place-items-center rounded-full">
        <Star className="size-3.5" strokeWidth={2.25} />
      </span>
      <span className="flex flex-col leading-none">
        {!compact && (
          <span className="text-textMuted text-[10px]">Your points</span>
        )}
        <span className="text-textPrimary text-sm font-bold tabular-nums">
          {points.toLocaleString()} pts
        </span>
      </span>
    </>
  );

  if (!isEventActive) {
    return <div className={pillClass}>{body}</div>;
  }

  return (
    <Link href="/shops" className={pillClass}>
      {body}
    </Link>
  );
};

/** The balance above desktop pages. Beaver Games pages show it in their own header. */
export const DesktopPoints = ({ points }: { points: number }) => {
  const pathname = usePathname();
  if (isBeaverPath(pathname)) return null;
  return (
    <div className="mx-auto hidden max-w-[1180px] items-center justify-end px-10 pt-6 lg:flex">
      <PointsPill points={points} />
    </div>
  );
};
