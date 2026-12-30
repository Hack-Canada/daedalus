"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";

import { judgeBar } from "@/lib/judging/client/judge-bar";
import { useAct, useNow, useSnapshot, useStale, type Initial } from "@/lib/judging/client/snapshot";
import { useScorecards, type Scorecards } from "@/lib/judging/client/use-outbox";
import type { Viewer } from "@/lib/judging/page";
import { missingRows } from "@/lib/judging/scoring";
import type { JudgeData as Data, JudgeView } from "@/lib/judging/snapshots/judge";
import type { LaneVisit } from "@/lib/judging/snapshots/shared";
import { formatCountdown } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Field, focusAfter, useChimes, useClock } from "../bits";
import { ClockControls, FinishDemo, StartDemo } from "../ClockControls";
import { Frame, type NavLink } from "../Frame";
import { Digits, OfflineNote, PhaseDigits, PhaseField, PhaseName, PhaseSteps, Time } from "../PhaseField";
import { ProjectPanel } from "../ProjectPanel";
import { Devpost, ProgramRow } from "./Program";
import { NOT_SAVED, SaveState, Scorecard } from "./Scorecard";

export const JUDGE_LINKS: NavLink[] = [
  { href: "/judging/judge/schedule", label: "Schedule" },
  { href: "/judging/judge", label: "Current" },
  { href: "/judging/judge/picks", label: "Picks" },
  { href: "/judging/judge/finals", label: "Finals" },
];

export function Judge({ viewer, initial, schedule, project }: { viewer: Viewer; initial: Initial<Data>; schedule?: boolean; project?: string }) {
  const live = useSnapshot<Data>("/api/judging/view/judge", initial, 2500);
  const { data, refresh } = live;
  const cards = useScorecards(viewer.eventId, viewer.userId!, data.cards);
  const { station } = data;
  return (
    <Frame viewer={viewer} live={live} links={data.me.confirmed ? JUDGE_LINKS : []}
      place={data.me.confirmed && station ? <Place room={station.room} pair={{ label: station.label, partners: data.partners }} /> : null}>
      {!data.me.confirmed ? (
        <ConfirmName data={data} refresh={refresh} />
      ) : data.station ? (
        schedule ? <Schedule data={data} /> :
          <Desk key={`${viewer.eventId}|${viewer.userId}|${data.station.id}`} cards={cards} data={data} refresh={refresh} project={project} />
      ) : (
        <div className="mx-auto w-full max-w-lg px-4 py-16">
          <h1 className="text-5xl text-textPrimary">No room yet</h1>
          <p className="mt-3 text-lg">An organizer is pairing judges. Your room will show up here.</p>
          <PreviousDrafts data={data} cards={cards} />
        </div>
      )}
    </Frame>
  );
}

type Pair = { label: string; partners: string[] };
const paired = ({ partners }: { partners: string[] }) => (partners.length ? `with ${partners.join(" and ")}` : null);

/** The room, always in the header, so nobody wonders if they're in the right one. */
export function Place({ room, pair, children }: { room: string; pair?: Pair | null; children?: React.ReactNode }) {
  return (
    <>
      <p className="truncate font-bold text-textPrimary">Room {room}</p>
      {pair ? (
        // A partner's full name is worth a second line on a phone.
        <p className="line-clamp-2 text-sm leading-tight text-textMuted">
          {pair.label}{pair.partners.length ? ", " : null}{paired(pair)}
        </p>
      ) : children ? <p className="truncate text-sm text-textMuted">{children}</p> : null}
    </>
  );
}

