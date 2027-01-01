import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { isTakingBets, marketStatus, yesShare } from "@/lib/betting/market";
import { loadBettor } from "@/lib/betting/page-guard";
import {
  getMarket,
  getMarketActivity,
  getUserBets,
} from "@/lib/db/queries/betting";
import { cn, formatDate, isOrganizer } from "@/lib/utils";
import { BeaverPage } from "@/components/beaver/BeaverPage";
import { card, chip, sectionLabel } from "@/components/beaver/styles";
import { HourlyBars } from "@/components/bets/HourlyBars";
import { MarketAdmin } from "@/components/bets/MarketAdmin";
import { OddsBar } from "@/components/bets/MarketBoard";
import { BetSlip } from "@/components/bets/PlaceBetDialog";
import { EmptyPage } from "@/components/EmptyPage";

export const metadata: Metadata = { title: "Market" };

export default async function MarketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user, userId, points, allowed } = await loadBettor();
  if (!allowed)
    return (
      <EmptyPage
        title="Prediction Market"
        message="Betting is only open to event participants."
      />
    );
  const data = await getMarket(id);
  if (!data) notFound();
  const { market, yesHolders, noHolders } = data;
  const [bets, activity] = await Promise.all([
    getUserBets(userId),
    getMarketActivity(id),
  ]);
  const mine = bets.filter((b) => b.marketId === id);
  const yes = yesShare(market);
  const pool = market.yesPool + market.noPool;
  const status = marketStatus(market);

  return (
    <BeaverPage
      crumb="CHAOS MARKET / LIVE"
      title={market.question}
      lede={market.description ?? undefined}
      points={points}
    >
      <Link
        href="/bets"
        className="font-data text-bv-link -my-2 inline-flex h-11 w-fit items-center gap-2 text-[13px] font-bold hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All markets
      </Link>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-5 max-lg:order-2">
          <section className={cn(card, "p-5")}>
            <div className="font-data text-bv-muted flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <span className={chip(status.tone)}>{status.label}</span>
              <span>{pool} pts in the pool</span>
              <span>
                {market.betCount} {market.betCount === 1 ? "bet" : "bets"}
              </span>
              {market.status !== "resolved" && market.closesAt && (
                <span>Closes {formatDate(market.closesAt)}</span>
              )}
            </div>
            <div className="mt-5 flex items-end justify-between">
              {(
                [
                  ["YES", yes, market.yesPool],
                  ["NO", 100 - yes, market.noPool],
                ] as const
              ).map(([label, share, points]) => (
                <div
                  key={label}
                  className={label === "NO" ? "text-right" : undefined}
                >
                  <p className="text-bv-text text-3xl leading-none font-bold tabular-nums">
                    {pool ? `${share}%` : "–"}
                  </p>
                  <p className="font-data text-bv-muted mt-1.5 text-xs">
                    {label}, {points} pts
                  </p>
                </div>
              ))}
            </div>
            <OddsBar yes={yes} empty={!pool} className="mt-3 h-3" />
          </section>

          <HourlyBars
            title="Odds shift, 24h"
            caption="Share of the pool on YES"
            points={activity.yesShare}
            unit="% YES"
            max={100}
            midline
            empty="Shows up after the first bet."
          />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Holders side="YES" rows={yesHolders} />
            <Holders side="NO" rows={noHolders} />
          </div>
        </div>

        <div className="space-y-5">
          {isTakingBets(market) ? (
            <section className={cn(card, "p-5")}>
              <h2 className="text-bv-text mb-4 text-lg font-semibold">
                What&apos;s your call?
              </h2>
              <BetSlip market={market} points={points} />
            </section>
          ) : (
            <p className={cn(card, "text-bv-muted p-5")}>
              {market.status !== "resolved"
                ? "Betting is closed. An organizer will settle this soon."
                : market.outcome === "refund"
                  ? "Everyone got their points back on this one."
                  : `This settled as ${market.outcome?.toUpperCase()}. Winners have been paid.`}
            </p>
          )}
          {mine.length > 0 && (
            <section className={cn(card, "p-5")}>
              <h2 className={sectionLabel}>Your bets here</h2>
              <ul className="divide-bv-line mt-2 divide-y">
                {mine.map((b) => (
                  <li
                    key={b.id}
                    className="flex justify-between py-2.5 text-sm"
                  >
                    <span className="text-bv-text">
                      {b.amount} pts on {b.side.toUpperCase()}
                    </span>
                    <span className="font-data text-bv-muted text-xs">
                      {b.payout === null
                        ? "In play"
                        : b.payout > 0
                          ? `${b.payout} pts back`
                          : "Lost"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {isOrganizer(user.role) && (
            <MarketAdmin marketId={market.id} status={market.status} />
          )}
        </div>
      </div>
    </BeaverPage>
  );
}

function Holders({
  side,
  rows,
}: {
  side: string;
  rows: { name: string | null; amount: number }[];
}) {
  return (
    <section className={cn(card, "p-5")}>
      <h2 className={sectionLabel}>Biggest on {side}</h2>
      {rows.length === 0 ? (
        <p className="text-bv-muted mt-2 text-sm">No bets on this side yet.</p>
      ) : (
        <ol className="divide-bv-line mt-2 divide-y">
          {rows.map((r, i) => (
            <li key={i} className="flex justify-between gap-3 py-2 text-sm">
              <span className="text-bv-text truncate">
                {r.name ?? "Hacker"}
              </span>
              <span className="font-data text-bv-text shrink-0 font-bold">
                {r.amount} pts
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
