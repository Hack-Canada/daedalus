"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const tabs = [
  { href: "/bets", label: "Bets" },
  { href: "/bets/games", label: "Mini games" },
  { href: "/bets/leaderboard", label: "Leaderboard" },
];

export function BetsTabs() {
  const pathname = usePathname();
  const current =
    tabs.find((t) => t.href !== "/bets" && pathname.startsWith(t.href))?.href ??
    (/^\/bets\/(cups|timber)/.test(pathname) ? "/bets/games" : undefined) ??
    "/bets";
  return (
    <nav
      aria-label="Bet Points sections"
      className="border-border bg-surface shadow-card flex w-fit gap-1 rounded-xl border p-1"
    >
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={current === t.href ? "page" : undefined}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors",
            current === t.href
              ? "bg-ink dark:bg-primary text-white"
              : "text-textSecondary hover:text-textPrimary",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function BetsHeader({ title, lede }: { title: string; lede: string }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="space-y-1.5">
        <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
          {title}
        </h1>
        <p className="max-w-2xl text-[15px] leading-relaxed text-textSecondary">{lede}</p>
      </div>
      <BetsTabs />
    </div>
  );
}
