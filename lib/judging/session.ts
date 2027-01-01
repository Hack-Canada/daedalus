import { cache } from "react";
import { cookies } from "next/headers";
import { auth } from "@/auth";

import { db } from "@/lib/db";

import {
  getActiveEvent,
  resolvePrincipal,
  type JudgingEvent,
  type Principal,
} from "./principal";

export const SPONSOR_COOKIE = "hc-judging-sponsor";

/** The active event and who is asking. Any database error refuses access. */
export const getJudging = cache(
  async (): Promise<{ event: JudgingEvent; who: Principal } | null> => {
    const event = await getActiveEvent(db);
    if (!event) return null;
    const [session, jar] = await Promise.all([auth(), cookies()]);
    const who = await resolvePrincipal(db, event, {
      userId: session?.user?.id ?? null,
      googleSubject: session?.googleSubject ?? null,
      googleEmail: session?.googleEmail ?? null,
      sponsorToken: jar.get(SPONSOR_COOKIE)?.value ?? null,
    });
    return { event, who };
  },
);
