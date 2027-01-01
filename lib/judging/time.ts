const ZONE = "America/Toronto";

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  weekday: "short",
  month: "short",
  day: "numeric",
});

export type Instant = string | number | Date;

/** 10:18 AM, always in Toronto. */
export const formatTime = (value: Instant) => clock.format(new Date(value));
/** Sun, Jan 10 */
export const formatDay = (value: Instant) => day.format(new Date(value));

/** Equal whole-minute slots. Spare minutes at the end absorb overruns. */
export function finalsSchedule<T>(teams: T[], start: Date, end: Date) {
  const duration = (end.getTime() - start.getTime()) / 60_000;
  const slot = teams.length ? Math.floor(duration / teams.length) * 60_000 : 0;
  const at = (i: number) => new Date(start.getTime() + i * slot).toISOString();
  return teams.map((team, i) => ({ ...team, startAt: at(i), endAt: at(i + 1) }));
}

export function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  if (minutes < 60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${seconds}`;
}

function offsetMinutes(at: number) {
  const name =
    new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE,
      timeZoneName: "longOffset",
    })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

/** Reads "2027-01-10T10:18" as Toronto wall time. */
export function fromToronto(local: string) {
  const guess = Date.parse(`${local}Z`);
  return new Date(guess - offsetMinutes(guess) * 60_000);
}

/** The value a datetime-local input wants, in Toronto wall time. */
export function toTorontoInput(value: Instant) {
  const at = new Date(value).getTime();
  return new Date(at + offsetMinutes(at) * 60_000).toISOString().slice(0, 16);
}
