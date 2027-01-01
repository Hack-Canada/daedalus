"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  BET_MAX,
  BET_MIN,
  projectedReturn,
  type BetSide,
} from "@/config/betting";
import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import { yesShare } from "@/lib/betting/market";
import { cn } from "@/lib/utils";
import { BeaverDialogContent, Dialog } from "@/components/beaver/BeaverDialog";
import { btn, fieldLabel } from "@/components/beaver/styles";

type MarketPools = {
  id: string;
  question: string;
  yesPool: number;
  noPool: number;
};

const QUICK = [5, 10, 15, 25];

export function BetSlip({
  market,
  points,
  initialSide = "yes",
  onClose,
}: {
  market: MarketPools;
  points: number;
  initialSide?: BetSide;
  /** Set in the dialog: adds a Cancel button and closes once the bet is in. */
  onClose?: () => void;
}) {
  const max = Math.min(BET_MAX, points);
  const [side, setSide] = useState<BetSide>(initialSide);
  const [text, setText] = useState(
    String(Math.min(15, Math.max(max, BET_MIN))),
  );
  const [busy, setBusy] = useState(false);

  const amount = Number(text) || 0;
  const yes = yesShare(market);
  const problem =
    points < BET_MIN
      ? `You need at least ${BET_MIN} points to bet.`
      : amount > points
        ? `You have ${points} points.`
        : amount < BET_MIN || amount > BET_MAX
          ? `Bets are ${BET_MIN} to ${BET_MAX} points.`
          : null;
  const back = projectedReturn(amount, side, market.yesPool, market.noPool);
  const other = side === "yes" ? "NO" : "YES";

  async function place(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return;
    setBusy(true);
    try {
      await postJson("/api/bets/place", { marketId: market.id, side, amount });
      toast.success(`${amount} pts on ${side.toUpperCase()}. Good luck!`);
      onClose?.();
      refreshPage();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={place} className="space-y-4">
      <fieldset className="grid grid-cols-2 gap-2.5">
        <legend className="sr-only">Pick a side</legend>
        {(["yes", "no"] as const).map((s) => (
          <label
            key={s}
            className={cn(
              "font-data has-focus-visible:outline-bv-link flex h-12 cursor-pointer items-center justify-center rounded-xl border-2 text-[15px] font-bold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
              side !== s
                ? "bg-bv-gray text-bv-muted hover:text-bv-text border-transparent"
                : s === "yes"
                  ? "bg-bv-ok text-bv-ok-ink border-[#29b06b]"
                  : "border-bv-red bg-bv-bad text-bv-bad-ink",
            )}
          >
            <input
              type="radio"
              name={`side-${market.id}`}
              checked={side === s}
              onChange={() => setSide(s)}
              className="sr-only"
            />
            {s.toUpperCase()} {s === "yes" ? yes : 100 - yes}%
          </label>
        ))}
      </fieldset>

      <div>
        <label htmlFor={`stake-${market.id}`} className={fieldLabel}>
          Your bet
        </label>
        <div className="border-bv-soft bg-bv-wash focus-within:outline-bv-blue mt-1.5 flex h-12 items-center rounded-xl border pr-4 focus-within:outline-2">
          <input
            id={`stake-${market.id}`}
            inputMode="numeric"
            autoComplete="off"
            value={text}
            onChange={(e) =>
              setText(e.target.value.replace(/\D/g, "").slice(0, 3))
            }
            aria-describedby={`note-${market.id}`}
            className="text-bv-text h-full min-w-0 flex-1 bg-transparent pl-4 text-xl font-bold outline-hidden"
          />
          <span className="font-data text-bv-muted shrink-0 text-xs">
            of {points} available
          </span>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {[...QUICK.filter((n) => n < max), max].map((n, i, all) => {
            const isMax = i === all.length - 1;
            if (max < BET_MIN) return null;
            return (
              <button
                key={isMax ? "max" : n}
                type="button"
                aria-pressed={amount === n}
                onClick={() => setText(String(n))}
                className={cn(
                  "font-data focus-visible:outline-bv-link h-9 min-w-11 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-2",
                  amount === n
                    ? "bg-bv-blue text-white"
                    : "bg-bv-gray text-bv-muted hover:text-bv-text",
                )}
              >
                {isMax ? `Max ${n}` : n}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`note-${market.id}`}
        aria-live="polite"
        className="border-bv-line font-data space-y-1 rounded-xl border px-4 py-3 text-[13px]"
      >
        {problem ? (
          <p className="text-bv-bad-ink">{problem}</p>
        ) : (
          <>
            <p className="text-bv-ok-ink font-bold">
              If {side.toUpperCase()} wins, about +{back - amount} pts
            </p>
            <p className="text-bv-bad-ink">
              If {other} wins, -{amount} pts
            </p>
            <p className="text-bv-muted text-xs">
              The payout shifts as others bet.
            </p>
          </>
        )}
      </div>

      <div className={cn("grid gap-2.5", onClose && "grid-cols-2")}>
        {onClose && (
          <button type="button" onClick={onClose} className={btn("ghost")}>
            Cancel
          </button>
        )}
        <button disabled={busy || !!problem} className={btn("primary")}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Place bet
        </button>
      </div>
    </form>
  );
}

export function PlaceBetDialog({
  market,
  points,
  side,
  onClose,
}: {
  market: MarketPools;
  points: number;
  side: BetSide;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <BeaverDialogContent title={market.question}>
        <BetSlip
          market={market}
          points={points}
          initialSide={side}
          onClose={onClose}
        />
      </BeaverDialogContent>
    </Dialog>
  );
}
