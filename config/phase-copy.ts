import { HACKATHON_PHASES, type HackathonPhase } from "./phases";
import { eventDatesLabel, eventVenue, hackathonYear } from "./site";

export type PhaseShareCopy = {
  title: string;
  description: string;
  ogTitle: string;
  ogHeadline: string;
  ogAlt: string;
  ogCta: string | null;
  applicationsTitle: string;
  applicationsDescription: string;
};

const year = hackathonYear;
const whenWhere = `${eventDatesLabel} at the ${eventVenue}`;

export const phaseShareCopy: Record<HackathonPhase, PhaseShareCopy> = {
  "pre-registration": {
    title: `Hack Canada ${year}`,
    description: `Hack Canada ${year} applications open soon. An in-person student hackathon at the ${eventVenue} on ${eventDatesLabel}.`,
    ogTitle: `Hack Canada ${year}`,
    ogHeadline: "Applications open soon",
    ogAlt: `Hack Canada ${year}, ${whenWhere}. Applications open soon.`,
    ogCta: null,
    applicationsTitle: "Applications open soon",
    applicationsDescription: `Hack Canada ${year} applications open soon. Check back here when they do.`,
  },
  "registration-open": {
    title: `Hack Canada ${year}`,
    description: `Apply to Hack Canada ${year}, an in-person student hackathon at the ${eventVenue} on ${eventDatesLabel}. Apply solo or with your team, and follow your application here.`,
    ogTitle: `Apply to Hack Canada ${year}`,
    ogHeadline: "Apply now",
    ogAlt: `Hack Canada ${year}, ${whenWhere}. Apply now.`,
    ogCta: "Apply at",
    applicationsTitle: "Applications - Apply to Hack Canada",
    applicationsDescription: `Apply to Hack Canada ${year}! Submit your hacker application, mentor application, or judge application. Official HC applications portal for Canada's premier student hackathon.`,
  },
  "pre-event": {
    title: `Hack Canada ${year}`,
    description: `Hacker applications for Hack Canada ${year} are closed. Check your status on the hacker portal. Volunteer applications are still open. ${whenWhere}.`,
    ogTitle: `Hack Canada ${year}`,
    ogHeadline: "Applications closed",
    ogAlt: `Hack Canada ${year}, ${whenWhere}. Hacker applications are closed.`,
    ogCta: "Check status at",
    applicationsTitle: "Applications closed",
    applicationsDescription: `Hacker applications for Hack Canada ${year} are closed. Check your application status on the Hack Canada portal.`,
  },
  "during-event": {
    title: `Hack Canada ${year}`,
    description: `Hack Canada ${year} is happening now at the ${eventVenue}. ${eventDatesLabel}.`,
    ogTitle: `Hack Canada ${year} is live`,
    ogHeadline: "Happening now",
    ogAlt: `Hack Canada ${year} is happening now at the ${eventVenue}.`,
    ogCta: null,
    applicationsTitle: "Applications closed",
    applicationsDescription: `Hack Canada ${year} is happening now. Applications for next year open in the fall.`,
  },
  "post-event": {
    title: `Hack Canada ${year}`,
    description: `Thanks for being part of Hack Canada ${year}. ${whenWhere}.`,
    ogTitle: `Hack Canada ${year}`,
    ogHeadline: "That's a wrap",
    ogAlt: `Hack Canada ${year}, ${whenWhere}. That's a wrap.`,
    ogCta: null,
    applicationsTitle: "Thanks for coming",
    applicationsDescription: `Thanks for being part of Hack Canada ${year}. We hope to see you at Hack Canada ${year + 1}.`,
  },
};

export function ogImagePath(phase: HackathonPhase) {
  return `/api/og?phase=${phase}`;
}

export function assertPhaseShareCopy() {
  for (const phase of HACKATHON_PHASES) {
    const copy = phaseShareCopy[phase];
    if (!copy.title || !copy.description || !copy.ogHeadline) {
      throw new Error(`phase copy missing fields for ${phase}`);
    }
    const blob = `${copy.title} ${copy.description} ${copy.ogTitle} ${copy.ogHeadline} ${copy.ogAlt} ${copy.ogCta ?? ""} ${copy.applicationsTitle} ${copy.applicationsDescription}`;
    const apply = /\bapply\b/i.test(blob);
    if (phase === "registration-open") {
      if (!apply) throw new Error("registration-open copy must mention Apply");
    } else if (apply) {
      throw new Error(`${phase} copy must not mention Apply`);
    }
  }
}

if (process.env.NODE_ENV === "development") {
  assertPhaseShareCopy();
}
