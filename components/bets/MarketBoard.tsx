"use client";

import { createElement, useState } from "react";
import Link from "next/link";
import {
  Bug,
  CircleHelp,
  Coffee,
  Flag,
  Mic,
  Moon,
  Trophy,
  Wifi,
  type LucideIcon,
} from "lucide-react";

import { projectedReturn, type BetSide } from "@/config/betting";
import { isTakingBets, marketStatus, yesShare } from "@/lib/betting/market";
import type { getUserBets, MarketSummary } from "@/lib/db/queries/betting";
import type { SuggestionView } from "@/lib/db/queries/suggestions";
import { cn, formatDate } from "@/lib/utils";
import { EmptyNote } from "@/components/beaver/BeaverPage";
import { btn, card, chip } from "@/components/beaver/styles";

import { PlaceBetDialog } from "./PlaceBetDialog";
import { Suggestions } from "./Suggestions";

type Position = Awaited<ReturnType<typeof getUserBets>>[number];

type Tab = "open" | "mine" | "suggestions" | "settled";

const icons: [RegExp, LucideIcon][] = [
  [/food|pizza|coffee|snack|drink|boba|lunch|dinner|breakfast/i, Coffee],
  [/wi-?fi|internet|network|power/i, Wifi],
  [/break|bug|crash|demo|code|deploy/i, Bug],
  [/win|prize|first|team/i, Trophy],
  [/sleep|night|nap|am\b/i, Moon],
  [/speech|speaker|ceremony|judge|talk/i, Mic],
];
const iconFor = (question: string) =>
  icons.find(([words]) => words.test(question))?.[1] ?? CircleHelp;

export function MarketBoard({
  markets,
  positions,
  points,
  suggestions,
  canReview,
}: {
  markets: MarketSummary[];
  positions: Position[];
  points: number;
  /** Null hides the board until its tables exist. */
  suggestions: SuggestionView[] | null;
  canReview: boolean;
}) {
  const live = markets.filter((m) => m.status !== "resolved");
  const settled = markets.filter((m) => m.status === "resolved");
  const [tab, setTab] = useState<Tab>("open");
  const [betting, setBetting] = useState<{
    market: MarketSummary;
    side: BetSide;
  } | null>(null);

  const tabs: [id: Tab, label: string, count: number][] = [
    ["open", "Open markets", live.length],
    ["mine", "My positions", positions.length],
    ["settled", "Settled", settled.length],
  ];
  if (suggestions)
    tabs.splice(2, 0, ["suggestions", "Suggestions", suggestions.length]);
  const list = tab === "settled" ? settled : live;

  return (
    <section>
      <div
        role="group"
        aria-label="Show"
        className="border-bv-line mb-3 flex gap-5 overflow-x-auto border-b"
      >
        {tabs.map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "font-data focus-visible:outline-bv-link -mb-px h-11 border-b-2 text-xs font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2",
              tab === id
                ? "border-bv-blue text-bv-link"
                : "text-bv-muted hover:text-bv-text border-transparent",
            )}
          >
            {label} <span className="font-medium">{count}</span>
          </button>
        ))}
      </div>

      {tab === "mine" ? (
        <Positions positions={positions} markets={markets} />
      ) : tab === "suggestions" && suggestions ? (
        <Suggestions suggestions={suggestions} canReview={canReview} />
      ) : list.length === 0 ? (
        tab === "open" ? (
          <EmptyNote title="No markets are open">
            Organizers open new ones during the event. Check back soon.
          </EmptyNote>
        ) : (
          <EmptyNote title="Nothing settled yet">
            When an organizer calls a result, it shows up here.
          </EmptyNote>
        )
      ) : (
        <ul className="space-y-3">
          {list.map((m) => (
            <MarketRow
              key={m.id}
              market={m}
              onBet={(side) => setBetting({ market: m, side })}
            />
          ))}
        </ul>
      )}

      {betting && (
        <PlaceBetDialog
          market={betting.market}
          points={points}
          side={betting.side}
          onClose={() => setBetting(null)}
        />
      )}
    </section>
  );
}

