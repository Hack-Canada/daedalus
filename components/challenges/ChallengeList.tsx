"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import {
  spotsText,
  statusChip,
  type ChallengeStatus,
} from "@/lib/challenges/status";
import type { ChallengeView } from "@/lib/db/queries/challenges";
import { cn } from "@/lib/utils";
import { EmptyNote } from "@/components/beaver/BeaverPage";
import { btn, chip } from "@/components/beaver/styles";

import { ClaimDialog } from "./ClaimCode";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// What needs the hacker's attention goes first
const ORDER: ChallengeStatus[] = [
  "approved",
  "sent_back",
  "in_progress",
  "not_started",
  "in_review",
  "full",
  "completed",
];

export function ChallengeList({
  challenges,
  userId,
}: {
  challenges: ChallengeView[];
  userId: string;
}) {
  const [tab, setTab] = useState<"todo" | "done">("todo");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<"task" | "high" | "low">("task");
  const [claiming, setClaiming] = useState<ChallengeView | null>(null);

  const categories = [
    ...new Set(challenges.map((c) => c.category.toLowerCase())),
  ];
  const shown = challenges
    .filter((c) => c.status !== "closed" && c.status !== "not_open")
    .filter((c) => (c.status === "completed") === (tab === "done"))
    .filter((c) => category === "all" || c.category.toLowerCase() === category)
    .sort((a, b) =>
      sort === "task"
        ? ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.task - b.task
        : sort === "high"
          ? b.points - a.points
          : a.points - b.points,
    );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-bv-muted text-[15px]">
          Complete missions to earn points for the shop.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Show"
            className="bg-bv-gray flex rounded-full p-1"
          >
            {(["todo", "done"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  "font-data focus-visible:outline-bv-link h-8 rounded-full px-4 text-xs font-bold transition-colors focus-visible:outline-2",
                  tab === t
                    ? "bg-bv-solid text-bv-on-solid"
                    : "text-bv-muted hover:text-bv-text",
                )}
              >
                {t === "todo" ? "To do" : "Done"}
              </button>
            ))}
          </div>
          {categories.length > 1 && (
            <Picker label="Category" value={category} onChange={setCategory}>
              <option value="all">All types</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {titleCase(c)}
                </option>
              ))}
            </Picker>
          )}
          <Picker
            label="Sort"
            value={sort}
            onChange={(v) => setSort(v as typeof sort)}
          >
            <option value="task">Next up</option>
            <option value="high">Most points</option>
            <option value="low">Fewest points</option>
          </Picker>
        </div>
      </div>

      {shown.length === 0 ? (
        tab === "done" ? (
          <EmptyNote title="Nothing finished yet">
            Challenges you finish show up here with the points you earned.
          </EmptyNote>
        ) : (
          <EmptyNote title="No challenges right now">
            New ones drop throughout the weekend. Check back soon.
          </EmptyNote>
        )
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {shown.map((c) => (
            <Card key={c.id} challenge={c} onClaim={() => setClaiming(c)} />
          ))}
        </ul>
      )}

      {claiming && (
        <ClaimDialog
          challenge={claiming}
          userId={userId}
          onClose={() => setClaiming(null)}
        />
      )}
    </>
  );
}

function Card({
  challenge: c,
  onClaim,
}: {
  challenge: ChallengeView;
  onClaim: () => void;
}) {
  const quiet =
    c.status === "completed" || c.status === "approved" || c.status === "full";
  const state = statusChip[c.status];
  return (
    <li
      className={cn(
        "relative flex flex-col rounded-2xl border-2 p-[18px] transition-colors",
        quiet
          ? "border-bv-line bg-bv-gray"
          : "border-bv-soft bg-bv-surface hover:border-bv-card",
      )}
    >
      <div className="flex items-center gap-2">
        <span className={chip("soft", "font-bold")}>
          TASK {String(c.task).padStart(2, "0")}
        </span>
        {state && <span className={chip(state.tone)}>{state.text}</span>}
        <span className={chip("blue", "ml-auto text-xs font-bold")}>
          {c.points} pts
        </span>
      </div>
      <h2 className="text-bv-text mt-3 text-xl font-semibold">
        {/* Stretched link: the whole card opens the challenge */}
        <Link
          href={`/challenges/${c.id}`}
          className="focus-visible:after:outline-bv-link after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-hidden focus-visible:after:outline-2"
        >
          {c.name}
        </Link>
      </h2>
      <div className="mt-3 flex min-h-9 items-center justify-between gap-3">
        <span className="font-data text-bv-muted text-xs">
          {spotsText(c.left)}
        </span>
        <span className="relative z-10">
          {c.status === "approved" ? (
            <button
              type="button"
              onClick={onClaim}
              className={btn("primary", "sm")}
            >
              Get QR code
            </button>
          ) : c.status === "not_started" ? (
            <StartButton challengeId={c.id} size="sm" />
          ) : c.status === "full" || c.status === "completed" ? null : (
            <Link href={`/challenges/${c.id}`} className={btn("soft", "sm")}>
              {c.status === "in_review"
                ? "View"
                : c.status === "sent_back"
                  ? "Try again"
                  : "Continue"}
            </Link>
          )}
        </span>
      </div>
    </li>
  );
}

export function StartButton({
  challengeId,
  size,
}: {
  challengeId: string;
  size: "sm" | "md";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      await postJson("/api/challenges/start", { challengeId });
      router.push(`/challenges/${challengeId}`);
      refreshPage();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={start}
      disabled={busy}
      className={btn("ink", size, size === "md" ? "w-full" : undefined)}
    >
      {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {size === "md" ? "Start challenge" : "Start"}
    </button>
  );
}

function Picker({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-bv-gray font-data text-bv-text focus-visible:outline-bv-link h-10 appearance-none rounded-full pr-9 pl-4 text-xs focus-visible:outline-2"
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 size-4"
        aria-hidden
      />
    </label>
  );
}
