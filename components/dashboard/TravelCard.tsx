import Link from "next/link";
import { Plane } from "lucide-react";

import { cn } from "@/lib/utils";
import { DECISION_LABEL, type TravelDecision } from "@/lib/travel-reimbursement";

const COPY: Record<TravelDecision, string> = {
  approved: "Your amount and the terms are on the travel page. This decision is final.",
  rejected: "This decision is final. You are still welcome to attend.",
  pending: "No decision yet. Check the travel page for updates.",
};

type Props = {
  decision: TravelDecision;
  from: { city: string; area: string } | null;
  newTab?: boolean;
  className?: string;
};

export function TravelCard({ decision, from, newTab, className }: Props) {
  const ink = decision === "approved";
  const muted = ink ? "text-white/60" : "text-textMuted";

  return (
    <div
      className={cn(
        "relative flex h-full min-h-[220px] flex-col overflow-hidden rounded-2xl shadow-card",
        ink ? "bg-ink text-white ring-1 ring-white/10" : "border border-border bg-surface text-textPrimary",
        className,
      )}
    >
      {ink && (
        <div className="absolute -top-20 -right-12 size-48 rounded-full bg-primary/45 blur-3xl" aria-hidden />
      )}

      <div className="relative flex items-center justify-between gap-3 px-6 pt-5">
        <h2 className="text-lg font-bold">Travel</h2>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-bold",
            decision === "approved" && "bg-gold text-ink",
            decision === "rejected" && "bg-backgroundMuted text-textSecondary",
            decision === "pending" && "bg-sky text-primary",
          )}
        >
          {DECISION_LABEL[decision]}
        </span>
      </div>

      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3 px-6 pt-5 pb-5">
        <div className="min-w-0">
          <p className={cn("text-xs", muted)}>From</p>
          <p className="mt-0.5 truncate text-lg leading-tight font-bold" title={from?.city}>
            {from?.city ?? "Your city"}
          </p>
          {from?.area && <p className={cn("truncate text-xs", muted)}>{from.area}</p>}
        </div>
        <Plane className={cn("mt-5 size-4", ink ? "text-gold" : "text-textMuted")} aria-hidden />
        <div className="min-w-0 text-right">
          <p className={cn("text-xs", muted)}>To</p>
          <p className="mt-0.5 truncate text-lg leading-tight font-bold">Toronto</p>
          <p className={cn("truncate text-xs", muted)}>Ontario, Canada</p>
        </div>
      </div>

      <div className="relative" aria-hidden>
        <div className="absolute top-1/2 -left-2.5 size-5 -translate-y-1/2 rounded-full bg-background" />
        <div className="absolute top-1/2 -right-2.5 size-5 -translate-y-1/2 rounded-full bg-background" />
        <div className={cn("mx-5 border-t border-dashed", ink ? "border-white/25" : "border-border")} />
      </div>

      <div className="relative mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 pt-4 pb-5">
        <p className={cn("max-w-xs text-sm leading-snug", ink ? "text-white/75" : "text-textSecondary")}>
          {COPY[decision]}
        </p>
        <Link
          href="/travel"
          {...(newTab && { target: "_blank", rel: "noreferrer" })}
          className={cn(
            "inline-flex shrink-0 items-center rounded-full px-4 py-2 text-sm font-bold transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none",
            ink ? "bg-white text-ink hover:bg-white/85" : "border border-border hover:bg-backgroundMuted",
          )}
        >
          Open travel page
          {newTab && <span className="sr-only"> (opens in a new tab)</span>}
        </Link>
      </div>
    </div>
  );
}