function MarketRow({
  market: m,
  onBet,
}: {
  market: MarketSummary;
  onBet: (side: BetSide) => void;
}) {
  const open = isTakingBets(m);
  const yes = yesShare(m);
  const pool = m.yesPool + m.noPool;
  const status = marketStatus(m);
  const gain = (side: BetSide) =>
    projectedReturn(10, side, m.yesPool, m.noPool) - 10;

  return (
    <li
      className={cn(
        card,
        "border-bv-soft hover:border-bv-card relative grid grid-cols-1 gap-x-4 gap-y-4 p-4 transition-colors lg:grid-cols-[minmax(0,1fr)_300px_140px] lg:items-center",
      )}
    >
      <div className="flex min-w-0 gap-4">
        <span className="bg-bv-soft text-bv-deep grid size-[42px] shrink-0 place-items-center rounded-lg">
          {createElement(iconFor(m.question), {
            className: "size-5",
            "aria-hidden": true,
          })}
        </span>
        <div className="min-w-0">
          <h3 className="text-bv-text text-[17px] leading-snug font-medium">
            <Link
              href={`/bets/${m.id}`}
              className="focus-visible:after:outline-bv-link after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-hidden focus-visible:after:outline-2"
            >
              {m.question}
            </Link>
          </h3>
          <div className="font-data text-bv-muted mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className={chip(status.tone)}>{status.label}</span>
            {m.status !== "resolved" && (
              <span className="inline-flex items-center gap-1.5">
                <Flag className="size-3.5" aria-hidden />
                {m.closesAt ? `Closes ${formatDate(m.closesAt)}` : "Event end"}
              </span>
            )}
            <span>
              {m.betCount} {m.betCount === 1 ? "bet" : "bets"}
            </span>
          </div>
          {open && (
            <p className="font-data text-bv-muted mt-2 text-xs">
              {pool === 0
                ? "Be the first to bet"
                : `10 pts wins ${gain("yes")} on YES, ${gain("no")} on NO`}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="shrink-0">
          <p className="font-data text-bv-text text-lg leading-tight font-bold">
            {pool} pts
          </p>
          <p className="font-data text-bv-muted text-[11px]">total pool</p>
        </div>
        <OddsBar yes={yes} empty={pool === 0} />
        <div className="shrink-0 text-right">
          <p className="font-data text-bv-link text-2xl leading-tight font-bold">
            {pool === 0 ? "–" : `${Math.max(yes, 100 - yes)}%`}
          </p>
          <p className="font-data text-bv-muted text-[11px]">
            {pool === 0
              ? "no bets"
              : yes === 50
                ? "tied"
                : `${yes > 50 ? "YES" : "NO"} leads`}
          </p>
        </div>
      </div>

      {open && (
        <div className="relative z-10 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onBet("yes")}
            className={btn("primary", "md", "px-3")}
          >
            YES
          </button>
          <button
            type="button"
            onClick={() => onBet("no")}
            className={btn("ghost", "md", "text-bv-text px-3")}
          >
            NO
          </button>
        </div>
      )}
    </li>
  );
}

/** YES in blue, NO in red, with a gap so the split reads without color. */
export function OddsBar({
  yes,
  empty,
  className,
}: {
  yes: number;
  empty?: boolean;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={empty ? "No bets yet" : `${yes}% YES, ${100 - yes}% NO`}
      className={cn(
        "flex h-2 min-w-12 flex-1 gap-0.5 overflow-hidden rounded-full",
        className,
      )}
    >
      {empty ? (
        <span className="bg-bv-line flex-1" />
      ) : (
        <>
          {yes > 0 && (
            <span
              className="bg-bv-blue transition-[width] duration-500"
              style={{ width: `${yes}%` }}
            />
          )}
          {yes < 100 && <span className="bg-bv-red flex-1" />}
        </>
      )}
    </div>
  );
}

function Positions({
  positions,
  markets,
}: {
  positions: Position[];
  markets: MarketSummary[];
}) {
  if (!positions.length)
    return (
      <EmptyNote title="No bets yet">
        Pick YES or NO on an open market and your bet shows up here.
      </EmptyNote>
    );

  const open = positions.filter((p) => p.payout === null);
  const done = positions.filter((p) => p.payout !== null);
  const net = done.reduce((n, p) => n + p.payout! - p.amount, 0);

  return (
    <div className="space-y-4">
      <p className="text-bv-muted text-[15px]">
        {open.reduce((n, p) => n + p.amount, 0)} pts in play
        {done.length > 0 && (
          <>
            , {net >= 0 ? "up" : "down"} {Math.abs(net)} pts on settled bets
          </>
        )}
      </p>
      <ul className={cn(card, "divide-bv-line divide-y")}>
        {[...open, ...done].map((p) => {
          const market = markets.find((m) => m.id === p.marketId);
          const sidePool = market
            ? p.side === "yes"
              ? market.yesPool
              : market.noPool
            : 0;
          // What it would pay if this side won right now
          const could =
            market && sidePool
              ? Math.floor(
                  (p.amount * (market.yesPool + market.noPool)) / sidePool,
                )
              : p.amount;
          return (
            <li key={p.id} className="flex items-center gap-4 px-4 py-3.5">
              <span
                className={chip(
                  p.side === "yes" ? "soft" : "bad",
                  "w-11 justify-center font-bold",
                )}
              >
                {p.side.toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/bets/${p.marketId}`}
                  className="text-bv-text font-medium hover:underline"
                >
                  {p.question}
                </Link>
                <p className="font-data text-bv-muted text-xs">
                  {p.amount} pts bet {formatDate(p.createdAt)}
                </p>
              </div>
              <p className="font-data text-bv-muted shrink-0 text-right text-xs">
                {p.payout === null ? (
                  <>
                    Pays about
                    <span className="text-bv-text block text-sm font-bold">
                      {could} pts
                    </span>
                  </>
                ) : p.outcome === "refund" ? (
                  <>
                    Refunded
                    <span className="text-bv-text block text-sm font-bold">
                      {p.payout} pts
                    </span>
                  </>
                ) : p.payout > 0 ? (
                  <>
                    Won
                    <span className="text-bv-ok-ink block text-sm font-bold">
                      +{p.payout - p.amount} pts
                    </span>
                  </>
                ) : (
                  <>
                    Lost
                    <span className="text-bv-bad-ink block text-sm font-bold">
                      -{p.amount} pts
                    </span>
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
