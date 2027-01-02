import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import { Check, Plane } from "lucide-react";

import { eventDatesLabel } from "@/config/site";
import { getTravelSummary } from "@/lib/db/queries/travel";
import { getPhaseState } from "@/lib/phase";
import { cn } from "@/lib/utils";
import { TRAVEL_RULES, type TravelDecision } from "@/lib/travel-reimbursement";
import PageWrapper from "@/components/PageWrapper";
import { TravelClaimForm } from "@/components/travel/TravelClaimForm";

export const metadata: Metadata = { title: "Travel reimbursement" };

const STEPS = [
  { title: "Book and pay", text: "Book your own travel and keep every receipt." },
  { title: "Attend to the end", text: "Check in, stay through the final day, and submit your project. Demo it." },
  { title: "Claim", text: "Submit your expenses on this page after the event." },
];

const SUMMARY: Record<TravelDecision, string> = {
  approved: "Approved. This decision is final.",
  rejected:
    "Your request was not approved. This decision is final. You're still welcome to attend, and any travel you book is at your own cost.",
  pending: "Your request has not been decided yet.",
};

function stepFor(phase: string) {
  if (phase === "post-event") return 2;
  if (phase === "during-event") return 1;
  return 0;
}

type From = { city: string; area: string } | null;

function BoardingPass({ name, from, amount }: { name: string; from: From; amount: number }) {
  return (
    <div className="relative w-full overflow-hidden rounded-3xl bg-ink text-white shadow-float ring-1 ring-white/10">
      <div className="absolute -top-24 -right-16 size-64 rounded-full bg-primary/50 blur-3xl" aria-hidden />
      <div className="absolute -bottom-24 -left-16 size-56 rounded-full bg-gold/25 blur-3xl" aria-hidden />

      <div className="relative flex items-center justify-between px-6 pt-6 md:px-8">
        <div className="flex items-center gap-2.5">
          <Image src="/logo-circle.png" alt="" width={32} height={32} className="size-8 rounded-full" />
          <p className="text-sm leading-tight font-bold">
            Hack Canada
            <span className="block text-xs font-normal text-white/60">Travel reimbursement</span>
          </p>
        </div>
        <span className="rounded-full bg-gold px-3 py-1 text-xs font-bold text-ink">Approved</span>
      </div>

      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-4 px-6 pt-9 pb-7 md:px-8">
        <div className="min-w-0">
          <p className="text-xs text-white/60">From</p>
          <p className="mt-1 truncate text-xl font-bold tracking-tight" title={from?.city}>
            {from?.city ?? "Your city"}
          </p>
          {from?.area && <p className="truncate text-xs text-white/60">{from.area}</p>}
        </div>
        <Plane className="mt-6 size-5 text-gold" aria-hidden />
        <div className="min-w-0 text-right">
          <p className="text-xs text-white/60">To</p>
          <p className="mt-1 truncate text-xl font-bold tracking-tight">Toronto</p>
          <p className="truncate text-xs text-white/60">Ontario, Canada</p>
        </div>
      </div>

      <div className="relative">
        <div className="absolute top-1/2 -left-3 size-6 -translate-y-1/2 rounded-full bg-background" aria-hidden />
        <div className="absolute top-1/2 -right-3 size-6 -translate-y-1/2 rounded-full bg-background" aria-hidden />
        <div className="mx-6 border-t border-dashed border-white/25 md:mx-8" />
      </div>

      <div className="relative px-6 pt-7 pb-6 md:px-8">
        <p className="text-sm text-white/70">Up to</p>
        <p className="mt-1 flex items-baseline gap-2">
          <span className="font-display text-7xl leading-none tabular-nums md:text-8xl">
            ${amount.toLocaleString("en-CA")}
          </span>
          <span className="text-lg font-medium text-white/70">CAD</span>
        </p>
        <div className="mt-7 flex justify-between gap-4 text-sm">
          <p className="min-w-0">
            <span className="block text-xs text-white/60">Passenger</span>
            <span className="block truncate font-medium">{name}</span>
          </p>
          <p className="text-right">
            <span className="block text-xs text-white/60">Event</span>
            <span className="block font-medium whitespace-nowrap">{eventDatesLabel}</span>
          </p>
        </div>
      </div>
    </div>
  );
}

