"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import type { BetSide } from "@/config/betting";
import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import { cn } from "@/lib/utils";
import {
  BeaverDialogContent,
  Dialog,
  DialogTrigger,
} from "@/components/beaver/BeaverDialog";
import { btn, card, fieldLabel } from "@/components/beaver/styles";

import { MarketFields, readMarketFields } from "./MarketFields";

type Outcome = BetSide | "refund";
const OUTCOMES: Record<Outcome, { label: string; note: string }> = {
  yes: {
    label: "YES",
    note: "YES bets split the whole pool. This can't be undone.",
  },
  no: {
    label: "NO",
    note: "NO bets split the whole pool. This can't be undone.",
  },
  refund: {
    label: "Refund",
    note: "Every bet goes back to the hacker who placed it.",
  },
};

/** Organizer controls on a market: pause or reopen betting, then settle it. */
export function MarketAdmin({
  marketId,
  status,
}: {
  marketId: string;
  status: string;
}) {
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Outcome | null>(null);

  async function run(url: string, body: unknown, method?: "PATCH") {
    setBusy(true);
    try {
      toast.success((await postJson(url, body, method)).message);
      setPick(null);
      refreshPage();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  if (status === "resolved") return null;

  return (
    <section className={cn(card, "space-y-4 p-5")}>
      <div>
        <h2 className="text-bv-text text-lg font-semibold">
          Organizer controls
        </h2>
        <p className="text-bv-muted mt-0.5 text-sm">
          Pause betting when the answer gets close, then settle to pay the
          winners.
        </p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          run(
            "/api/bets/markets",
            { marketId, status: status === "open" ? "closed" : "open" },
            "PATCH",
          )
        }
        className={btn("soft", "md", "w-full")}
      >
        {status === "open" ? "Pause betting" : "Reopen betting"}
      </button>
      <div className="space-y-2">
        <p className={fieldLabel}>What happened?</p>
        <div className="grid grid-cols-3 gap-2">
          {(["yes", "no", "refund"] as const).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={pick === o}
              onClick={() => setPick(o)}
              className={cn(
                btn("ghost", "md", "px-2"),
                pick === o && "border-bv-blue bg-bv-wash text-bv-text",
              )}
            >
              {OUTCOMES[o].label}
            </button>
          ))}
        </div>
        {pick && (
          <div className="space-y-3 pt-2">
            <p className="text-bv-text text-sm">{OUTCOMES[pick].note}</p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run("/api/bets/resolve", { marketId, outcome: pick })
              }
              className={btn("ink", "md", "w-full")}
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {pick === "refund"
                ? "Refund everyone"
                : `Settle as ${OUTCOMES[pick].label}`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/** Organizer button on the markets page to open a new yes or no question. */
export function OpenMarketButton() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = readMarketFields(e.currentTarget);
    setBusy(true);
    try {
      const { message } = await postJson("/api/bets/markets", fields);
      toast.success(message);
      setOpen(false);
      refreshPage();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={btn("ink", "sm")}>Open a market</DialogTrigger>
      <BeaverDialogContent
        title="Open a market"
        description="Ask a yes or no question hackers can bet on."
      >
        <form onSubmit={submit} className="space-y-4">
          <MarketFields withClose />
          <button disabled={busy} className={btn("primary", "md", "w-full")}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Open market
          </button>
        </form>
      </BeaverDialogContent>
    </Dialog>
  );
}
