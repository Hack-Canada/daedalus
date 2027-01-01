"use client";

import { WifiOff } from "lucide-react";

import { useNow, useStale } from "@/lib/judging/client/snapshot";
import { PHASE_NAMES, readClock, type Clock } from "@/lib/judging/client/timer";
import { formatCountdown, formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";

import { useClock } from "./bits";

type Running = { clock: Clock; startAt: string };

/** Hour and minute. Everyone in the room knows which half of the day it is. */
export function Time({ at, className }: { at: string; className?: string }) {
  const [clock, half] = formatTime(at).split(" ");
  return (
    <time dateTime={at} className={cn("tabular-nums", className)}>
      {clock}
      <span className="sr-only"> {half}</span>
    </time>
  );
}

/**
 * A surface in the colour of the running phase. Judges and the timekeeper see
 * the same change at the same moment. With `drain` it empties as time runs out.
 * Without a clock it's a plain wrapper, so a row keeps its focus as it lights up.
 */
export function PhaseField({
  clock,
  startAt,
  drain,
  className,
  children,
}: { clock?: Clock | null; startAt: string; drain?: boolean; className?: string; children: React.ReactNode }) {
  const now = useNow(clock ? 250 : 60_000);
  const read = clock ? readClock(clock, Date.parse(clock.startedAt ?? startAt), now) : null;
  const current = read?.current;
  const left = !drain ? 1 : current ? 1 - read.parts.find((p) => p.key === current.key)!.done : 0;
  return (
    <div data-phase={read ? current?.key ?? "over" : undefined} className={className} suppressHydrationWarning>
      {read ? <div aria-hidden data-level style={{ transform: `scaleY(${left})` }} suppressHydrationWarning /> : null}
      {children}
    </div>
  );
}

/** Time left in the phase, or how far over it has run. */
export function PhaseDigits({ clock, startAt, fill, className }: Running & { fill?: boolean; className?: string }) {
  const { leftMs, overMs } = useClock(clock, startAt);
  return <Digits fill={fill} className={className} text={overMs ? `+${formatCountdown(overMs)}` : formatCountdown(leftMs)} />;
}

/**
 * Clock figures. With `fill` they are as large as their container allows, so
 * the parent needs a size container.
 */
export function Digits({ text, fill, className }: { text: string; fill?: boolean; className?: string }) {
  // Radio Canada's narrow figures are all half an em wide, and a colon a quarter.
  const ems = [...text].reduce((sum, c) => sum + (c === ":" ? 0.25 : 0.5), 0);
  return (
    <span
      className={cn("clock-face block whitespace-nowrap", className)}
      // Figures only use part of the line, so the height can run past the box.
      style={fill ? { fontSize: `min(${(100 / ems).toFixed(1)}cqw, 130cqh)`, marginLeft: "-0.02em" } : undefined}
      suppressHydrationWarning
    >
      {text}
    </span>
  );
}

/** Announced when it changes, for anyone not watching the colour. */
export function PhaseName({ clock, startAt, className }: Running & { className?: string }) {
  const { current } = useClock(clock, startAt);
  return <span aria-live="polite" className={className}>{current ? PHASE_NAMES[current.key] : "Over time"}</span>;
}

/** The clock keeps counting from what it last heard, so this sits beside it. */
export function OfflineNote({ className }: { className?: string }) {
  return useStale() ? (
    <p className={cn("flex items-center gap-1.5 font-bold", className)}>
      <WifiOff aria-hidden className="size-[1.2em] shrink-0" strokeWidth={2.5} /> Offline, time may be off
    </p>
  ) : null;
}

/** What the running phase leads into. */
export function PhaseAfter({ clock, startAt, className }: Running & { className?: string }) {
  const { parts, current } = useClock(clock, startAt);
  const after = parts[parts.findIndex((p) => p.key === current?.key) + 1];
  return current && after ? <span className={className}>then {PHASE_NAMES[after.key].toLowerCase()}</span> : null;
}

/** The whole demo to scale. */
export function PhaseSteps({ clock, startAt, names, className }: Running & { names?: boolean; className?: string }) {
  const { parts, current } = useClock(clock, startAt);
  return (
    <div aria-hidden className={cn("flex gap-1.5", className)} suppressHydrationWarning>
      {parts.map((part) => (
        <div key={part.key} className="min-w-0" style={{ flexGrow: part.length, flexBasis: 0 }}>
          <div className="h-1.5 overflow-hidden rounded-full bg-current/25">
            <div className="h-full origin-left bg-current" style={{ transform: `scaleX(${part.done})` }} suppressHydrationWarning />
          </div>
          {/* Short phases can't hold their name on a phone. PhaseAfter says what's coming there. */}
          {names ? <p className={cn("mt-1.5 text-base max-md:hidden", part.key === current?.key && "font-bold")}>{PHASE_NAMES[part.key]}</p> : null}
        </div>
      ))}
    </div>
  );
}