function ConfirmName({ data, refresh }: { data: Data; refresh: () => Promise<void> }) {
  const { act, busy } = useAct(refresh);
  const [name, setName] = useState(data.me.name);
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-10 px-5 py-10 md:min-h-[calc(100dvh-8rem)] md:grid-cols-2 md:items-center md:gap-16">
      {data.station ? (
        <h1 className="text-textPrimary">
          <span className="block text-2xl">Room</span>
          <span className="[container-type:inline-size] block w-full">
            {/* As big as its longest word allows. */}
            <span className="clock-face mt-3 block -ml-[0.03em] break-words"
              style={{ fontSize: `clamp(2.5rem, ${Math.min(30, 150 / Math.max(...data.station.room.split(/\s+/).map((word) => word.length)))}cqw, 11rem)` }}>{data.station.room}</span>
          </span>
          <span className="mt-5 block text-2xl">{data.station.label}</span>
          {data.partners.length > 0 && <span className="mt-1 block text-lg font-normal tracking-normal">{paired(data)}</span>}
        </h1>
      ) : <h1 className="text-6xl text-textPrimary">Welcome</h1>}
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void act("judge.confirmName", { name });
        }}
      >
        <Field label="Your name as teams should see it">
          {(props) => (
            <Input {...props} className="h-16 border-line bg-surface px-4 text-2xl" maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          )}
        </Field>
        <Button type="submit" className="h-16 text-xl font-bold" loading={busy !== null} disabled={name.trim().length < 2}>
          Confirm name
        </Button>
      </form>
    </div>
  );
}

function Schedule({ data }: { data: JudgeView }) {
  const { visits, done, total, live } = data.lane;
  const current = visits.find((v) => v.status === "live") ?? visits.find((v) => v.status === "booked");
  const half = Math.ceil(visits.length / 2);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-8 lg:max-w-7xl lg:pt-8">
      <h1 className="flex flex-wrap items-baseline justify-between gap-x-6 text-4xl text-textPrimary">
        Schedule {total ? <span className="text-lg font-normal tracking-normal text-textSecondary">{done} of {total} done</span> : null}
      </h1>
      {!visits.length && <p className="mt-4 text-lg">No projects yet. They show up once organizers publish the schedule.</p>}
      {/* The whole day on one laptop screen, and one list on a phone. */}
      <div className="mt-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-12">
        {[visits.slice(0, half), visits.slice(half)].map((part, i) => part.length > 0 && (
          <ol key={i} start={i ? half + 1 : 1} className={cn("divide-y divide-border border-b border-border", i ? "lg:border-t" : "border-t")}>
            {part.map((v) => (
              <ProgramRow key={v.id} {...v} {...data.projects[v.projectId]} current={current === v} past={v.status === "done" || v.status === "no_show"}
                timer={v.status === "live" ? live?.timer : null}
                note={v.status === "held" ? "On hold" : v.status === "no_show" ? "Absent" :
                  v.status === "live" ? "On now" : current === v ? "Next" : undefined}>
                {(v.status === "done" || v.status === "live" || v.status === "booked") &&
                  <a href={`/judging/judge?project=${encodeURIComponent(v.projectId)}`}
                    className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Open project</a>}
              </ProgramRow>
            ))}
          </ol>
        ))}
      </div>
    </div>
  );
}

function PreviousDrafts({ cards, data, editableIds }: {
  cards: Scorecards;
  data: Data;
  editableIds?: Set<string>;
}) {
  const moved = cards.projectIds("general").filter((id) =>
    !editableIds?.has(id) && cards.read(id, "general").state !== "submitted",
  );
  return moved.map((id) => {
    // Show only the author's own text. A moved booking no longer grants project access.
    const { fields, refused, conflict } = cards.read(id, "general");
    return (
      <details key={id} className="mt-3 border-y border-border text-sm">
        <summary className="cursor-pointer py-2 font-medium text-textPrimary">
          Previous draft: {(data.station && data.projects[id]?.name) ?? data.cards.find((c) => c.projectId === id)?.projectName ?? "Offline notes"}
        </summary>
        <p>This draft is read-only. You can copy your notes here.</p>
        <dl className="my-3 space-y-2 break-words whitespace-pre-wrap">
          {data.rubric.map((row) => fields.scores[row.key] != null &&
            <div key={row.key}><dt>{row.label}</dt><dd>{fields.scores[row.key]} / {data.max}</dd></div>)}
          {fields.strength && <div><dt>What worked well?</dt><dd>{fields.strength}</dd></div>}
          {fields.suggestion && <div><dt>What could be better?</dt><dd>{fields.suggestion}</dd></div>}
          {fields.privateNote && <div><dt>Private notes</dt><dd>{fields.privateNote}</dd></div>}
        </dl>
        {(refused || conflict) && <Button variant="outline" onClick={() => cards.discard(id, "general")}>Discard local edits</Button>}
      </details>
    );
  });
}

