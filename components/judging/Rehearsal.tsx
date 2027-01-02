"use client";

import { useState } from "react";

import { post } from "@/lib/judging/client/send";
import { LiveProvider, useNow } from "@/lib/judging/client/snapshot";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Field, selectClass } from "./bits";

type Person = { id: string | null; kind: string; name: string; place: string };

/** Signs in through the ordinary password route as a seeded account. */
async function become(id: string) {
  const result = await post("/api/auth/login", { email: `${id}@rehearsal.test`, password: "rehearsal" });
  if (result.success === false) throw new Error(result.message);
  window.location.assign("/judging");
}

const TIMES = [
  ["07:45", "Submissions open"],
  ["08:35", "Submissions closed"],
  ["09:35", "Schedule out"],
  ["09:52", "Before the first demo"],
  ["10:00", "Judging starts"],
  ["12:35", "Picks"],
  ["14:35", "Finals"],
];

export function Rehearsal({
  now,
  staff,
  sponsors,
}: {
  now: number;
  staff: Person[];
  sponsors: { id: string; name: string; code: string }[];
}) {
  const [offset, setOffset] = useState(() => now - Date.now());
  const [team, setTeam] = useState("1");
  const [at, setAt] = useState("10:00");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    setError("");
    try {
      await work();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    }
    setBusy(null);
  };
  const jump = (time: string) =>
    run(time, async () => {
      await post("/api/judging/rehearsal", { at: time });
      const res = await fetch("/api/judging/display/my350", { cache: "no-store" });
      setOffset(Number(res.headers.get("X-Server-Now")) - Date.now());
    });
  const pick = (kind: string) => staff.filter((s) => s.kind === kind && s.id);

  return (
    <LiveProvider live={{ offset, stale: false }}>
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-4xl text-textPrimary">Rehearsal</h1>
        <p className="mt-1">Synthetic teams on this machine only. Separate browsers, or localhost and 127.0.0.1, can be different people at once.</p>
        {error ? <p role="alert" className="mt-3 text-error">{error}</p> : null}

        <section className="mt-8 border-t border-border pt-5">
          <h2 className="text-lg font-medium text-textPrimary">
            Clock: <Now />
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {TIMES.map(([time, label]) => (
              <Button key={time} variant="outline" className="h-11" loading={busy === time} onClick={() => jump(time)}>
                {formatClock(time)} {label}
              </Button>
            ))}
          </div>
          <form
            className="mt-3 flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void jump(at);
            }}
          >
            <Field label="Another time">
              {(props) => <Input {...props} type="time" className="h-11 w-36" value={at} onChange={(e) => setAt(e.target.value)} />}
            </Field>
            <Button type="submit" variant="outline" className="h-11">
              Set clock
            </Button>
          </form>
        </section>

        <section className="mt-8 border-t border-border pt-5">
          <h2 className="text-lg font-medium text-textPrimary">Sign in as</h2>
          <form
            className="mt-3 flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run("team", () => become(`team${team.padStart(3, "0")}a`));
            }}
          >
            <Field label="Team number">
              {(props) => <Input {...props} type="number" min={1} max={300} className="h-11 w-36" value={team} onChange={(e) => setTeam(e.target.value)} />}
            </Field>
            <Button type="submit" className="h-11" loading={busy === "team"}>
              Hacker on this team
            </Button>
          </form>
          <div className="mt-4 flex flex-wrap gap-2">
            {[
              ["newhacker1", "Hacker with no project"],
              ["lead", "Judging lead"],
              ["organizer", "Organizer"],
            ].map(([id, label]) => (
              <Button key={id} variant="outline" className="h-11" loading={busy === id} onClick={() => run(id, () => become(id))}>
                {label}
              </Button>
            ))}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              ["judge", "Judge"],
              ["timekeeper", "Timekeeper"],
              ["reviewer", "WorkBuddy reviewer"],
            ].map(([kind, label]) => (
              <Field key={kind} label={label}>
                {(props) => (
                  <select
                    {...props}
                    className={cn(selectClass)}
                    value=""
                    disabled={busy !== null}
                    onChange={(e) => run(kind, () => become(e.target.value))}
                  >
                    <option value="" disabled>
                      Choose
                    </option>
                    {pick(kind).map((p) => (
                      <option key={p.id} value={p.id!}>
                        {p.name}
                        {p.place ? `, ${p.place}` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ))}
          </div>
        </section>

        <section className="mt-8 border-t border-border pt-5">
          <h2 className="text-lg font-medium text-textPrimary">
            <a href="/judging/sponsor" className="text-primary underline underline-offset-4">
              Sponsor page
            </a>
          </h2>
          <ul className="mt-2 divide-y divide-border">
            {sponsors.map((s) => (
              <li key={s.id} className="flex justify-between gap-4 py-2">
                <span>{s.name}</span>
                <span className="select-all text-textPrimary">{s.code}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4">
            <a href="/judging/display" className="text-primary underline underline-offset-4">
              Room screens
            </a>
          </p>
        </section>
      </main>
    </LiveProvider>
  );
}

function Now() {
  return <span suppressHydrationWarning>{formatTime(useNow())}</span>;
}
const formatClock = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}`;
};
