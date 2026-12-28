"use client";

import { useState } from "react";

import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { ResultsView } from "@/lib/judging/snapshots/ops";
import { ROOM_PICKS } from "@/lib/judging/scoring";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { NoteDialog, selectClass } from "../bits";
import { Frame } from "../Frame";
import { IconButton } from "../judge/Finals";
import { ChevronDown, ChevronUp } from "lucide-react";
import { OPS_LINKS } from "./Live";
import { Section } from "./Setup";

type Props = { data: ResultsView } & ReturnType<typeof useAct>;
type Team = { projectId: string; number: number; name: string };
const label = (t: Team | null | undefined) => (t ? `${t.number} ${t.name}` : "");

export function Results({ viewer, initial }: { viewer: Viewer; initial: Initial<ResultsView> }) {
  const live = useSnapshot<ResultsView>("/api/judging/view/results", initial, 5000);
  const actions = useAct(live.refresh);
  const { data } = live;
  const props = { data, ...actions };
  return (
    <Frame viewer={viewer} live={live} links={OPS_LINKS} className="mx-auto w-full max-w-5xl px-4 pt-5 pb-20 sm:px-6">
      {data.missing.length && !data.released.finalists ? (
        <p className="mb-6">
          <a href="/judging/ops" className="inline-flex min-h-11 items-center font-medium text-error underline underline-offset-4">
            {data.missing.length} {data.missing.length === 1 ? "score is" : "scores are"} missing
          </a>
        </p>
      ) : null}
      {data.released.placements ? <Placements data={data} act={actions.act} busy={actions.busy} /> : data.released.finalists ? <Ballots {...props} /> : <Finalists {...props} />}
      <SponsorResults {...props} />
      <Board data={data} />
    </Frame>
  );
}

