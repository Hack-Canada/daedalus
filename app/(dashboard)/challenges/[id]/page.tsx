import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import { ArrowLeft, Check } from "lucide-react";

import {
  EVIDENCE_LABELS,
  EVIDENCE_MAX_FILES,
  EVIDENCE_MAX_MB,
} from "@/config/evidence";
import { spotsText, statusChip } from "@/lib/challenges/status";
import { getChallengesFor } from "@/lib/db/queries/challenges";
import { getUserPoints } from "@/lib/db/queries/points";
import { requireDuringEvent } from "@/lib/phase";
import { cn } from "@/lib/utils";
import { card, chip, sectionLabel } from "@/components/beaver/styles";
import { StartButton } from "@/components/challenges/ChallengeList";
import { ClaimCode } from "@/components/challenges/ClaimCode";
import { EvidenceReceipt } from "@/components/challenges/EvidenceReceipt";
import { EvidenceUpload } from "@/components/challenges/EvidenceUpload";

export const metadata: Metadata = { title: "Challenge" };

export default async function ChallengePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in");
  await requireDuringEvent();
  if (user.role === "unassigned") redirect("/challenges");

  const [list, points] = await Promise.all([
    getChallengesFor(user.id),
    getUserPoints(user.id),
  ]);
  const c = list.find((x) => x.id === id);
  if (!c) notFound();

  const state = statusChip[c.status];
  const rules = c.takesEvidence
    ? [
        `Photo or video (${EVIDENCE_LABELS.join(", ")})`,
        `Up to ${EVIDENCE_MAX_FILES} files, ${EVIDENCE_MAX_MB} MB each`,
        c.submissionInstructions,
        "Taken this weekend. No stock images.",
      ]
    : [c.submissionInstructions];

  return (
    <div className="beaver bg-bv-page min-h-[calc(100dvh-4rem)] lg:min-h-dvh">
      <header className="border-bv-line border-b">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/challenges"
            className="font-data text-bv-link inline-flex h-11 items-center gap-2 text-[13px] font-bold hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Challenges
          </Link>
          <span
            className={chip(
              "soft",
              "px-3.5 py-2 text-[13px] font-bold max-lg:hidden",
            )}
          >
            {points} pts
          </span>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1280px] grid-cols-1 items-start gap-6 px-4 py-6 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:px-8">
        <section>
          <div className="flex flex-wrap gap-2">
            <span className={chip("soft", "font-bold")}>
              TASK {String(c.task).padStart(2, "0")}
            </span>
            <span className={chip("blue", "font-bold")}>{c.points} pts</span>
            <span className={chip("gray")}>{spotsText(c.left)}</span>
            {state && <span className={chip(state.tone)}>{state.text}</span>}
          </div>
          <h1 className="text-bv-text mt-5 text-[28px] leading-tight font-bold">
            {c.name}
          </h1>
          <p className="text-bv-muted mt-4 max-w-[65ch] text-[15px] leading-relaxed whitespace-pre-line">
            {c.instructions || c.shortDescription}
          </p>

          <div className={cn(card, "mt-6 p-4")}>
            <h2 className={sectionLabel}>
              {c.takesEvidence ? "Rules" : "How it's checked"}
            </h2>
            <ul className="text-bv-text marker:text-bv-blue mt-2.5 list-disc space-y-1.5 pl-5 text-[15px]">
              {rules.filter(Boolean).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>
          {c.hints.length > 0 && (
            <details className={cn(card, "mt-3 p-4")}>
              <summary className={cn(sectionLabel, "py-1")}>
                {c.hints.length === 1
                  ? "Show the hint"
                  : `Show ${c.hints.length} hints`}
              </summary>
              <ul className="text-bv-text mt-2.5 list-disc space-y-1.5 pl-5 text-[15px]">
                {c.hints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className={cn(card, "rounded-2xl p-5")}>
          <Panel challenge={c} userId={user.id} />
        </section>
      </div>
    </div>
  );
}

function Panel({
  challenge: c,
  userId,
}: {
  challenge: Awaited<ReturnType<typeof getChallengesFor>>[number];
  userId: string;
}) {
  const heading = (title: string, body?: string) => (
    <div className="mb-4">
      <h2 className="text-bv-text text-xl font-semibold">{title}</h2>
      {body && <p className="text-bv-muted mt-1 text-sm">{body}</p>}
    </div>
  );

  switch (c.status) {
    case "completed":
      return (
        <div className="flex flex-col items-center py-8 text-center">
          <span className="bg-bv-ok text-bv-ok-ink grid size-[74px] place-items-center rounded-full">
            <Check className="size-9" strokeWidth={3} aria-hidden />
          </span>
          <h2 className="text-bv-text mt-5 text-2xl font-bold">
            Challenge done
          </h2>
          <p className="text-bv-muted mt-1 text-sm">
            You earned {c.points} points for this one.
          </p>
        </div>
      );
    case "approved":
      return (
        <>
          {heading(
            "Claim your points",
            "Your evidence is approved. Find a volunteer to scan this.",
          )}
          <ClaimCode challenge={c} userId={userId} />
        </>
      );
    case "in_review":
      return (
        c.evidence && (
          <EvidenceReceipt
            evidence={c.evidence}
            task={c.task}
            points={c.points}
          />
        )
      );
    case "not_started":
      return (
        <>
          {heading(
            "Ready to go?",
            c.takesEvidence
              ? "Start the challenge, then upload a photo or video as proof."
              : c.qrCode
                ? "Start the challenge to get your code. A volunteer scans it when you're done."
                : "Start the challenge, then follow the steps on this page.",
          )}
          <StartButton challengeId={c.id} size="md" />
        </>
      );
    case "in_progress":
    case "sent_back":
      if (c.takesEvidence)
        return (
          <>
            {heading("Drop your proof")}
            {c.status === "sent_back" && (
              <p
                role="alert"
                className="bg-bv-bad text-bv-bad-ink mb-4 rounded-xl px-4 py-3 text-sm"
              >
                <span className="font-semibold">
                  A volunteer sent this back.
                </span>{" "}
                {c.evidence?.note}
              </p>
            )}
            <EvidenceUpload challengeId={c.id} />
          </>
        );
      if (c.qrCode)
        return (
          <>
            {heading(
              "Show this to a volunteer",
              "Do the challenge first, with them watching.",
            )}
            <ClaimCode challenge={c} userId={userId} />
          </>
        );
      return heading("You're on it", c.submissionInstructions);
    default:
      return heading(
        c.status === "full"
          ? "All spots are taken"
          : "This challenge isn't open",
        "Pick another one from the list.",
      );
  }
}
