export const RSVP_WINDOW_DAYS = 10;

const TORONTO = "America/Toronto";

function torontoDayIndex(date: Date) {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [year, month, day] = formatted.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Days left in the RSVP window. RSVP_WINDOW_DAYS on the Toronto day they were accepted, 0 on the deadline day. */
export function rsvpDaysLeft(acceptedAt: Date, now = new Date()) {
  return torontoDayIndex(acceptedAt) + RSVP_WINDOW_DAYS - torontoDayIndex(now);
}

export function formatRsvpDeadline(acceptedAt: Date) {
  const deadline = new Date(
    (torontoDayIndex(acceptedAt) + RSVP_WINDOW_DAYS) * 86_400_000,
  );
  return deadline.toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function rsvpKeepSpotSentence(acceptedAt: Date | null, now = new Date()) {
  if (!acceptedAt) return "RSVP to keep your spot.";
  const days = rsvpDaysLeft(acceptedAt, now);
  if (days > 1) return `RSVP within ${days} days to keep your spot.`;
  if (days === 1) return "RSVP within 1 day to keep your spot.";
  if (days === 0) return "RSVP today to keep your spot.";
  return "The RSVP window has closed.";
}

function selfCheck() {
  const accepted = new Date("2026-12-09T20:00:00.000Z");
  const sameDay = new Date("2026-12-09T22:00:00.000Z");
  const nextDay = new Date("2026-12-10T15:00:00.000Z");
  const deadlineDay = new Date("2026-12-20T04:00:00.000Z");
  const after = new Date("2026-12-20T05:30:00.000Z");
  if (rsvpDaysLeft(accepted, sameDay) !== 10) throw new Error("rsvp window same day");
  if (rsvpDaysLeft(accepted, nextDay) !== 9) throw new Error("rsvp window next day");
  if (rsvpDaysLeft(accepted, deadlineDay) !== 0) throw new Error("rsvp window deadline");
  if (rsvpDaysLeft(accepted, after) !== -1) throw new Error("rsvp window closed");
  if (!formatRsvpDeadline(accepted).includes("December 19")) {
    throw new Error("rsvp window date");
  }
}

selfCheck();