function Finalists({ data, act, busy }: Props) {
  const confirmed = data.finalists.length === 5;
  const picks = data.rooms.map((r) => r.agreed);
  const [fifth, setFifth] = useState({ projectId: "", reason: "" });
  const [reopening, setReopening] = useState(false);
  const pickIds = new Set(picks.map((p) => p?.projectId));
  // For the fifth seat: every leading team, plus any pair pick that isn't among
  // them. Room picks already have a seat.
  const options = [...new Map([...data.board, ...data.rooms.flatMap((r) => [r.agreed, ...r.pairs.map((p) => p.pick)])].flatMap((t) => (t ? [[t.projectId, t as Team]] : []) as [string, Team][])).values()].filter((t) => !pickIds.has(t.projectId));
  const pending = data.rooms.filter((r) => !r.agreed);
  // A room can still settle on the team that was chosen for the fifth seat.
  const fifthId = pickIds.has(fifth.projectId) ? "" : fifth.projectId;
  const ready = !pending.length && data.rooms.length === ROOM_PICKS && !!fifthId && fifth.reason.trim().length >= 3;

  return (
    <>
      <h1 className="text-4xl text-textPrimary">{confirmed ? "Five finalists confirmed" : "Choose five finalists"}</h1>

      <ul className="mt-5 grid gap-x-10 border-t border-border md:grid-cols-2">
        {data.rooms.map((room) => (
          <li key={room.id} className="border-b border-border py-3">
            <p className="flex items-baseline justify-between gap-4">
              <span className="font-display text-3xl text-textPrimary">{room.name}</span>
              <span className={cn("text-right font-medium", room.agreed ? "text-textPrimary" : "text-goldInk")}>{label(room.agreed) || "No pick yet"}</span>
            </p>
            <ul className="mt-1 text-sm">
              {room.pairs.map((p) => (
                <li key={p.label} className="flex justify-between gap-4 py-0.5">
                  <span>{p.label}</span>
                  <span className="truncate text-right">{p.waitingOn ?? label(p.pick)}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {confirmed ? (
        <>
          <ol className="mt-6 divide-y divide-border border-y border-border">
            {data.finalists.map((f) => (
              <li key={f.seat} className="flex flex-wrap justify-between gap-x-4 py-3">
                <span className="text-lg text-textPrimary">{label(f)}</span>
                <span>{f.room ? `${f.room}'s pick` : f.rationale}</span>
              </li>
            ))}
          </ol>
          {data.lead ? (
            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                className="h-14 px-8 text-lg"
                loading={busy === "finalists.release"}
                onClick={() => {
                  if (window.confirm("Tell teams and judges now? The list can't change after this.")) void act("finalists.release", {}, { done: "Finalists released" });
                }}
              >
                Release finalists
              </Button>
              <Button variant="outline" className="h-14" onClick={() => setReopening(true)}>
                Change finalists
              </Button>
            </div>
          ) : (
            <p className="mt-4">A judging lead releases them.</p>
          )}
        </>
      ) : data.lead ? (
        <>
          <ol className="mt-6 divide-y divide-border border-y border-border">
            {data.rooms.map((room, i) => (
              <li key={room.id} className="flex min-h-17 items-center gap-3 py-3">
                <span className="w-6 font-display text-2xl text-textPrimary">{i + 1}</span>
                <span className={cn("min-w-0 flex-1 text-lg", room.agreed ? "text-textPrimary" : "text-goldInk")}>{label(room.agreed) || "No pick yet"}</span>
                <span className="shrink-0">{room.name}&apos;s pick</span>
              </li>
            ))}
            <li className="flex flex-wrap items-center gap-3 py-3">
              <span className="w-6 font-display text-2xl text-textPrimary">{data.rooms.length + 1}</span>
              <select
                aria-label="Fifth finalist"
                className={cn(selectClass, "min-w-56 flex-1")}
                value={fifthId}
                onChange={(e) => setFifth({ ...fifth, projectId: e.target.value })}
              >
                <option value="">Choose the fifth team</option>
                {options.map((t) => {
                  const row = data.board.find((b) => b.projectId === t.projectId);
                  return (
                    <option key={t.projectId} value={t.projectId}>
                      {label(t)}
                      {row ? `, ${row.average}` : ""}
                      {row?.pairPick ? " (pair pick)" : ""}
                    </option>
                  );
                })}
              </select>
              <Input
                aria-label="Why the fifth finalist"
                placeholder="Why this team?"
                className="h-11 min-w-56 flex-1"
                value={fifth.reason}
                onChange={(e) => setFifth({ ...fifth, reason: e.target.value })}
              />
            </li>
          </ol>
          {data.rules.fifthFinalist ? null : <p className="mt-3 text-goldInk">The rule for the fifth finalist isn&apos;t approved yet.</p>}
          <Button
            className="mt-5 h-14 px-8 text-lg"
            disabled={!ready}
            loading={busy === "finalists.confirm"}
            onClick={() => {
              if (data.missing.length && !window.confirm(`Go ahead with ${data.missing.length} scores missing?`)) return;
              const seats = [...data.rooms.map((r) => ({ projectId: r.agreed!.projectId, reason: "" })), { projectId: fifthId, reason: fifth.reason }];
              void act("finalists.confirm", { seats, missingScores: data.missing.length }, { done: "Finalists confirmed" });
            }}
          >
            Confirm five finalists
          </Button>
          {pending.length ? <p className="mt-2">Waiting for {pending.map((r) => r.name).join(", ")}.</p> : null}
          {data.rooms.length === ROOM_PICKS ? null : <p className="mt-2 text-goldInk">Finals need a pick from {ROOM_PICKS} rooms. {data.rooms.length} have a judging pair now.</p>}
        </>
      ) : (
        <p className="mt-4">A judging lead confirms the finalists.</p>
      )}
      <NoteDialog
        open={reopening}
        onClose={() => setReopening(false)}
        title="Change the finalists"
        description="This opens scores and picks again."
        action="Reopen"
        onSubmit={async (reason) => (await act("finalists.reopen", { reason })).ok}
      />
    </>
  );
}

function Ballots({ data, act, busy }: Props) {
  const [excusing, setExcusing] = useState<ResultsView["ballots"][number] | null>(null);
  const missing = data.ballots.filter((b) => !b.filed && !b.excused);
  return (
    <>
      <h1 className="text-4xl text-textPrimary">Final round</h1>
      <p className="mt-1">
        {data.ballots.length - missing.length} of {data.ballots.length} ballots in
      </p>
      <table className="mt-5 w-full text-left">
        <thead className="border-b border-border text-sm text-textMuted">
          <tr>
            <th className="py-2 font-normal">Team</th>
            {["First", "Second", "Third", "Points"].map((h) => (
              <th key={h} className="w-16 py-2 text-right font-normal sm:w-20">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.tally.map((row) => (
            <tr key={row.projectId}>
              <td className="py-3 text-textPrimary">{label(row.team)}</td>
              {row.votes.map((v, i) => (
                <td key={i} className="text-right tabular-nums">
                  {v}
                </td>
              ))}
              <td className="text-right font-display text-2xl text-textPrimary tabular-nums">{row.points}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {missing.length ? (
        <Section title="Waiting for">
          <ul className="divide-y divide-border border-y border-border">
            {missing.map((b) => (
              <li key={b.stationId} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span>
                  <span className="text-textPrimary">
                    {b.room}, {b.label}
                  </span>
                  <span className="block text-sm">{b.judges.join(", ")}</span>
                </span>
                {data.lead ? (
                  <Button variant="outline" className="h-11" onClick={() => setExcusing(b)}>
                    Go without them
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        data.ties.map((tie) => <TieBreak key={tie.map((t) => t.projectId).join()} tie={tie} data={data} act={act} busy={busy} />)
      )}

      {data.lead ? (
        <Button
          className="mt-6 h-14 px-8 text-lg"
          disabled={missing.length > 0 || data.ties.length > 0}
          loading={busy === "placements.release"}
          onClick={() => {
            if (window.confirm("Release all five placements? This can't be undone.")) void act("placements.release", {}, { done: "Placements released" });
          }}
        >
          Release placements
        </Button>
      ) : null}
      <NoteDialog
        open={!!excusing}
        onClose={() => setExcusing(null)}
        title={`Go without ${excusing?.room}, ${excusing?.label}`}
        action="Excuse ballot"
        onSubmit={async (reason) => (await act("ballot.excuse", { stationId: excusing!.stationId, reason })).ok}
      />
    </>
  );
}

function TieBreak({ tie, data, act, busy }: Props & { tie: Team[] }) {
  const [order, setOrder] = useState(tie);
  const [reason, setReason] = useState("");
  const move = (i: number, by: number) => {
    const next = [...order];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setOrder(next);
  };
  return (
    <Section title={`${tie.length} teams are tied`}>
      <ol className="divide-y divide-border border-y border-border">
        {order.map((t, i) => (
          <li key={t.projectId} className="flex items-center justify-between gap-3 py-1">
            <span className="text-textPrimary">{label(t)}</span>
            {data.lead ? (
              <span className="flex">
                <IconButton label={`Move ${t.name} up`} disabled={!i} onClick={() => move(i, -1)}>
                  <ChevronUp className="size-5" />
                </IconButton>
                <IconButton label={`Move ${t.name} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>
                  <ChevronDown className="size-5" />
                </IconButton>
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {data.lead ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Input aria-label="Reason for this order" placeholder="Why this order?" className="h-11 min-w-60 flex-1" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button className="h-11" disabled={reason.trim().length < 3} loading={busy === "tie.break"} onClick={() => act("tie.break", { order: order.map((t) => t.projectId), reason }, { done: "Order recorded" })}>
            Record this order
          </Button>
        </div>
      ) : null}
    </Section>
  );
}

function Placements({ data, act, busy }: Props) {
  const placed = data.released.placements.snapshot as (Team & { place: number })[];
  return (
    <>
      <h1 className="text-4xl text-textPrimary">Final placements</h1>
      <p className="mt-1">
        Released at {formatTime(data.released.placements.at)} by {data.released.placements.by}
      </p>
      <ol className="mt-5 divide-y divide-border border-y border-border">
        {placed.map((p) => (
          <li key={p.projectId} className="flex items-baseline gap-5 py-3">
            <span className="w-10 font-display text-4xl text-textPrimary">{p.place}</span>
            <span className="text-xl text-textPrimary">{label(p)}</span>
          </li>
        ))}
      </ol>
      {data.lead ? (
        data.released.feedback ? (
          <p className="mt-4">Teams can read their feedback.</p>
        ) : (
          <Button variant="outline" className="mt-5 h-12" loading={busy === "feedback.release"} onClick={() => window.confirm("Show every team its judges' strengths and suggestions?") && act("feedback.release", {}, { done: "Feedback released" })}>
            Release feedback to teams
          </Button>
        )
      ) : null}
    </>
  );
}

function SponsorResults({ data, act, busy }: Props) {
  const [asking, setAsking] = useState<{ kind: "confirm" | "reopen"; trackId: string; who: string } | null>(null);
  if (!data.decisions.length) return null;
  return (
    <Section title="Sponsor prizes">
      <ul className="divide-y divide-border border-y border-border">
        {data.decisions.map((d) => {
          const out = data.released[d.trackId];
          const waiting = d.confirmedAt && d.confirmBy && !d.partnerReference;
          return (
            <li key={d.trackId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-64 flex-1">
                <span className="text-textPrimary">{d.track}</span>
                <span className="block text-sm">
                  {out
                    ? `${label(d.ranking[0])} won. Released at ${formatTime(out.at)}`
                    : waiting
                      ? `${label(d.ranking[0])}. Waiting for ${d.confirmBy}`
                      : d.confirmedAt
                        ? `${label(d.ranking[0])}. ${d.prize}. ${d.delivery}`
                        : `${d.sponsor} hasn't decided`}
                </span>
              </span>
              {data.lead ? (
                <span className="flex flex-wrap gap-2">
                  {d.judgedBy === "reviewers" ? (
                    <Button asChild variant="outline" className="h-11">
                      <a href={`/api/judging/export/${d.trackId}`} download>
                        Download scores
                      </a>
                    </Button>
                  ) : null}
                  {d.confirmedAt && !out ? (
                    <>
                      <Button variant="ghost" className="h-11" onClick={() => setAsking({ kind: "reopen", trackId: d.trackId, who: d.track })}>
                        Reopen
                      </Button>
                      {waiting ? (
                        <Button variant="outline" className="h-11" onClick={() => setAsking({ kind: "confirm", trackId: d.trackId, who: d.confirmBy! })}>
                          Record {d.confirmBy}&apos;s answer
                        </Button>
                      ) : (
                        <Button
                          className="h-11"
                          loading={busy === d.trackId}
                          onClick={() => window.confirm(`Release ${label(d.ranking[0])} as the winner of ${d.track}?`) && act("track.release", { trackId: d.trackId }, { key: d.trackId, done: "Winner released" })}
                        >
                          Release winner
                        </Button>
                      )}
                    </>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <NoteDialog
        open={!!asking}
        onClose={() => setAsking(null)}
        title={asking?.kind === "confirm" ? `${asking.who} confirmed the winner` : `Reopen ${asking?.who}`}
        label={asking?.kind === "confirm" ? "Where is their confirmation?" : "Reason"}
        action={asking?.kind === "confirm" ? "Record confirmation" : "Reopen decision"}
        onSubmit={async (note) =>
          asking!.kind === "confirm"
            ? (await act("partner.confirm", { trackId: asking!.trackId, reference: note }, { done: "Confirmation recorded" })).ok
            : (await act("decision.reopen", { trackId: asking!.trackId, reason: note }, { done: "Decision reopened" })).ok
        }
      />
    </Section>
  );
}

/** For the fifth seat. Judges differ, so these are never compared for anyone. */
function Board({ data }: { data: ResultsView }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!data.board.length) return null;
  return (
    <Section title="Leading projects">
      <p className="-mt-2 mb-2 text-sm text-textMuted">Average out of 100. Each pair scored different teams.</p>
      <ul className="divide-y divide-border border-y border-border">
        {data.board.map((row) => (
          <li key={row.projectId}>
            <button type="button" aria-expanded={open === row.projectId} className="flex min-h-12 w-full items-center gap-3 py-2 text-left hover:bg-wash" onClick={() => setOpen(open === row.projectId ? null : row.projectId)}>
              <span className="min-w-0 flex-1 truncate text-textPrimary">{label(row)}</span>
              {row.missing ? <span className="text-sm font-medium text-error">{row.missing} missing</span> : null}
              {row.pairPick ? <span className="text-sm">Pair pick</span> : null}
              <span className="w-14 text-right font-display text-2xl text-textPrimary tabular-nums">{row.average}</span>
            </button>
            {open === row.projectId ? (
              <table className="mb-3 w-full text-left text-sm">
                <thead className="text-textMuted">
                  <tr>
                    <th className="font-normal">Judge</th>
                    {data.rubric.map((r) => (
                      <th key={r.key} className="px-2 text-right font-normal">
                        {r.label}
                      </th>
                    ))}
                    <th className="text-right font-normal">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {row.cards.map((c) => (
                    <tr key={c.judge}>
                      <td className="py-1">{c.judge}</td>
                      {data.rubric.map((r) => (
                        <td key={r.key} className="px-2 text-right tabular-nums">
                          {c.scores[r.key]}
                        </td>
                      ))}
                      <td className="text-right font-medium text-textPrimary tabular-nums">{c.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}
