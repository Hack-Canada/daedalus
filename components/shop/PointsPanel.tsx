"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Coins,
  ShoppingBag,
  Star,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { ActivityKind, ActivityRow } from "@/lib/points/activity";
import { cn, formatDate } from "@/lib/utils";
import { btn, card, sectionLabel } from "@/components/beaver/styles";

const icons: Record<ActivityKind, LucideIcon> = {
  challenge: Star,
  store: ShoppingBag,
  people: Users,
  wallet: Wallet,
  bet: TrendingUp,
  points: Coins,
};

/** Rows shown before "Show all". More would push the prizes off a phone screen. */
const LATEST = 3;

/** Balance, totals and every points change, at the top of the Store. */
export function PointsPanel({
  points,
  earned,
  spent,
  rows,
  tip,
}: {
  points: number;
  earned: number;
  spent: number;
  rows: ActivityRow[];
  tip?: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, LATEST);

  return (
    <section
      id="points"
      aria-label="Your points"
      className={cn(
        card,
        "grid grid-cols-1 overflow-hidden rounded-[20px] md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]",
      )}
    >
      <div className="bg-bv-soft flex flex-wrap items-end justify-between gap-x-4 gap-y-3 p-5 sm:p-6 md:flex-col md:items-start md:justify-start">
        <div>
          <h2 className="font-data text-bv-deep text-xs">Your points</h2>
          <p className="text-bv-text mt-1 text-5xl leading-none font-bold tabular-nums">
            {points.toLocaleString("en-CA")}
          </p>
          <p className="text-bv-text mt-3 text-[15px]">
            {earned.toLocaleString("en-CA")} earned,{" "}
            {spent.toLocaleString("en-CA")} spent
          </p>
        </div>
        <Link href="/challenges" className={btn("primary", "md", "md:order-1")}>
          Earn more
        </Link>
        {tip && (
          <p className="text-bv-deep w-full max-w-[44ch] text-sm">{tip}</p>
        )}
      </div>

      <div className="p-5 sm:px-6">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h3 className={sectionLabel}>Activity</h3>
          {rows.length > LATEST && (
            <button
              type="button"
              aria-expanded={all}
              aria-controls="points-activity"
              onClick={() => setAll(!all)}
              className={btn("soft", "sm")}
            >
              {all ? "Show less" : `Show all ${rows.length}`}
            </button>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="text-bv-muted mt-2 text-[15px]">
            Finish a challenge and your first points show up here.
          </p>
        ) : (
          <ul id="points-activity" className="divide-bv-line divide-y">
            {shown.map((row) => {
              const Icon = icons[row.kind];
              const up = row.points > 0;
              return (
                <li key={row.id} className="flex items-center gap-3.5 py-2.5">
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-lg",
                      up
                        ? "bg-bv-ok text-bv-ok-ink"
                        : "bg-bv-gray text-bv-muted",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-bv-text truncate text-[15px] font-medium">
                      {row.label}
                    </p>
                    <p className="font-data text-bv-muted text-xs">
                      {formatDate(row.createdAt)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "font-data font-bold",
                      up ? "text-bv-ok-ink" : "text-bv-text",
                    )}
                  >
                    {up ? "+" : ""}
                    {row.points}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
