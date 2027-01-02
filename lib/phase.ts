import { cache } from "react";
import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";

import {
  getPhaseFeatures,
  isHackathonPhase,
  PHASE_PREVIEW_COOKIE,
  phaseDates,
  resolvePhase,
  type PhaseDates,
  type PhaseSnapshot,
} from "@/config/phases";
import { db } from "@/lib/db";
import { eventConfig } from "@/lib/db/schema";

type CachedEventConfig = {
  phase: string | null;
  registrationOpen: string;
  registrationClose: string;
  eventStart: string;
  eventEnd: string;
};

const loadEventConfig = unstable_cache(
  async (): Promise<CachedEventConfig | null> => {
    const [row] = await db
      .select()
      .from(eventConfig)
      .where(eq(eventConfig.id, "default"))
      .limit(1);

    if (!row) return null;

    return {
      phase: row.phase,
      registrationOpen: row.registrationOpen.toISOString(),
      registrationClose: row.registrationClose.toISOString(),
      eventStart: row.eventStart.toISOString(),
      eventEnd: row.eventEnd.toISOString(),
    };
  },
  ["event-config"],
  { revalidate: 30, tags: ["event-phase"] },
);

function toIsoDates(dates: PhaseDates) {
  return {
    registrationOpen: dates.registrationOpen.toISOString(),
    registrationClose: dates.registrationClose.toISOString(),
    eventStart: dates.eventStart.toISOString(),
    eventEnd: dates.eventEnd.toISOString(),
  };
}

async function loadPhaseInputs() {
  let dates: PhaseDates = phaseDates;
  let dbPhase: string | null = null;

  try {
    const row = await loadEventConfig();
    if (row) {
      dates = {
        registrationOpen: new Date(row.registrationOpen),
        registrationClose: new Date(row.registrationClose),
        eventStart: new Date(row.eventStart),
        eventEnd: new Date(row.eventEnd),
      };
      dbPhase = row.phase;
    }
  } catch (error) {
    console.error("Failed to read eventConfig:", error);
  }

  return { dates, dbPhase };
}

function snapshot(
  dates: PhaseDates,
  dbPhase: string | null,
  cookiePhase: string | null | undefined,
): PhaseSnapshot {
  const phase = resolvePhase({
    now: new Date(),
    dates,
    cookiePhase,
    envPhase: process.env.FORCE_HACKATHON_PHASE,
    dbPhase,
  });

  return {
    phase,
    features: getPhaseFeatures(phase),
    dates: toIsoDates(dates),
    preview: cookiePhase && isHackathonPhase(cookiePhase) ? cookiePhase : null,
  };
}

export const getPhaseState = cache(async (): Promise<PhaseSnapshot> => {
  const { dates, dbPhase } = await loadPhaseInputs();
  const jar = await cookies();
  const rawCookie =
    process.env.NODE_ENV === "development"
      ? jar.get(PHASE_PREVIEW_COOKIE)?.value
      : undefined;
  // "config" and a missing cookie both use the database phase, then the dates.
  const cookiePhase = rawCookie === "config" ? null : rawCookie;
  return snapshot(dates, dbPhase, cookiePhase);
});

/** Live phase for crawlers and the public website build. Ignores the preview cookie. */
export const getPublicPhaseState = cache(async (): Promise<PhaseSnapshot> => {
  const { dates, dbPhase } = await loadPhaseInputs();
  return snapshot(dates, dbPhase, null);
});

export async function requireDuringEvent() {
  const { phase } = await getPhaseState();
  if (phase !== "during-event") redirect("/");
}
