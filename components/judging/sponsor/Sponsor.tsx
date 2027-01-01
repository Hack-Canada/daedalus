"use client";

import { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";

import { post } from "@/lib/judging/client/send";
import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import { useScorecards, type Scorecards } from "@/lib/judging/client/use-outbox";
import type { Viewer } from "@/lib/judging/page";
import { missingRows, weightedTotal } from "@/lib/judging/scoring";
import type { SponsorTrack, SponsorView } from "@/lib/judging/snapshots/sponsor";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

import { Field, selectClass } from "../bits";
import { Frame } from "../Frame";
import { NOT_SAVED, SaveState, Scorecard } from "../judge/Scorecard";
import { ProjectPanel } from "../ProjectPanel";
import { Desk } from "../volunteer/Volunteer";
import { Decision } from "./Decision";

export type Entry = SponsorTrack["entries"][number];
export type Actions = ReturnType<typeof useAct>;

const TABS = { entries: "Entries", meetings: "Meetings", winners: "Winners" };
type Tab = keyof typeof TABS;

export function Sponsor({ viewer, initial }: { viewer: Viewer; initial: Initial<SponsorView> }) {
  const reviewer = initial.data.reviewer;
  const live = useSnapshot<SponsorView>(`/api/judging/view/sponsor${reviewer ? "?as=reviewer" : ""}`, initial, 5000);
  const { data } = live;
  const actions = useAct(live.refresh);
  const [tab, setTab] = useState<Tab>("entries");
  const [trackId, setTrackId] = useState(data.tracks[0]?.id ?? "");
  const track = data.tracks.find((t) => t.id === trackId) ?? data.tracks[0] ?? null;
  const tabs = (Object.keys(TABS) as Tab[]).filter((t) => t !== "meetings" || !reviewer);

  return (
    <Frame
      viewer={viewer}
      live={live}
      home={reviewer ? "/judging" : "/judging/sponsor"}
      onLeave={
        reviewer
          ? undefined
          : async () => {
              await post("/api/judging/sponsor-session", {}, "DELETE").catch(() => {});
              window.location.assign("/judging/sponsor");
            }
      }
    >
      <div className="border-b border-border bg-surface px-4 pt-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h1 className="text-4xl leading-none text-textPrimary">{data.company}</h1>
          {data.tracks.length > 1 ? (
            <select aria-label="Track" className={cn(selectClass, "w-auto max-w-full")} value={track?.id} onChange={(e) => setTrackId(e.target.value)}>
              {data.tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          ) : (
            <p>{track?.name}</p>
          )}
        </div>
        <div role="tablist" aria-label={data.company} className="mt-2 flex gap-1">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={t === tab}
              onClick={() => setTab(t)}
              className={cn(
                "h-12 border-b-2 border-transparent px-3 font-medium text-textMuted hover:text-textPrimary",
                t === tab && "border-primary text-textPrimary",
              )}
            >
              {TABS[t]}
            </button>
          ))}
        </div>
      </div>
      {!track ? (
        <p className="px-4 py-10 sm:px-6">No track is open for you. Ask an organizer.</p>
      ) : tab === "meetings" ? (
        <Meetings data={data} refresh={live.refresh} />
      ) : tab === "winners" ? (
        <Decision key={track.id} track={track} actions={actions} max={data.max} />
      ) : reviewer ? (
        <Reviewing key={track.id} viewer={viewer} data={data} track={track} />
      ) : (
        <Entries key={track.id} data={data} track={track} actions={actions} />
      )}
    </Frame>
  );
}

