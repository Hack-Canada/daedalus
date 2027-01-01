"use client";

import { useState } from "react";

import { formatTime, fromToronto, toTorontoInput } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Field, selectClass } from "../bits";
import { Heading, Section, type SetupProps } from "./Setup";

export function Places({ data, act, busy }: SetupProps) {
  const [room, setRoom] = useState({ name: "", kind: "judging", pairs: "3" });
  const start = toTorontoInput(data.times.find((t) => t.key === "judgingStartAt")!.at);
  const [rest, setRest] = useState({ stationId: "", label: "Break", startAt: start, endAt: start });
  const sponsorOf = (id: string | null) => data.sponsors.find((s) => s.id === id)?.name;
  const place = (id: string | null) => {
    const s = data.stations.find((x) => x.id === id);
    return s ? `${s.room}, ${s.label}` : "Everywhere";
  };

  return (
    <>
      <Heading>Rooms</Heading>
      {data.rooms.map((r) => {
        const stations = data.stations.filter((s) => s.roomId === r.id);
        return (
          <section key={r.id} className="mt-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-3xl text-textPrimary">{r.name}</h2>
              <a href={`/judging/display/${r.slug}`} target="_blank" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
                Screen
              </a>
            </div>
            <ul className="divide-y divide-border border-y border-border">
              {stations.map((s) => (
                <Station key={s.id} station={s} sponsor={sponsorOf(s.sponsorId)} day={start.slice(0, 10)} act={act} busy={busy} />
              ))}
            </ul>
            {r.kind === "judging" ? (
              <Button variant="ghost" className="mt-1 h-11" loading={busy === `pair-${r.id}`} onClick={() => act("station.add", { roomId: r.id, kind: "pair" }, { key: `pair-${r.id}` })}>
                Add a pair
              </Button>
            ) : (
              <select
                aria-label={`Add a sponsor table to ${r.name}`}
                className={cn(selectClass, "mt-2 max-w-64")}
                value=""
                onChange={(e) => act("station.add", { roomId: r.id, kind: "sponsor", sponsorId: e.target.value }, { done: "Table added" })}
              >
                <option value="">Add a table for</option>
                {data.sponsors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </section>
        );
      })}

      <Section title="Add a room">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const sent = await act(
              "room.save",
              { roomId: null, name: room.name, kind: room.kind, pairs: room.kind === "judging" ? Number(room.pairs) : 0 },
              { done: "Room added" },
            );
            if (sent.ok) setRoom({ ...room, name: "" });
          }}
        >
          <Field label="Name">{(props) => <Input {...props} required className="h-11 w-40" value={room.name} onChange={(e) => setRoom({ ...room, name: e.target.value })} />}</Field>
          <Field label="For">
            {(props) => (
              <select {...props} className={selectClass} value={room.kind} onChange={(e) => setRoom({ ...room, kind: e.target.value })}>
                <option value="judging">General judging</option>
                <option value="sponsor">Sponsor tables</option>
              </select>
            )}
          </Field>
          {room.kind === "judging" ? (
            <Field label="Pairs">
              {(props) => <Input {...props} type="number" min={0} max={4} className="h-11 w-20" value={room.pairs} onChange={(e) => setRoom({ ...room, pairs: e.target.value })} />}
            </Field>
          ) : null}
          <Button type="submit" className="h-11" loading={busy === "room.save"}>
            Add room
          </Button>
        </form>
      </Section>

      <Section title="Walking time in minutes, from row to column">
        <div className="overflow-x-auto">
          <table className="text-left">
            <thead>
              <tr>
                <td />
                {data.rooms.map((r) => (
                  <th key={r.id} scope="col" className="px-2 py-2 font-medium whitespace-nowrap text-textPrimary">
                    {r.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rooms.map((from) => (
                <tr key={from.id}>
                  <th scope="row" className="pr-3 font-medium whitespace-nowrap text-textPrimary">
                    {from.name}
                  </th>
                  {data.rooms.map((to) => {
                    const leg = data.travel.find((t) => t.from === from.id && t.to === to.id);
                    return (
                      <td key={to.id} className="px-1 py-1">
                        {from.id === to.id ? null : (
                          <Input
                            key={leg?.seconds ?? "none"}
                            type="number"
                            min={0}
                            max={60}
                            step={0.5}
                            aria-label={`From ${from.name} to ${to.name}`}
                            className="h-11 w-20"
                            placeholder="Unset"
                            defaultValue={leg ? leg.seconds / 60 : ""}
                            onBlur={(e) => {
                              const seconds = Math.round(Number(e.target.value) * 60);
                              if (e.target.value === "" || seconds === leg?.seconds) return;
                              void act("travel.set", { fromRoomId: from.id, toRoomId: to.id, seconds, bothWays: false }, { done: "Walking time saved" });
                            }}
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Breaks">
        <ul className="divide-y divide-border">
          {data.breaks.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-4 py-1">
              <span>
                <span className="text-textPrimary">{b.label}</span>, {formatTime(b.startAt)} to {formatTime(b.endAt)}, {place(b.stationId)}
              </span>
              <Button variant="ghost" className="h-11" onClick={() => act("break.remove", { breakId: b.id })}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void act(
              "break.add",
              { stationId: rest.stationId || null, label: rest.label, startAt: fromToronto(rest.startAt).toISOString(), endAt: fromToronto(rest.endAt).toISOString() },
              { done: "Break added" },
            );
          }}
        >
          <Field label="Name">{(props) => <Input {...props} required className="h-11 w-32" value={rest.label} onChange={(e) => setRest({ ...rest, label: e.target.value })} />}</Field>
          <Field label="Where">
            {(props) => (
              <select {...props} className={selectClass} value={rest.stationId} onChange={(e) => setRest({ ...rest, stationId: e.target.value })}>
                <option value="">Everywhere</option>
                {data.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.room}, {s.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {(["startAt", "endAt"] as const).map((key) => (
            <Field key={key} label={key === "startAt" ? "From" : "To"}>
              {(props) => (
                <Input
                  {...props}
                  required
                  type="time"
                  className="h-11 w-32"
                  value={rest[key].slice(11, 16)}
                  onChange={(e) => setRest({ ...rest, [key]: `${start.slice(0, 10)}T${e.target.value}` })}
                />
              )}
            </Field>
          ))}
          <Button type="submit" className="h-11" loading={busy === "break.add"}>
            Add break
          </Button>
        </form>
        {data.published ? <p className="mt-2 text-sm text-goldInk">Booked demos stay put. The live board lists any that now run into a break.</p> : null}
      </Section>
    </>
  );
}

function Station({
  station,
  sponsor,
  day,
  act,
  busy,
}: Pick<SetupProps, "act" | "busy"> & { station: SetupProps["data"]["stations"][number]; sponsor?: string; day: string }) {
  const [editing, setEditing] = useState(false);
  const clock = (at: string | null) => (at ? toTorontoInput(at).slice(11, 16) : "");
  const [hours, setHours] = useState({ opensAt: clock(station.opensAt), closesAt: clock(station.closesAt) });
  const instant = (time: string) => (time ? fromToronto(`${day}T${time}`).toISOString() : null);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1.5">
      <span className="min-w-40 flex-1">
        <span className="text-textPrimary">{station.label}</span>
        {sponsor ? <span>, {sponsor}</span> : null}
        {station.active ? null : <span className="ml-2 font-medium text-error">Closed</span>}
      </span>
      {editing ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const sent = await act(
              "station.window",
              { stationId: station.id, opensAt: instant(hours.opensAt), closesAt: instant(hours.closesAt) },
              { done: "Hours saved" },
            );
            if (sent.ok) setEditing(false);
          }}
        >
          <Input type="time" aria-label="Opens" className="h-11 w-32" value={hours.opensAt} onChange={(e) => setHours({ ...hours, opensAt: e.target.value })} />
          to
          <Input type="time" aria-label="Closes" className="h-11 w-32" value={hours.closesAt} onChange={(e) => setHours({ ...hours, closesAt: e.target.value })} />
          <Button type="submit" className="h-11" loading={busy === "station.window"}>
            Save
          </Button>
        </form>
      ) : (
        <Button variant="ghost" className="h-11" onClick={() => setEditing(true)}>
          {station.opensAt || station.closesAt
            ? `${station.opensAt ? formatTime(station.opensAt) : "Start"} to ${station.closesAt ? formatTime(station.closesAt) : "end"}`
            : "All day"}
        </Button>
      )}
    </li>
  );
}
