"use client";

import { useEffect, useState } from "react";

import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { PlanView, SetupView } from "@/lib/judging/snapshots/ops";
import { formatDay, formatTime, fromToronto, toTorontoInput } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Frame } from "../Frame";
import { OPS_LINKS } from "./Live";
import { Pairs } from "./Pairs";
import { People } from "./People";
import { Places } from "./Places";
import { Rules } from "./Rules";
import { Sponsors } from "./Sponsors";

export type SetupProps = { data: SetupView } & ReturnType<typeof useAct>;

const TABS = [
  ["schedule", "Schedule"],
  ["judges", "Judges"],
  ["rooms", "Rooms"],
  ["sponsors", "Sponsors"],
  ["people", "Access"],
  ["rules", "Rules and times"],
] as const;
type Tab = (typeof TABS)[number][0];

export function Setup({ viewer, initial, tab: first }: { viewer: Viewer; initial: Initial<SetupView>; tab: string }) {
  const live = useSnapshot<SetupView>("/api/judging/view/setup", initial, 6000);
  const actions = useAct(live.refresh);
  const [tab, setTab] = useState<Tab>(TABS.some(([key]) => key === first) ? (first as Tab) : "schedule");
  const props = { data: live.data, ...actions };
  const open = (next: Tab) => {
    setTab(next);
    window.history.replaceState(null, "", `?tab=${next}`);
  };
  const waiting = live.data.rules.filter((r) => !r.approved).length;
  return (
    <Frame viewer={viewer} live={live} links={OPS_LINKS} className="mx-auto w-full max-w-6xl px-4 pt-5 pb-20 sm:px-6 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10">
      <nav aria-label="Setup" className="-mx-4 mb-6 flex overflow-x-auto px-4 lg:mx-0 lg:mb-0 lg:flex-col lg:px-0">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={tab === key || undefined}
            onClick={() => open(key)}
            className={cn(
              "min-h-11 shrink-0 rounded-lg px-3 text-left font-medium whitespace-nowrap text-textMuted hover:text-textPrimary",
              tab === key && "bg-brandSoft text-textPrimary",
            )}
          >
            {label}
            {key === "rules" && waiting ? <span className="ml-2 text-sm text-goldInk">{waiting}</span> : null}
          </button>
        ))}
      </nav>
      <div className="min-w-0">
        {tab === "schedule" ? <Schedule {...props} onTab={open} /> : null}
        {tab === "judges" ? <Pairs {...props} /> : null}
        {tab === "rooms" ? <Places {...props} /> : null}
        {tab === "sponsors" ? <Sponsors {...props} /> : null}
        {tab === "people" ? <People {...props} /> : null}
        {tab === "rules" ? <Rules {...props} /> : null}
      </div>
    </Frame>
  );
}

