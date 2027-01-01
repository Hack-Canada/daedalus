"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";

import { PHASE_NAMES, type Clock } from "@/lib/judging/client/timer";
import { cn } from "@/lib/utils";

import { useClock } from "../bits";
import { PhaseField, Time } from "../PhaseField";

export function Devpost({ href, name, className, row }: { href?: string | null; name: string; className?: string; row?: boolean }) {
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Devpost for ${name} (new tab)`}
      className={cn("inline-flex min-h-11 shrink-0 items-center gap-1 font-medium text-textPrimary underline-offset-4 hover:underline", row && "max-[359px]:-mr-2 max-[359px]:min-w-11 max-[359px]:justify-center", className)}
    >
      <span className={cn(row && "max-[359px]:sr-only")}>Devpost</span> <ArrowUpRight aria-hidden className="size-4" strokeWidth={2.5} />
    </a>
  ) : (
    <span className="shrink-0 text-sm text-textMuted">No Devpost</span>
  );
}

/** The colour of the row, in words. */
function Phase({ clock, startAt }: { clock: Clock; startAt: string }) {
  const { current } = useClock(clock, startAt);
  return `, ${current ? PHASE_NAMES[current.key].toLowerCase() : "over time"}`;
}

/** Time, name and Devpost. Opens to the team. The running demo is lit. */
export function ProgramRow({
  name,
  startAt,
  members,
  devpost,
  current,
  past,
  note,
  timer,
  children,
}: {
  name: string;
  startAt: string;
  members: string[];
  devpost: string | null;
  current?: boolean;
  past?: boolean;
  note?: string;
  timer?: Clock | null;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  // Late in the day the current demo is far down a phone, so start there.
  const start = useRef(current);
  useEffect(() => {
    const box = row.current?.getBoundingClientRect();
    if (start.current && box && box.bottom > window.innerHeight) row.current?.scrollIntoView({ block: "center" });
  }, []);
  const body = (
    <>
      <div className="flex items-center gap-2 pr-2 sm:gap-4 sm:pr-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-2 focus-visible:outline-3 focus-visible:-outline-offset-3 max-[359px]:gap-2 lg:min-h-11 lg:py-1 text-left sm:gap-5 sm:pl-3", past ? "text-textMuted" : "text-textPrimary")}
        >
          <Time at={startAt} className="w-14 shrink-0 text-xl" />
          <span className="min-w-0 flex-1">
            <span className={cn("block text-lg leading-snug break-words max-[359px]:text-base", !past && "font-bold")}>{name}</span>
            {note && <span className="block text-sm lg:leading-tight">{note}{timer && <Phase clock={timer} startAt={startAt} />}</span>}
          </span>
          <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
        </button>
        <Devpost href={devpost} name={name} row className={past ? "text-textMuted" : undefined} />
      </div>
      {open && (
        <div className="px-2 pb-4 break-words text-textPrimary sm:pl-[5.5rem]">
          <p>{members.join(", ") || "No teammates listed"}</p>
          {children}
        </div>
      )}
    </>
  );
  return (
    <li ref={row} aria-current={current ? "time" : undefined} className={cn("scroll-my-32", current && !timer && "bg-surface shadow-[inset_5px_0_0_var(--hc-primary)]")}>
      <PhaseField clock={timer} startAt={startAt}>{body}</PhaseField>
    </li>
  );
}
