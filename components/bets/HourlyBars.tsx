"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";
import { card, sectionLabel } from "@/components/beaver/styles";

type Point = { hour: number; value: number | null };

const clock = (hour: number) =>
  new Date(hour * 1000).toLocaleTimeString("en-US", {
    timeZone: "America/Toronto",
    hour: "numeric",
  });

/** 24 hourly bars, with the hovered or latest hour read out beside them. */
export function HourlyBars({
  title,
  caption,
  points,
  unit,
  max,
  midline,
  empty,
}: {
  title: string;
  caption: string;
  points: Point[];
  unit: string;
  /** Top of the scale. Defaults to the tallest bar. */
  max?: number;
  midline?: boolean;
  empty: string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const top = max ?? Math.max(...points.map((p) => p.value ?? 0));
  const blank = !points.some((p) => p.value);
  const shown = at === null ? null : points[at];
  const summary = max
    ? points[points.length - 1].value
    : points.reduce((n, p) => n + (p.value ?? 0), 0);

  return (
    <figure
      className={cn(
        card,
        "flex min-h-[130px] flex-col gap-4 p-4 sm:flex-row sm:items-end",
      )}
    >
      <figcaption className="min-w-0 self-stretch sm:w-40 sm:shrink-0">
        <p className={sectionLabel}>{title}</p>
        <p className="text-bv-text mt-2 text-2xl leading-none font-bold tabular-nums">
          {(shown ? shown.value : summary) ?? "–"}
          <span className="text-bv-muted ml-1 text-sm font-medium">{unit}</span>
        </p>
        <p className="text-bv-muted mt-1.5 line-clamp-2 text-xs">
          {shown
            ? `${clock(shown.hour)} to ${clock(shown.hour + 3600)}`
            : caption}
        </p>
      </figcaption>
      {blank ? (
        <p className="text-bv-muted flex-1 self-center text-center text-sm">
          {empty}
        </p>
      ) : (
        <div aria-hidden className="min-w-0 flex-1">
          <div
            className="relative flex h-[72px]"
            onPointerLeave={() => setAt(null)}
          >
            {midline && (
              <span className="border-bv-text/50 pointer-events-none absolute inset-x-0 top-1/2 z-10 border-t border-dashed" />
            )}
            {points.map((p, i) => (
              // The hit area is the full column, taller and wider than the bar
              <span
                key={p.hour}
                onPointerEnter={() => setAt(i)}
                onPointerDown={() => setAt(i)}
                className="relative flex h-full flex-1 items-end px-px"
              >
                <span
                  className={cn(
                    "bg-bv-blue w-full rounded-t transition-opacity",
                    at !== null && at !== i && "opacity-40",
                  )}
                  style={{
                    height: p.value
                      ? `${Math.max((p.value / top) * 100, 4)}%`
                      : 0,
                  }}
                />
              </span>
            ))}
          </div>
          <div className="border-bv-line font-data text-bv-muted mt-1.5 flex justify-between border-t pt-1 text-[10px]">
            <span>{clock(points[0].hour)}</span>
            <span>{midline ? "Dashed line is 50%" : ""}</span>
            <span>Now</span>
          </div>
        </div>
      )}
      {/* The wrapper is hidden, not the table: a table ignores the 1px width */}
      <div className="sr-only">
        <table>
          <caption>{`${title}. ${caption}`}</caption>
          <tbody>
            {points
              .filter((p) => p.value)
              .map((p) => (
                <tr key={p.hour}>
                  <th scope="row">{clock(p.hour)}</th>
                  <td>{`${p.value} ${unit}`}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
