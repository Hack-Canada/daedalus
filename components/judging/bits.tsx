"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { flushSync } from "react-dom";

import { useNow } from "@/lib/judging/client/snapshot";
import { PHASE_NAMES, readClock, type Clock } from "@/lib/judging/client/timer";
import { formatCountdown } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

/** Counts down to a moment. Server time, so every screen agrees. */
export function Countdown({ to, className }: { to: string; className?: string }) {
  const now = useNow(500);
  return (
    <span className={cn("tabular-nums", className)} suppressHydrationWarning>
      {formatCountdown(Date.parse(to) - now)}
    </span>
  );
}

/** Focus follows what changed: the team that moved, or the title of what opened. */
export function focusAfter(id: string, change: () => void) {
  flushSync(change);
  document.getElementById(id)?.focus({ preventScroll: true });
}

export function useClock(clock: Clock, startAt: string) {
  const now = useNow(250);
  return readClock(clock, Date.parse(clock.startedAt ?? startAt), now);
}

/**
 * The slot, drawn to scale and filling as it runs. The same bar appears on
 * every screen, so a judge, a timekeeper and the hallway read one clock.
 */
export function Strip({
  clock,
  startAt,
  className,
  names = false,
}: {
  clock: Clock;
  startAt: string;
  className?: string;
  names?: boolean;
}) {
  const { parts, current, overMs } = useClock(clock, startAt);
  return (
    <div className="w-full" aria-hidden suppressHydrationWarning>
      <div className={cn("flex h-2 gap-1", className)}>
        {parts.map((part) => (
          <div
            key={part.key}
            className="overflow-hidden rounded-xs bg-current/20"
            style={{ flexGrow: part.length, flexBasis: 0 }}
          >
            <div
              className={cn("h-full origin-left", overMs ? "bg-error" : "bg-current")}
              style={{ transform: `scaleX(${part.done})` }}
              suppressHydrationWarning
            />
          </div>
        ))}
      </div>
      {names ? (
        <div className="mt-1 flex gap-1 text-xs">
          {parts.map((part) => (
            <span
              key={part.key}
              className={cn("truncate", part.key === current?.key ? "font-medium" : "opacity-60")}
              style={{ flexGrow: part.length, flexBasis: 0 }}
            >
              {PHASE_NAMES[part.key]}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Phase and time left, in the face reserved for clocks. */
export function PhaseClock({
  clock,
  startAt,
  className,
  after,
}: {
  clock: Clock;
  startAt: string;
  className?: string;
  /** Shown once time is up, in place of the overrun. */
  after?: string;
}) {
  const { current, leftMs, overMs } = useClock(clock, startAt);
  if (overMs && after) return <span className="font-medium">{after}</span>;
  return (
    <span className="flex items-baseline gap-2 whitespace-nowrap" suppressHydrationWarning>
      <span className={cn("font-display tabular-nums", overMs && "text-error", className)}>
        {overMs ? `+${formatCountdown(overMs)}` : formatCountdown(leftMs)}
      </span>
      <span className="font-medium">{current ? PHASE_NAMES[current.key] : "Over time"}</span>
    </span>
  );
}

export function ProjectLinks({
  project,
  className,
}: {
  project: { demoUrl: string; repoUrl: string; videoUrl: string };
  className?: string;
}) {
  const links = [
    ["Demo", project.demoUrl],
    ["Code", project.repoUrl],
    ["Video", project.videoUrl],
  ].filter(([, url]) => url);
  return (
    <div className={cn("flex flex-wrap gap-x-5", className)}>
      {links.map(([label, url]) => (
        <a
          key={label}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
        >
          {label}
        </a>
      ))}
    </div>
  );
}

/** A label, its control, and what's wrong with it, tied together for readers. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string;
  className?: string;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
  }) => React.ReactNode;
}) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="font-medium text-textPrimary">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": !!error,
        "aria-describedby": note ? `${id}-note` : undefined,
      })}
      {note ? (
        <p id={`${id}-note`} className={cn("text-sm", error ? "text-error" : "text-textMuted")}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

export const selectClass =
  "h-11 w-full rounded-lg border border-border bg-surface px-3 text-textPrimary focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:outline-hidden disabled:opacity-50";

type NoteProps = {
  title: string;
  description?: React.ReactNode;
  label?: string;
  action: string;
  danger?: boolean;
  /** Where focus goes afterwards. */
  returnTo?: string;
  /** Resolves true once it went through, which closes the dialog. */
  onSubmit: (note: string) => Promise<boolean>;
  children?: React.ReactNode;
};

/** One question and one button, for anything that needs a reason on record. */
export function NoteDialog({
  open,
  onClose,
  ...props
}: NoteProps & { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent onCloseAutoFocus={() => props.returnTo && document.getElementById(props.returnTo)?.focus()}
        {...(props.description ? {} : { "aria-describedby": undefined })}>
        <DialogTitle className="pr-8 text-xl text-textPrimary">{props.title}</DialogTitle>
        {props.description ? (
          <DialogDescription className="text-textSecondary">{props.description}</DialogDescription>
        ) : null}
        <NoteForm {...props} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({
  label = "Reason",
  action,
  danger,
  onSubmit,
  onClose,
  children,
}: NoteProps & { onClose: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const ok = await onSubmit(note.trim());
        setBusy(false);
        if (ok) onClose();
      }}
    >
      {children}
      <Field label={label}>
        {(props) => (
          <Textarea
            {...props}
            required
            maxLength={300}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
      </Field>
      <Button
        type="submit"
        size="lg"
        variant={danger ? "destructive" : "default"}
        loading={busy}
        disabled={note.trim().length < 3}
      >
        {action}
      </Button>
    </form>
  );
}

/** Fires once when a value changes, never on first paint. */
export function useChange<T>(value: T, run: (value: T, before: T) => void) {
  const before = useRef(value);
  const handler = useRef(run);
  useEffect(() => {
    handler.current = run;
  });
  useEffect(() => {
    if (Object.is(before.current, value)) return;
    const old = before.current;
    before.current = value;
    handler.current(value, old);
  }, [value]);
}

/** Two short tones, when the person turned sound on. */
let audio: AudioContext | null = null;
export function chime(kind: "phase" | "end" = "phase") {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const at = audio.currentTime;
    for (const [i, pitch] of (kind === "end" ? [660, 440] : [520, 780]).entries()) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = pitch;
      gain.gain.setValueAtTime(0.0001, at + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, at + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.18 + 0.16);
      tone.connect(gain).connect(audio.destination);
      tone.start(at + i * 0.18);
      tone.stop(at + i * 0.18 + 0.18);
    }
  } catch {
    // No sound on this device. The clock is on screen either way.
  }
}

const SOUND = "hc-judging-sound";
const onSound = (changed: () => void) => {
  window.addEventListener("storage", changed);
  window.addEventListener(SOUND, changed);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener(SOUND, changed);
  };
};

/** A sound switch that remembers itself, and the chime at each phase change. */
export function useChimes(phase: string | null) {
  const on = useSyncExternalStore(
    onSound,
    () => localStorage.getItem(SOUND) === "1",
    () => false,
  );
  useChange(phase, (next, before) => {
    if (on && before) chime(next ? "phase" : "end");
  });
  return {
    on,
    toggle: () => {
      localStorage.setItem(SOUND, on ? "0" : "1");
      window.dispatchEvent(new Event(SOUND));
      // Phones only allow sound after a tap, so the tap plays one.
      if (!on) chime();
    },
  };
}
