"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowUpRight, Check, ChevronUp, X } from "lucide-react";
import { toast } from "sonner";

import {
  useAct,
  useSnapshot,
  type Initial,
} from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { PicksView } from "@/lib/judging/snapshots/judge";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

import { useChange } from "../bits";
import { Frame } from "../Frame";
import { JUDGE_LINKS, Place } from "./Judge";
import { ScoreSync } from "./Scorecard";

type Data = PicksView | { station: null };

export function Picks({
  viewer,
  initial,
}: {
  viewer: Viewer;
  initial: Initial<Data>;
}) {
  const live = useSnapshot<Data>("/api/judging/view/picks", initial, 1500);
  const { data } = live;
  return (
    <Frame
      viewer={viewer}
      live={live}
      links={JUDGE_LINKS}
      place={data.station ? <Place room={data.station.name} pair={data.pair} /> : null}
      className="mx-auto w-full max-w-7xl px-4 pt-6 pb-56 max-[380px]:pb-64 sm:px-8 lg:pb-36 lg:pt-8"
    >
      <ScoreSync viewer={viewer} />
      {data.station ? (
        <Selection
          key={data.station.id}
          data={data}
          refresh={live.refresh}
          onSaved={(revision, selected) => {
            // A poll may have superseded the post-save refresh.
            live.setData((current) =>
              current.station && current.station.id === data.station.id && current.revision < revision
                ? { ...current, selected, revision, judges: current.judges.map((j) => ({ ...j, approved: false })) }
                : current,
            );
          }}
        />
      ) : (
        <h1 className="text-textPrimary py-10 text-5xl">No room yet</h1>
      )}
    </Frame>
  );
}

