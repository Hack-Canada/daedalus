"use client";

import { useState } from "react";

import type { useAct } from "@/lib/judging/client/snapshot";
import type { OpsLane, OpsView } from "@/lib/judging/snapshots/ops";
import type { LaneVisit } from "@/lib/judging/snapshots/shared";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { NoteDialog } from "../bits";
import { PaperDialog } from "./PaperDialog";

type Actions = ReturnType<typeof useAct>;
type Asking = { title: string; action: string; label?: string; danger?: boolean; run: (note: string) => Promise<boolean> };

/** Problems before progress. Each row says what's wrong and offers the fix. */
export function Attention({
  data,
  actions,
  onMove,
}: {
  data: OpsView;
  actions: Actions;
  onMove: (visit: LaneVisit, from: OpsLane) => void;
}) {
  const { act, busy } = actions;
  const [asking, setAsking] = useState<Asking | null>(null);
  const [paper, setPaper] = useState<OpsView["missing"][number] | null>(null);
  const find = (visitId: string) => {
    for (const lane of data.lanes) {
      const visit = lane.visits.find((v) => v.id === visitId);
      if (visit) return { visit, lane };
    }
    return null;
  };
  const move = (visitId: string) => {
    const found = find(visitId);
    if (found) onMove(found.visit, found.lane);
  };
  const ask = (name: Parameters<Actions["act"]>[0], input: (note: string) => object, rest: Omit<Asking, "run">, done: string) =>
    setAsking({ ...rest, run: async (note) => (await act(name, input(note), { done })).ok });

  const total =
    data.clashes.length + data.held.length + data.issues.length + data.requests.length + (data.unbooked.length ? 1 : 0) + data.missing.length + data.unverified.length;
  if (!total) return <p className="text-textMuted">Nothing needs you right now.</p>;

  return (
    <section aria-label="Needs attention">
      <ul className="divide-y divide-border border-y border-border">
        {data.issues.map((issue) =>
          issue.kind === "no_show" ? (
            <Item key={issue.id} tone="error" title={`${name(issue.team)} didn't show up`} detail={`${issue.place}. ${issue.note} (${issue.by})`}>
              <Fix
                onClick={() =>
                  ask("issue.resolve", (note) => ({ issueId: issue.id, disposition: "rebooked", note }), { title: `Give ${issue.team?.name} another slot`, action: "Rebook" }, "Rebooked")
                }
              >
                Rebook
              </Fix>
              <Fix
                onClick={() =>
                  ask("issue.resolve", (note) => ({ issueId: issue.id, disposition: "absent", note }), { title: `Record ${issue.team?.name} as absent`, action: "Record absence", danger: true }, "Absence recorded")
                }
              >
                Keep absent
              </Fix>
            </Item>
          ) : (
            <Item
              key={issue.id}
              tone={issue.kind === "conflict" ? "gold" : "error"}
              title={`${issue.by} ${issue.kind === "conflict" ? "reported a conflict" : "needs help"}`}
              detail={[issue.place, issue.team && name(issue.team), `"${issue.note}"`].filter(Boolean).join(". ")}
            >
              <Fix
                onClick={() =>
                  ask("issue.resolve", (note) => ({ issueId: issue.id, disposition: "handled", note }), { title: "Close this report", label: "What was done?", action: "Close report" }, "Report closed")
                }
              >
                Close
              </Fix>
            </Item>
          ),
        )}
        {data.held.map((h) => (
          <Item key={h.visitId} tone="gold" title={`${name(h.team)} is on hold`} detail={`${h.what}, was ${formatTime(h.startAt)}. ${h.reason}`}>
            <Fix loading={busy === h.visitId} onClick={() => act("visit.next", { visitId: h.visitId }, { key: h.visitId, done: "Moved to the next opening" })}>
              Next opening
            </Fix>
            <Fix onClick={() => move(h.visitId)}>Choose slot</Fix>
          </Item>
        ))}
        {data.clashes.map((c) => (
          <Item key={c.visitId} tone="error" title={`${name(c.team)} at ${formatTime(c.startAt)}`} detail={c.text}>
            {c.live ? null : <Fix onClick={() => move(c.visitId)}>Move</Fix>}
          </Item>
        ))}
        {data.requests.map((r) => (
          <Item key={r.id} tone="gold" title={`${r.track} wants ${name(r.team)}`} detail={r.reason}>
            <Fix
              loading={busy === r.id}
              onClick={async () => {
                await act("sponsor.book", { trackId: r.trackId, projectIds: [r.team!.projectId] }, { key: r.id });
              }}
            >
              Try again
            </Fix>
            <Fix onClick={() => ask("request.close", (reason) => ({ requestId: r.id, reason }), { title: "Close this request", action: "Close request" }, "Request closed")}>
              Close
            </Fix>
          </Item>
        ))}
        {data.unbooked.length ? (
          <Item
            tone="gold"
            title={`${data.unbooked.length} ${data.unbooked.length === 1 ? "team has" : "teams have"} no general demo`}
            detail={data.unbooked.slice(0, 5).map(name).join(", ") + (data.unbooked.length > 5 ? " and more" : "")}
          >
            <Fix loading={busy === "schedule.fill"} onClick={() => act("schedule.fill", {})}>
              Book them
            </Fix>
          </Item>
        ) : null}
        {data.missing.length ? (
          <li>
            <details>
              <summary className="flex min-h-14 items-center gap-3 py-2 font-medium text-textPrimary">
                <Dot tone="error" />
                {data.missing.length} {data.missing.length === 1 ? "score is" : "scores are"} missing
              </summary>
              <ul className="mb-3 divide-y divide-border pl-5">
                {data.missing.map((m) => (
                  <li key={`${m.visitId}${m.staffId}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="text-textPrimary">{m.judge}</span> for {name(m.team)}
                      {m.started ? <span className="text-textMuted"> (draft started)</span> : null}
                    </span>
                    <span className="flex gap-2">
                      <Fix onClick={() => setPaper(m)}>Enter paper score</Fix>
                      <Fix
                        onClick={() =>
                          ask("score.excuse", (reason) => ({ visitId: m.visitId, staffId: m.staffId, reason }), { title: `Go without ${m.judge}'s score`, action: "Excuse score" }, "Score excused")
                        }
                      >
                        Excuse
                      </Fix>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ) : null}
        {data.unverified.length ? (
          <li>
            <details>
              <summary className="flex min-h-14 items-center gap-3 py-2 font-medium text-textPrimary">
                <Dot tone="muted" />
                {data.unverified.length} {data.unverified.length === 1 ? "repository" : "repositories"} to check by hand
              </summary>
              <p className="pb-3 pl-5">{data.unverified.map(name).join(", ")}</p>
            </details>
          </li>
        ) : null}
      </ul>
      <NoteDialog
        open={!!asking}
        onClose={() => setAsking(null)}
        title={asking?.title ?? ""}
        label={asking?.label}
        action={asking?.action ?? ""}
        danger={asking?.danger}
        onSubmit={async (note) => asking!.run(note)}
      />
      <PaperDialog missing={paper} actions={actions} onClose={() => setPaper(null)} />
    </section>
  );
}

const name = (team: { number: number; name: string } | null) => (team ? `${team.number} ${team.name}` : "A team");

const Dot = ({ tone }: { tone: "error" | "gold" | "muted" }) => (
  <span aria-hidden className={cn("size-2 shrink-0 rounded-full", { error: "bg-error", gold: "bg-gold", muted: "bg-textMuted" }[tone])} />
);

function Item({ tone, title, detail, children }: { tone: "error" | "gold"; title: string; detail: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
      <Dot tone={tone} />
      <p className="min-w-60 flex-1">
        <span className="font-medium text-textPrimary">{title}</span>
        <span className="block text-sm">{detail}</span>
      </p>
      <span className="flex gap-2">{children}</span>
    </li>
  );
}

function Fix(props: React.ComponentProps<typeof Button>) {
  return <Button variant="outline" className="h-11 sm:h-9" {...props} />;
}