function Desk({ cards, data, refresh, project }: {
  cards: Scorecards;
  data: JudgeView;
  refresh: () => Promise<void>;
  project?: string;
}) {
  const actions = useAct(refresh);
  const [picked, setPicked] = useState<string | null>(project ?? null);
  const [missingFor, setMissingFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [saved, setSaved] = useState<{ id: string; name: string; score: number | null } | null>(null);
  useEffect(() => {
    if (!saved) return;
    const timeout = setTimeout(() => setSaved(null), 5000);
    return () => clearTimeout(timeout);
  }, [saved]);

  const { lane } = data;
  const live = lane.visits.find((v) => v.status === "live") ?? null;
  const booked = lane.visits.filter((v) => v.status === "booked");
  const next = booked[0] ?? null;
  const pending = data.owed.filter((o) => {
    const card = cards.read(o.projectId, "general");
    return !card.submitted || card.state === "refused" || card.state === "conflict";
  });
  const owed = pending.filter((o) => o.projectId !== live?.projectId);
  const following = live ?? owed[0] ?? next ?? lane.visits.findLast((v) => v.status === "done");
  const editableIds = new Set([...data.scorable, ...booked.map((v) => v.projectId)]);
  const needsRecovery = (id: string) => {
    const { state } = cards.read(id, "general");
    return state === "refused" || state === "conflict";
  };
  const selected = picked && (lane.visits.some((v) => v.projectId === picked && ["booked","live","done"].includes(v.status))
    || data.scorable.includes(picked)) ? picked : null;
  const projectId = selected ?? following?.projectId ?? null;
  const visit = lane.visits.findLast((v) => v.projectId === projectId && ["booked","live","done"].includes(v.status));
  const info = projectId ? data.projects[projectId] : null;
  const name = visit?.name ?? info?.name ?? "Previous assignment";
  const outstanding = owed.filter((o) => o.projectId !== projectId);
  const ownCards = cards.projectIds("general");
  const trouble = ownCards.find((id) => id !== projectId && editableIds.has(id) && needsRecovery(id));
  const scorable = !!projectId && data.scorable.includes(projectId) && !data.closed;
  const card = projectId ? cards.read(projectId, "general") : null;

  // Pin the card before it mounts. A new live demo must never steal an unfinished score.
  if (!selected && projectId && scorable && !card?.submitted) setPicked(projectId);
  const editable = !!projectId && editableIds.has(projectId);

  const canRun = !data.timekeeper;
  const shown = (!!live && live.projectId === projectId) || (!live && next?.projectId === projectId);
  // Where "Save and next" goes: on through the queue, then back to what's owed.
  const target = (live && live.projectId !== projectId && !cards.read(live.projectId, "general").submitted ? live.projectId : next?.projectId)
    ?? outstanding[0]?.projectId ?? null;
  const filed = !!card?.submitted && card.stored;
  const bar = judgeBar({
    canRun,
    liveId: live?.projectId ?? null,
    shownId: projectId,
    scorable,
    filed,
    hasNext: !!target,
  });
  const lead = "h-12 min-w-0 flex-1 px-3 text-base font-bold leading-tight sm:flex-none sm:px-6 sm:text-lg lg:h-13";
  const other = "h-12 min-w-0 border-line px-3 text-base leading-tight sm:px-4 lg:h-13";

  const choose = (id: string) => {
    focusAfter("project-title", () => {
      setPicked(id);
      setMissingFor(null);
      setReading(false);
    });
    window.history.replaceState(null, "", "/judging/judge");
    window.scrollTo({ top: 0 });
  };

  async function saveAndNext() {
    if (!projectId || !card) return;
    if (!card.submitted) {
      if (missingRows(data.rubric, card.fields.scores).length) {
        setMissingFor(projectId);
        document.querySelector<HTMLInputElement>('main fieldset:has(input[type="radio"]):not(:has(input:checked)) input')?.focus();
        return;
      }
    }
    setSaving(true);
    if (!card.submitted) await cards.edit(projectId, "general", card.fields, true);
    const safe = await cards.secure(projectId, "general");
    setSaving(false);
    if (!safe) toast.error(NOT_SAVED);
    else {
      if (!card.submitted) {
        const score = data.rubric.length === 1 ? card.fields.scores[data.rubric[0].key] : null;
        setSaved({ id: projectId, name, score: score ?? null });
      }
      if (target) choose(target);
    }
  }

  // Submitted, but only this device has it. The receipt says so first, then this stays until it's sent.
  const unsent = ownCards.filter((id) => {
    const own = cards.read(id, "general");
    return id !== projectId && id !== saved?.id && own.submitted && own.state === "device";
  }).length;
  const alert = trouble ? (
    <button type="button" className="min-h-11 text-left font-bold text-error underline underline-offset-4"
      onClick={() => choose(trouble)}>Check unsent score for {data.projects[trouble]?.name ?? "previous team"}</button>
  ) : outstanding.length > 0 && !data.closed ? (
    <button type="button" className="min-h-11 text-left font-bold underline underline-offset-4"
      onClick={() => choose(outstanding[0].projectId)}>{outstanding.length} left to score</button>
  ) : null;

  // Says where the score really is. One that needs a decision gets the alert above instead.
  const sent = saved ? cards.read(saved.id, "general").state : null;
  const receipt = saved && sent !== "conflict" && sent !== "refused" ? {
    state: `${sent === "submitted" ? "Submitted" : sent === "saving" ? "Sending" : "Waiting to send"}${saved.score != null ? ` ${saved.score}` : ""}`,
    name: saved.name,
    done: sent === "submitted",
  } : null;
  const waiting = !bar.save && visit?.status === "booked" && !data.closed;
  // A judge who also runs the clock has three buttons. On a phone the score keeps a row to itself,
  // and on a short one they share it, so the sheet stays in view. Words always get their own row,
  // so a second tap on Save lands on them and not on End.
  const crowded = canRun && !!(live ?? next) && (bar.save || waiting);
  // The last place on the bar belongs to the score. When there's nothing to save it holds words,
  // so a second tap never lands on a button that slid in.
  const last = "sm:w-52 sm:flex-none";
  const buttons = (
    <div className={cn("flex items-center gap-2 sm:max-lg:justify-end",
      crowded && bar.save && "tiny:flex-nowrap! tiny:*:basis-0! tiny:*:px-2! tiny:*:text-sm! tiny:*:not-last:flex-none!",
      crowded && "max-sm:flex-wrap max-sm:*:flex-1 max-sm:*:last:basis-full")}>
      <ClockControls {...actions} live={live} next={next} timer={lane.live?.timer} keeper={data.timekeeper} canRun={canRun} className={other} />
      {canRun && !live && next ? (
        <StartDemo {...actions} visit={next} label={shown ? "Start demo" : "Start next"}
          className={bar.save && !filed ? other : lead} variant={bar.save && !filed ? "outline" : "default"} />
      ) : bar.finish && live && lane.live?.timer ? (
        <FinishDemo key={live.id} {...actions} visit={live} timer={lane.live.timer} label={shown ? "End demo" : "End live demo"}
          lead={bar.lead === "finish"} className={cn(bar.lead === "finish" ? lead : other, "border-line sm:w-40 sm:flex-none sm:px-3")} />
      ) : null}
      {bar.save && card ? (
        <Button className={cn(bar.lead === "save" ? lead : other, last)} variant={bar.lead === "save" ? "default" : "outline"}
          disabled={card.state === "conflict" || card.state === "refused" || !cards.ready}
          loading={saving} onClick={saveAndNext}>
          {filed ? "Next team" : target ? "Save and next" : "Save"}
        </Button>
      ) : !live && !next && !pending.length && lane.done > 0 ? (
        <Button asChild className={lead}><a href={data.closed ? "/judging/judge/finals" : "/judging/judge/picks"}>
          {data.closed ? "View finals" : "Select finalists"}
        </a></Button>
      ) : waiting ? (
        <div className={cn("flex h-12 min-w-0 flex-1 items-center text-base leading-tight sm:pl-3", last)}>
          {receipt ? <Receipt {...receipt} /> : <p>Submit once they start</p>}
        </div>
      ) : null}
    </div>
  );
  const barClass = "fixed inset-x-0 bottom-0 z-20 px-4 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 lg:min-h-24 lg:py-3";
  // Three buttons leave the clock no room beside them until there's a laptop's width.
  const barInner = cn("flex flex-col gap-2 lg:min-h-18", canRun ? "lg:flex-row lg:items-center lg:gap-8" : "md:flex-row md:items-center md:gap-8");

  return (
    <>
      {projectId && card ? (
        <article className="flex min-h-[calc(100dvh-6.5rem)] flex-col lg:grid lg:min-h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,1fr)_minmax(28rem,36rem)]">
          <div className="w-full px-4 pt-5 tiny:pt-3 sm:px-8 md:max-lg:mx-auto md:max-lg:max-w-3xl lg:px-10 lg:pt-9 lg:pb-32">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-6">
              <p className="flex min-h-11 items-center text-lg tiny:min-h-6 tiny:text-base">{visit?.status === "live" ? "On now" :
                visit?.status === "booked" ? <>Presents at&nbsp;<Time at={visit.startAt} /></> : "Finished"}</p>
              {unsent > 0 && <p className="flex min-h-11 items-center font-bold text-textPrimary">{unsent} {unsent === 1 ? "score" : "scores"} waiting to send</p>}
              {alert}
            </div>
            <h1 id="project-title" tabIndex={-1} className={cn("outline-none text-[clamp(2.25rem,4.4vw,4.25rem)] tiny:text-3xl leading-[1.02] text-balance break-words text-textPrimary", name.length > 30 && "tiny:text-2xl")}>{name}</h1>
            <p className="mt-3 max-w-[38ch] text-lg tiny:mt-1 tiny:line-clamp-2 tiny:text-base tiny:leading-snug text-pretty text-textPrimary lg:text-2xl lg:leading-snug">{visit?.summary || info?.summary}</p>
            <div className="mt-2 flex items-center gap-6 tiny:mt-0 tiny:gap-4 lg:hidden">
              <Devpost name={name ?? "project"} href={info?.devpost} className="underline" />
              <button type="button" aria-expanded={reading} onClick={() => setReading(!reading)}
                className="flex min-h-11 items-center gap-1 font-bold text-textPrimary underline underline-offset-4">
                Write-up and team <ChevronDown aria-hidden className={cn("size-4 transition-transform", reading && "rotate-180")} />
              </button>
            </div>
            {/* Beside the sheet on a laptop, one tap away on a phone. */}
            <div className={cn("pb-5 tiny:pb-2 lg:mt-2", !reading && "max-lg:hidden")}>
              <ProjectPanel key={projectId} projectId={projectId} title={false}
                devpost={<Devpost name={name ?? "project"} href={info?.devpost} className="underline" />} />
            </div>
            <PreviousDrafts cards={cards} data={data} editableIds={editableIds} />
          </div>
          <section aria-label="Your sheet" className="mt-4 flex-1 bg-surface tiny:mt-0 lg:mt-0">
            {/* Its own pane on a laptop, between the header and the bar, so it stays put beside a long write-up. */}
            <div className={cn("px-4 pt-6 pb-60 tiny:pt-2 sm:px-8 md:max-lg:mx-auto md:max-lg:max-w-3xl lg:sticky lg:top-14 lg:max-h-[calc(100dvh-3.5rem-var(--notice)-6.5rem)] lg:overflow-y-auto lg:pt-8 lg:pb-8", !canRun && "md:max-lg:pb-32")}
              onFocusCapture={() => setPicked(projectId)}>
              {data.closed && <p className="mb-4 text-lg font-bold text-textPrimary">Scoring has closed.</p>}
              {cards.ready && editable ? (
                <Scorecard key={projectId} projectId={projectId} rubric="general" rows={data.rubric} max={data.max}
                  cards={cards} disabled={data.closed || saving} showMissing={missingFor === projectId} />
              ) : cards.ready ? <p>You weren’t on this panel.</p> : <p>Loading notes…</p>}
              <div className="mt-2 min-h-6"><SaveState card={card} className={card.state === "submitted" ? "text-textPrimary" : undefined} /></div>
            </div>
          </section>
        </article>
      ) : (
        <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-8">
          <h1 className="text-5xl text-textPrimary">No projects yet</h1>
          <p className="mt-3 text-lg">They show up here once organizers publish the schedule.</p>
          <PreviousDrafts cards={cards} data={data} editableIds={editableIds} />
        </div>
      )}
      <footer>
        <p role="status" className="sr-only">{receipt && `${receipt.state}, ${receipt.name}`}</p>
        {live && lane.live?.timer ? (
          <PhaseField clock={lane.live.timer} startAt={live.startAt} className={cn(barClass, "pt-6 lg:min-h-26 lg:pt-6 lg:pb-2")}>
            <PhaseSteps clock={lane.live.timer} startAt={live.startAt} className="absolute inset-x-4 top-2.5 sm:inset-x-6" />
            <div className={barInner}>
              <LiveClock visit={live} timer={lane.live.timer} away={live.projectId !== projectId}
                next={next} onReturn={() => choose(live.projectId)} />
              {receipt && !waiting ? <Receipt {...receipt} /> : null}
              {buttons}
            </div>
          </PhaseField>
        ) : (
          <div className={cn(barClass, "border-t border-border bg-surface")}>
            <div className={barInner}>
              <div className="min-w-0 flex-1 text-textPrimary">
                {next ? (
                  <button type="button" className="flex w-full min-w-0 items-center gap-4 text-left" onClick={() => choose(next.projectId)}>
                    <Until at={next.startAt} />
                    <span className="min-w-0 leading-tight">
                      <span className="block text-sm">Next, at <Time at={next.startAt} /></span>
                      <span className="block truncate text-lg font-bold">{next.name}</span>
                    </span>
                  </button>
                ) : <p className="text-lg font-bold">{lane.total && lane.done === lane.total ? "All demos finished" : "No upcoming demos"}</p>}
              </div>
              {receipt && !waiting ? <Receipt {...receipt} /> : null}
              {buttons}
            </div>
          </div>
        )}
      </footer>
    </>
  );
}

/** Where the score just went, for the few seconds someone wonders. */
function Receipt({ state, name, done }: { state: string; name: string; done: boolean }) {
  return (
    <p aria-hidden className="min-w-0 text-base leading-tight text-textPrimary">
      <span className="flex items-center gap-1.5 text-lg font-bold">
        {done && <Check className="size-5 shrink-0" strokeWidth={3} />} {state}
      </span>
      <span className="block truncate">{name}</span>
    </p>
  );
}

const barDigits = "shrink-0 text-5xl min-[380px]:text-6xl lg:text-7xl";

/** Counts down to a start, then up from it. */
function Until({ at }: { at: string }) {
  const left = Date.parse(at) - useNow(500);
  return <Digits className={barDigits} text={left > 0 ? formatCountdown(left) : `+${formatCountdown(-left)}`} />;
}

function LiveClock({
  visit,
  timer,
  away,
  next,
  onReturn,
}: {
  visit: LaneVisit;
  timer: NonNullable<NonNullable<JudgeView["lane"]["live"]>["timer"]>;
  away: boolean;
  next: LaneVisit | null;
  onReturn: () => void;
}) {
  const running = { clock: timer, startAt: visit.startAt };
  const { current } = useClock(timer, visit.startAt);
  const sound = useChimes(current?.key ?? null);
  const stale = useStale();
  return (
    <div className="flex min-w-0 flex-1 items-center gap-4 tiny:gap-3">
      <PhaseDigits {...running} className={barDigits} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <PhaseName {...running} className="text-xl font-bold lg:text-2xl" />
          <OfflineNote className="text-sm max-sm:font-medium max-sm:[&>svg]:hidden" />
        </div>
        {away ? (
          // A full touch target that doesn't push the words apart.
          <button type="button" className="relative block max-w-full text-left font-bold underline underline-offset-4 after:absolute after:inset-x-0 after:-top-4 after:-bottom-2" onClick={onReturn}>
            <span className="line-clamp-2 break-words">Now: {visit.name}</span>
          </button>
        ) : stale ? null : <p className="line-clamp-2 break-words tiny:text-sm">{next ? `Next: ${next.name}` : "Last demo"}</p>}
      </div>
      <SoundSwitch {...sound} />
    </div>
  );
}

export function SoundSwitch({ on, toggle }: { on: boolean; toggle: () => void }) {
  const Icon = on ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="Sound at each phase"
      onClick={toggle}
      className="grid size-11 shrink-0 place-items-center rounded-lg text-textMuted hover:bg-wash hover:text-textPrimary"
    >
      <Icon className="size-6" />
    </button>
  );
}