export default async function TravelPage() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/");

  const [travel, phase] = await Promise.all([
    getTravelSummary(user.id),
    getPhaseState(),
  ]);
  if (!travel) redirect("/");

  const approved = travel.decision === "approved" && travel.approvedAmount != null;
  const current = stepFor(phase.phase);
  const claimsOpen = approved && phase.phase === "post-event";
  const sectionStart = TRAVEL_RULES.map((_, index) =>
    TRAVEL_RULES.slice(0, index).reduce((sum, section) => sum + section.clauses.length, 0),
  );

  return (
    <PageWrapper>
      <div className="flex flex-col gap-10 md:gap-14">
        <header className="space-y-1.5">
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            Travel reimbursement
          </h1>
          <p className="max-w-xl text-[15px] leading-relaxed text-textSecondary">
            {travel.decision === "approved" && travel.approvedAmount == null
              ? "Approved. Your amount will appear here once it is posted."
              : SUMMARY[travel.decision]}
          </p>
          {travel.decision === "rejected" && (
            <p className="text-sm text-textMuted">
              Questions?{" "}
              <a href="mailto:hi@hackcanada.org" className="text-primary underline-offset-4 hover:underline">
                hi@hackcanada.org
              </a>
            </p>
          )}
        </header>

        {approved && (
          <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-10">
            <BoardingPass
              name={user.name || "Hacker"}
              from={travel.from}
              amount={travel.approvedAmount!}
            />

            <div className="lg:pt-2">
              <h2 className="font-display text-3xl leading-none text-textPrimary">How it works</h2>
              <ol className="mt-6 space-y-6">
                {STEPS.map((step, index) => {
                  const done = index < current;
                  const active = index === current;
                  return (
                    <li key={step.title} className="flex gap-4">
                      <span
                        className={cn(
                          "grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold",
                          active && "bg-brand text-white shadow-card",
                          done && "bg-mint text-success",
                          !active && !done && "border border-border bg-surface text-textMuted",
                        )}
                        aria-hidden
                      >
                        {done ? <Check className="size-4" strokeWidth={3} /> : index + 1}
                      </span>
                      <div className="pt-1.5">
                        <p className={cn("font-bold", active ? "text-textPrimary" : "text-textSecondary")}>
                          {step.title}
                          {active && <span className="sr-only"> (current step)</span>}
                        </p>
                        <p className="mt-0.5 max-w-md text-sm leading-relaxed text-textSecondary">{step.text}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        )}

        {claimsOpen && (
          <section className="max-w-2xl">
            <TravelClaimForm
              approvedAmount={travel.approvedAmount!}
              initial={
                travel.claimSubmittedAt && travel.claimAmount != null && travel.claimOrigin
                  ? {
                      spent: travel.claimAmount,
                      gas: travel.claimGas ?? 0,
                      origin: travel.claimOrigin,
                    }
                  : null
              }
            />
          </section>
        )}

        {travel.decision !== "rejected" && (
        <section aria-labelledby="terms" className="border-t border-border pt-10">
          <div className="grid grid-cols-1 gap-x-10 gap-y-2 lg:grid-cols-[220px_1fr]">
            <div>
              <h2 id="terms" className="font-display text-3xl leading-none text-textPrimary">
                Terms
              </h2>
              <p className="mt-2 text-sm text-textMuted">
                Questions?{" "}
                <a
                  href="mailto:hi@hackcanada.org"
                  className="text-primary underline-offset-4 hover:underline"
                >
                  hi@hackcanada.org
                </a>
              </p>
            </div>

            <div className="max-w-3xl divide-y divide-border">
              {TRAVEL_RULES.map((section, sectionIndex) => (
                <div key={section.title} className="py-6 first:pt-4 lg:first:pt-0">
                  <h3 className="font-bold text-textPrimary">{section.title}</h3>
                  <ol className="mt-3 space-y-2.5">
                    {section.clauses.map((text, index) => (
                      <li key={text} className="flex gap-3 text-[15px] leading-relaxed text-textSecondary">
                        <span className="w-6 shrink-0 text-right text-sm leading-relaxed font-medium text-textMuted tabular-nums">
                          {sectionStart[sectionIndex] + index + 1}.
                        </span>
                        <span className="max-w-[68ch]">{text}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        </section>
        )}
      </div>
    </PageWrapper>
  );
}