function Split({
  track,
  chosen,
  onChoose,
  aside,
  toolbar,
  entries,
  children,
}: {
  track: SponsorTrack;
  chosen: Entry | null;
  onChoose: (id: string | null) => void;
  /** What sits at the end of a row. */
  aside: (entry: Entry) => React.ReactNode;
  toolbar?: React.ReactNode;
  entries: Entry[];
  children: (entry: Entry) => React.ReactNode;
}) {
  // One entry at a time on a phone, side by side on a laptop.
  return (
    <div className="lg:grid lg:h-[calc(100dvh-3.5rem-7rem)] lg:grid-cols-[24rem_minmax(0,1fr)]">
      <div className={cn("pb-28 lg:overflow-y-auto lg:border-r lg:border-border", chosen && "max-lg:hidden")}>
        {toolbar}
        {track.entries.length ? null : <p className="px-5 py-8">No teams entered this track.</p>}
        <ul className="divide-y divide-border border-b border-border">
          {entries.map((entry) => (
            <li key={entry.projectId}>
              <button
                type="button"
                aria-current={chosen?.projectId === entry.projectId || undefined}
                onClick={() => {
                  onChoose(entry.projectId);
                  window.scrollTo({ top: 0 });
                }}
                className={cn("flex min-h-16 w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-wash", chosen?.projectId === entry.projectId && "bg-brandSoft")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-textPrimary">
                    {entry.number} {entry.name}
                  </span>
                  <span className="block truncate text-sm text-textMuted">{entry.summary}</span>
                </span>
                {aside(entry)}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {chosen ? (
        <div className="lg:overflow-y-auto">
          <button type="button" className="mt-2 ml-4 h-11 font-medium text-primary lg:hidden" onClick={() => onChoose(null)}>
            All entries
          </button>
          <div className="px-4 pt-2 pb-36 sm:px-6 lg:px-8 lg:pt-6 lg:pb-8">{children(chosen)}</div>
        </div>
      ) : (
        <p className="hidden p-10 text-textMuted lg:block">Choose an entry to read it.</p>
      )}
    </div>
  );
}

function Entries({ data, track, actions }: { data: SponsorView; track: SponsorTrack; actions: Actions }) {
  const { act, busy } = actions;
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [only, setOnly] = useState(false);
  const [outcome, setOutcome] = useState<{ projectId: string; status: string; startAt?: string; place?: string; reason?: string }[] | null>(null);
  const chosen = track.entries.find((e) => e.projectId === chosenId) ?? null;
  const shortlist = track.entries.filter((e) => e.shortlisted);
  const waiting = shortlist.filter((e) => !e.visit);
  const entries = only ? shortlist : track.entries;
  const names = new Map(track.entries.map((e) => [e.projectId, `${e.number} ${e.name}`]));

  return (
    <>
      <Split
        track={track}
        entries={entries}
        chosen={chosen}
        onChoose={setChosenId}
        toolbar={
          <label className="flex min-h-12 items-center gap-3 border-b border-border px-5">
            <input type="checkbox" className="size-5 accent-primary" checked={only} onChange={(e) => setOnly(e.target.checked)} />
            Shortlist only ({shortlist.length})
          </label>
        }
        aside={(entry) => (
          <>
            {entry.rating ? <span className="font-display text-2xl text-textPrimary tabular-nums">{entry.rating}</span> : null}
            {entry.shortlisted ? <Star className="size-5 shrink-0 fill-gold text-gold" aria-label="Shortlisted" /> : <span className="w-5" />}
          </>
        )}
      >
        {(entry) => (
          <div className="grid gap-8 2xl:grid-cols-[minmax(0,1fr)_22rem]">
            <ProjectPanel projectId={entry.projectId} />
            <Rate key={entry.projectId} entry={entry} trackId={track.id} actions={actions} />
          </div>
        )}
      </Split>
      <div className={cn("fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:right-auto lg:w-96 lg:border-r", chosen && "max-lg:hidden")}>
        <Button
          className="h-14 w-full text-lg"
          disabled={!waiting.length || !data.published}
          loading={busy === "sponsor.book"}
          onClick={async () => {
            const sent = await act("sponsor.book", { trackId: track.id, projectIds: waiting.map((e) => e.projectId) });
            if (sent.ok) setOutcome(sent.result.outcomes);
          }}
        >
          {!shortlist.length
            ? "Shortlist teams to meet them"
            : !data.published
              ? "Meetings open with the schedule"
              : waiting.length
                ? `Schedule ${waiting.length} ${waiting.length === 1 ? "meeting" : "meetings"}`
                : "All meetings scheduled"}
        </Button>
      </div>
      <Dialog open={!!outcome} onOpenChange={(open) => !open && setOutcome(null)}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle className="pr-8 text-xl text-textPrimary">
            {outcome?.filter((o) => o.status !== "waiting").length} of {outcome?.length} meetings scheduled
          </DialogTitle>
          <ul className="divide-y divide-border">
            {outcome?.map((o) => (
              <li key={o.projectId} className="py-2">
                <span className="block text-textPrimary">{names.get(o.projectId)}</span>
                <span className={cn("text-sm", o.status === "waiting" && "text-goldInk")}>
                  {o.status === "waiting" ? `${o.reason}. An organizer has it` : `${formatTime(o.startAt!)} at ${o.place}`}
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Rate({ entry, trackId, actions: { act, busy } }: { entry: Entry; trackId: string; actions: Actions }) {
  const [note, setNote] = useState(entry.note);
  const [rating, setRating] = useState(entry.rating);
  const [state, setState] = useState<"" | "Saving" | "Saved" | "Not saved">("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const unsent = useRef<string | null>(null);
  const send = useRef<(next: { rating?: number | null; note?: string }) => Promise<void>>(undefined);
  useEffect(() => {
    send.current = async (next) => {
      setState("Saving");
      const sent = await act("sponsor.rate", { trackId, projectId: entry.projectId, ...next }, { key: "rate" });
      if (sent.ok && next.note !== undefined && unsent.current === next.note) unsent.current = null;
      setState(sent.ok ? "Saved" : "Not saved");
    };
  });
  // Moving to another team sends what was just typed.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (unsent.current !== null) void send.current?.({ note: unsent.current });
    },
    [],
  );

  return (
    <section aria-label="Your rating" className="border-t border-border pt-5 2xl:border-t-0 2xl:pt-0">
      <Button
        variant={entry.shortlisted ? "outline" : "default"}
        className="h-14 w-full text-lg"
        loading={busy === "shortlist"}
        onClick={() => act("sponsor.rate", { trackId, projectId: entry.projectId, shortlisted: !entry.shortlisted }, { key: "shortlist" })}
      >
        {entry.shortlisted ? "Remove from shortlist" : "Add to shortlist"}
      </Button>
      {entry.visit ? (
        <p className="mt-3 font-medium text-textPrimary">
          {entry.visit.status === "done"
            ? "You've met this team"
            : entry.visit.status === "no_show"
              ? "They missed the meeting"
              : entry.visit.status === "held"
                ? "The meeting is on hold"
                : `Meeting at ${formatTime(entry.visit.startAt)}, ${entry.visit.place}`}
        </p>
      ) : entry.waiting ? (
        <p className="mt-3 text-goldInk">{entry.waiting}. An organizer has it.</p>
      ) : null}
      <fieldset className="mt-5">
        <legend className="font-medium text-textPrimary">Your rating</legend>
        <div className="mt-2 grid grid-cols-5 gap-1 sm:grid-cols-10 2xl:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <label key={n} className="relative cursor-pointer">
              <input
                type="radio"
                name={`rating-${entry.projectId}`}
                className="peer absolute inset-0 cursor-pointer opacity-0"
                checked={rating === n}
                aria-label={`${n} out of 10`}
                onChange={() => {
                  setRating(n);
                  void send.current?.({ rating: n });
                }}
              />
              <span className="grid h-12 place-items-center rounded-md bg-wash text-lg text-textPrimary tabular-nums peer-checked:bg-primary peer-checked:font-medium peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background hover:bg-brandSoft">
                {n}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Notes" hint="Only your company sees these" className="mt-5">
        {(props) => (
          <Textarea
            {...props}
            rows={5}
            maxLength={2000}
            value={note}
            onChange={(e) => {
              const next = e.target.value;
              setNote(next);
              unsent.current = next;
              clearTimeout(timer.current);
              timer.current = setTimeout(() => void send.current?.({ note: next }), 900);
            }}
          />
        )}
      </Field>
      <p role="status" className={cn("mt-1 flex min-h-11 items-center gap-3 text-sm font-medium", state === "Not saved" ? "text-error" : "text-textMuted")}>
        {state}
        {state === "Not saved" ? (
          <Button variant="outline" className="h-11" onClick={() => send.current?.({ rating, note })}>
            Save again
          </Button>
        ) : null}
      </p>
    </section>
  );
}

/** The same table the hallway sees, with the clock its sponsor runs. */
function Meetings({ data, refresh }: { data: SponsorView; refresh: () => Promise<void> }) {
  const [id, setId] = useState(data.tables[0]?.stationId ?? "");
  const lane = data.tables.find((t) => t.stationId === id) ?? data.tables[0];
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col px-4 pt-5 pb-40">
      {data.tables.length > 1 ? (
        <select aria-label="Table" className={cn(selectClass, "mb-4")} value={lane?.stationId} onChange={(e) => setId(e.target.value)}>
          {data.tables.map((t) => (
            <option key={t.stationId} value={t.stationId}>
              {t.room}, {t.label}
            </option>
          ))}
        </select>
      ) : null}
      {lane ? <Desk lane={lane} refresh={refresh} /> : <p>No table is set up for you yet. Ask an organizer.</p>}
    </div>
  );
}

function Reviewing({ viewer, data, track }: { viewer: Viewer; data: SponsorView; track: SponsorTrack }) {
  const cards = useScorecards(
    viewer.eventId,
    viewer.userId!,
    data.tracks.flatMap((t) => t.entries.flatMap((e) => (e.card ? [e.card] : []))),
  );
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [showMissing, setShowMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const chosen = track.entries.find((e) => e.projectId === chosenId) ?? null;
  const card = chosen ? cards.read(chosen.projectId, track.id) : null;
  const unscored = (e: Entry) => !cards.read(e.projectId, track.id).submitted;
  const left = track.entries.filter(unscored).length;

  async function saveAndNext() {
    if (!chosen || !card) return;
    if (missingRows(track.rubric, card.fields.scores).length) {
      setShowMissing(true);
      toast.error("Score every row first.");
      return;
    }
    setSaving(true);
    if (!card.submitted) await cards.edit(chosen.projectId, track.id, card.fields, true);
    const safe = await cards.secure(chosen.projectId, track.id);
    setSaving(false);
    if (!safe) {
      toast.error(NOT_SAVED);
      return;
    }
    const at = track.entries.indexOf(chosen);
    const next = [...track.entries.slice(at + 1), ...track.entries.slice(0, at)].find(unscored);
    setShowMissing(false);
    setChosenId(next?.projectId ?? null);
    window.scrollTo({ top: 0 });
  }

  return (
    <>
      <Split
        track={track}
        entries={track.entries}
        chosen={chosen}
        onChoose={(id) => {
          setChosenId(id);
          setShowMissing(false);
        }}
        toolbar={<p className="border-b border-border px-5 py-3">{left ? `${left} of ${track.entries.length} left to score` : "Every entry is scored"}</p>}
        aside={(entry) => <CardMark card={cards.read(entry.projectId, track.id)} track={track} max={data.max} />}
      >
        {(entry) => (
          <div className="grid gap-8 lg:pb-24 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <ProjectPanel projectId={entry.projectId} />
            {cards.ready ? (
              <Scorecard key={entry.projectId} projectId={entry.projectId} rubric={track.id} rows={track.rubric} max={data.max} cards={cards} showMissing={showMissing} disabled={!!track.decision?.confirmedAt} />
            ) : null}
          </div>
        )}
      </Split>
      {chosen && card ? (
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-end gap-4 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:left-96">
          <SaveState card={card} />
          <Button className="h-14 px-8 text-lg" disabled={card.state === "conflict" || !cards.ready} loading={saving} onClick={saveAndNext}>
            {card.submitted && card.stored ? "Next entry" : "Save and next"}
          </Button>
        </div>
      ) : null}
    </>
  );
}

function CardMark({ card, track, max }: { card: ReturnType<Scorecards["read"]>; track: SponsorTrack; max: number }) {
  if (card.state === "device" || card.state === "conflict") return <span className="text-sm font-medium text-goldInk">Not sent</span>;
  if (!card.submitted) return card.state ? <span className="text-sm">Draft</span> : null;
  return <span className="font-display text-2xl text-textPrimary tabular-nums">{weightedTotal(track.rubric, max, card.fields.scores)}</span>;
}