function Selection({
  data,
  refresh,
  onSaved,
}: {
  data: PicksView;
  refresh: () => Promise<void>;
  onSaved: (revision: number, selected: string[]) => void;
}) {
  const { act, busy } = useAct(refresh);
  const { station, judges, revision, submitted, closed } = data;
  const [draft, setDraft] = useState<string[] | null>(null);
  const queued = useRef<string[] | null>(null);
  const selected = draft ?? data.selected;
  const saved = !draft && judges.some((j) => j.mine && j.approved);
  const count = draft ? 0 : judges.filter((j) => j.approved).length;
  const teams = data.options.filter((t) => selected.includes(t.projectId));
  const request = { roomId: station.id, revision, projectIds: selected };
  // Changing the picks takes back everyone's approval, so that waits for a yes.
  // The yes only counts for the picks it was asked about.
  const [changing, setChanging] = useState<{ projectId: string; revision: number } | null>(null);
  const asking = changing?.revision === revision;
  const opener = useRef<Element | null>(null);
  useChange(revision, (now, before) => {
    if (changing?.revision === before) toast("Someone else just changed the picks.");
  });
  async function toggle(projectId: string, sure = false) {
    if (locked || over) return;
    if (!sure && !queued.current && count) {
      opener.current = document.activeElement;
      return setChanging({ projectId, revision });
    }
    // Show quick taps immediately, but serialize writes against the exact room revision.
    const current = queued.current ?? selected;
    if (current.length === 2 && !current.includes(projectId)) return;
    const next = current.includes(projectId)
      ? current.filter((id) => id !== projectId)
      : [...current, projectId];
    const saving = !!queued.current;
    queued.current = next;
    flushSync(() => setDraft(next));
    // Its remove button just went, so focus stays with the slot it leaves.
    if (document.activeElement === document.body) document.getElementById("empty-slot")?.focus();
    if (saving) return;

    let base = revision;
    try {
      for (;;) {
        const projectIds: string[] = queued.current;
        const sent = await act("pick.select", { roomId: station.id, revision: base, projectIds });
        if (!sent.ok) break;
        base = sent.result.revision;
        onSaved(base, projectIds);
        if (queued.current === projectIds) break;
      }
    } finally {
      queued.current = null;
      setDraft(null);
    }
  }

  const over = submitted || closed;
  // Anyone watching sees the last circle land before the page moves on.
  const [watching] = useState(!over);
  const landing = submitted && watching;
  useEffect(() => {
    if (!over) return;
    const go = setTimeout(() => window.location.replace("/judging/judge/finals"), landing ? 1800 : 0);
    return () => clearTimeout(go);
  }, [over, landing]);

  if (over && !landing) return <p role="status">Opening finals…</p>;
  const locked = busy === "pick.submit";
  const slot = "bg-primary text-onPrimary flex h-14 min-w-0 items-center gap-2 rounded-lg px-3 text-left font-bold sm:text-lg";
  return (
    <>
      <h1 id="picks-title" tabIndex={-1} className="text-textPrimary mb-5 text-4xl text-balance outline-none">Select your two finalists</h1>
      {!data.options.length && <p className="text-lg">Projects appear here as teams present.</p>}
      <fieldset
        aria-busy={!!busy}
        className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3 [&_a]:scroll-mb-56 [&_input]:scroll-mb-56"
      >
        <legend className="sr-only">Room picks</legend>
        {data.options.map(({ projectId, name, devpost }) => {
          const picked = selected.includes(projectId);
          const full = !picked && selected.length === 2;
          return (
            <div
              key={projectId}
              className={cn(
                "border-border flex items-center border-b",
                picked ? "bg-primary text-onPrimary" : full ? "text-textMuted" : "text-textPrimary hover:bg-wash",
              )}
            >
              <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2 text-lg leading-snug has-disabled:cursor-default has-focus-visible:outline-3 has-focus-visible:-outline-offset-3">
                <input
                  id={`pick-${projectId}`}
                  type="checkbox"
                  className="sr-only"
                  checked={picked}
                  disabled={locked || full || over}
                  onChange={() => toggle(projectId)}
                />
                <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-md", !picked && "border-line border-2", full && "opacity-40")}>
                  {picked && <Check className="size-6" strokeWidth={3} />}
                </span>
                <span className={cn("min-w-0 flex-1 break-words", picked && "font-bold")}>{name}</span>
              </label>
              {devpost && (
                <a
                  href={devpost}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Devpost for ${name} (new tab)`}
                  title="Devpost"
                  className="grid size-12 shrink-0 place-items-center"
                >
                  <ArrowUpRight className="size-5" aria-hidden />
                </a>
              )}
            </div>
          );
        })}
      </fieldset>
      <Dialog open={asking} onOpenChange={(open) => !open && setChanging(null)}>
        <DialogContent onOpenAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById("keep-picks")?.focus();
          }}
          onCloseAutoFocus={() => {
            // Its own control may be gone or full by now.
            const from = opener.current;
            const back = from?.isConnected && from.matches("input:enabled, button:enabled") ? from as HTMLElement : document.getElementById("empty-slot") ?? document.getElementById("picks-title");
            back?.focus();
          }}
          className="max-sm:top-auto max-sm:bottom-4 max-sm:translate-y-0">
          <DialogTitle className="text-textPrimary pr-8 text-2xl">Change the room’s picks?</DialogTitle>
          <DialogDescription className="text-textSecondary text-base">Everyone will need to submit again.</DialogDescription>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row-reverse sm:*:flex-1">
            <Button variant="outline" className="border-line h-14 text-lg" onClick={() => { setChanging(null); void toggle(changing!.projectId, true); }}>Change picks</Button>
            <Button id="keep-picks" className="h-14 text-lg font-bold" onClick={() => setChanging(null)}>Keep picks</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Bottom className="lg:flex-row lg:items-center lg:gap-8">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
          {[0, 1].map((i) => {
            const team = teams[i];
            return team && over ? (
              <p key={team.projectId} className={slot}><span className="line-clamp-2 min-w-0 leading-tight break-words">{team.name}</span></p>
            ) : team ? (
              <button
                type="button"
                key={team.projectId}
                disabled={locked}
                aria-label={`Remove ${team.name} from picks`}
                onClick={() => toggle(team.projectId)}
                className={slot}
              >
                <span className="line-clamp-2 min-w-0 flex-1 leading-tight break-words">{team.name}</span>
                <X className="size-5 shrink-0" aria-hidden />
              </button>
            ) : (
              <p key={i} id={i === teams.length ? "empty-slot" : undefined} tabIndex={-1} className="border-line text-textMuted focus-visible:outline-primary flex focus-visible:outline-3 focus-visible:outline-offset-2 h-14 items-center rounded-lg border-2 border-dashed px-3 sm:text-lg">
                {i ? "Second pick" : "First pick"}
              </p>
            );
          })}
        </div>
        <div className="flex items-center gap-x-4 gap-y-2 max-[380px]:flex-wrap">
          <details className="group relative min-w-0 flex-1 max-[380px]:basis-full">
            <summary className="flex min-h-14 cursor-pointer list-none flex-col justify-center [&::-webkit-details-marker]:hidden">
              <span className="flex flex-wrap gap-1 sm:gap-1.5" aria-hidden>
                {judges.map((judge, i) => (
                  <Approval key={i} on={!draft && judge.approved} mine={judge.mine} />
                ))}
              </span>
              <span className="text-textPrimary mt-1 flex items-center gap-1 text-sm whitespace-nowrap underline decoration-dotted underline-offset-4" role="status">
                {data.pending ? "Opens after the last demo" : landing ? `All ${judges.length} submitted` : `${count} of ${judges.length} submitted`}
                <ChevronUp aria-hidden className="size-4 transition-transform group-open:rotate-180" />
              </span>
              <span className="sr-only">Show judges</span>
            </summary>
            <ul className="border-line bg-surface text-textPrimary absolute bottom-full z-10 mb-3 max-h-[40dvh] w-72 max-w-[80vw] overflow-auto rounded-lg border p-4">
              {judges.map((j, index) => (
                <li key={index} className="flex justify-between gap-3 py-1">
                  <span className="min-w-0 break-words">
                    {j.name}
                    {j.mine && " (you)"}
                  </span>
                  <span className={cn(!draft && j.approved && "font-bold")}>{!draft && j.approved ? "Submitted" : "Waiting"}</span>
                </li>
              ))}
            </ul>
          </details>
          <Button
            className="h-14 w-36 text-lg leading-tight font-bold max-[380px]:h-12 max-[380px]:flex-1 sm:w-48"
            aria-live="polite"
            disabled={data.pending || selected.length !== 2 || saved || over || !!busy || !!draft}
            loading={busy === "pick.submit"}
            onClick={() => act("pick.submit", request)}
          >
            {landing ? "Opening finals…" : busy === "pick.select" ? "Saving…" : saved ? "Submitted" : "Submit"}
          </Button>
        </div>
      </Bottom>
    </>
  );
}

/** One circle a judge. The list goes through when every circle is full. */
function Approval({ on, mine }: { on: boolean; mine: boolean }) {
  return (
    <span className={cn("border-line grid size-7 place-items-center rounded-full border-2 sm:size-8", mine && "border-primary border-[3px]")}>
      {on && (
        <span className="approve-in bg-primary text-onPrimary -m-1 grid size-7 place-items-center rounded-full sm:size-8">
          <Check className="size-5" strokeWidth={3} />
        </span>
      )}
    </span>
  );
}

export function Bottom({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className="border-border bg-surface fixed inset-x-0 bottom-0 z-20 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8 md:py-5">
      <div className={cn("mx-auto flex max-w-[76rem] flex-col gap-3", className)}>{children}</div>
    </div>
  );
}