function Schedule({ data, act, busy, onTab }: SetupProps & { onTab: (tab: Tab) => void }) {
  const planned = data.times.find((t) => t.key === "judgingStartAt")!.at;
  const [now, setNow] = useState(false);
  const [local, setLocal] = useState(toTorontoInput(planned));
  const [plan, setPlan] = useState<{ key: string; view: PlanView | null; error: string } | null>(null);
  const at = /T\d{2}:\d{2}/.test(local) ? fromToronto(local).toISOString() : "";
  const key = `${now ? "" : `startAt=${at}`}&r=${data.revision}`;

  useEffect(() => {
    if (data.started) return;
    let stopped = false;
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/judging/view/plan?${key}`, { cache: "no-store" });
        const body = await res.json();
        if (!stopped) setPlan({ key, view: res.ok ? body : null, error: res.ok ? "" : body.message });
      } catch {
        if (!stopped) setPlan({ key, view: null, error: "No connection. Try again." });
      }
    }, 250);
    return () => {
      stopped = true;
      clearTimeout(id);
    };
  }, [key, data.started]);

  if (data.started)
    return (
      <>
        <h1 className="text-4xl text-textPrimary">Judging has started</h1>
        <p className="mt-2">Move demos, delay rooms and book late teams from the live board.</p>
        <Button asChild className="mt-5 h-12 text-base">
          <a href="/judging/ops">Open live board</a>
        </Button>
      </>
    );

  const view = plan?.key === key ? plan.view : null;
  const blocked = data.rules.filter((r) => !r.approved && (r.key === "timing" || r.key === "walking"));
  const late = view?.finishAt && view.finishAt > view.dueAt;
  return (
    <>
      <h1 className="text-4xl text-textPrimary">{data.published ? "Schedule is published" : "Build the schedule"}</h1>
      <p className="mt-1">
        {data.submitted} teams submitted{data.drafts ? `, ${data.drafts} still in draft` : ""}
      </p>

      <fieldset className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
        <legend className="mb-2 font-medium text-textPrimary">First demo</legend>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="when" className="size-5 accent-primary" checked={!now} onChange={() => setNow(false)} />
          <span className="sr-only">At a set time</span>
          <Input type="datetime-local" aria-label="Start time" className="h-11 w-60" value={local} onFocus={() => setNow(false)} onChange={(e) => setLocal(e.target.value)} />
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="when" className="size-5 accent-primary" checked={now} onChange={() => setNow(true)} />
          As soon as possible
        </label>
      </fieldset>

      {view ? (
        <>
          <p className="mt-6 font-display text-5xl text-textPrimary">
            {formatTime(view.startAt)} to {view.finishAt ? formatTime(view.finishAt) : "–"}
          </p>
          <p className={cn("mt-1", late ? "text-goldInk" : "text-textMuted")}>
            {formatDay(view.startAt)}
            {late ? `. That's past the ${formatTime(view.dueAt)} target` : ""}
          </p>
          {view.unplaced.length ? (
            <p role="alert" className="mt-3 font-medium text-error">
              {view.unplaced.length} {view.unplaced.length === 1 ? "team doesn't" : "teams don't"} fit before {formatTime(view.lastAt)}. Add a pair, start
              earlier, or change the last demo time.
            </p>
          ) : null}
          <ul className="mt-5 grid gap-x-10 border-t border-border sm:grid-cols-2">
            {view.lanes.map((lane) => (
              <li key={lane.stationId} className="flex justify-between gap-4 border-b border-border py-2">
                <span className="text-textPrimary">{lane.place}</span>
                <span className="tabular-nums">
                  {lane.count} {lane.count === 1 ? "demo" : "demos"}
                  {lane.finishAt ? `, ends ${formatTime(lane.finishAt)}` : ""}
                </span>
              </li>
            ))}
          </ul>
          {view.lanes.length ? null : (
            <button type="button" className="mt-3 min-h-11 font-medium text-primary underline underline-offset-4" onClick={() => onTab("judges")}>
              Pair up judges first
            </button>
          )}
        </>
      ) : (
        <p className={cn("mt-6", plan?.error ? "text-error" : "text-textMuted")} role="status">
          {plan?.key === key && plan.error ? plan.error : "Working it out"}
        </p>
      )}

      {blocked.length ? (
        <button type="button" className="mt-6 block min-h-11 text-left font-medium text-goldInk underline underline-offset-4" onClick={() => onTab("rules")}>
          {blocked.map((r) => r.label).join(" and ")} {blocked.length === 1 ? "needs" : "need"} approval
        </button>
      ) : null}
      <Button
        className="mt-4 h-14 px-8 text-lg"
        disabled={!view || !view.lanes.length || !view.teams}
        loading={busy === "schedule.publish"}
        onClick={() => {
          const missing = view!.unplaced.length;
          const question = data.published
            ? "Replace the published times? Every team is told their new slot."
            : missing
              ? `Publish without ${missing} teams? They'll be listed on the live board.`
              : null;
          if (question && !window.confirm(question)) return;
          void act("schedule.publish", { startAt: now ? null : at, revision: view!.revision, acceptUnplaced: missing }, { done: "Schedule published" });
        }}
      >
        {data.published ? "Publish again" : "Publish schedule"}
      </Button>
      <p className="mt-2 text-sm text-textMuted">
        Teams see it at {formatTime(data.times.find((t) => t.key === "schedulePublishAt")!.at)}.{" "}
        {data.published ? (
          <a href="/judging/ops/sheets" className="text-primary underline underline-offset-4">
            Paper score sheets
          </a>
        ) : null}
      </p>
    </>
  );
}

export function Heading({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-4xl text-textPrimary">{children}</h1>
      {action}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-lg font-medium text-textPrimary">{title}</h2>
      {children}
    </section>
  );
}
