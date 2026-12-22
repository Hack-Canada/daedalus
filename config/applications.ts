import { HandHelping, Lightbulb, LucideIcon, User } from "lucide-react";

import { type HackathonPhase } from "./phases";

export type Application = {
  title: string;
  href: string;
  status: "open" | "closed" | "coming soon";
  disabled: boolean;
  deadline?: string;
  description: string;
  icon: LucideIcon;
  ineligible?: boolean;
};

/**
 * Formats a date as a deadline string
 */
function formatDeadline(date: Date): string {
  return date.toLocaleDateString("en-US", {
    timeZone: "America/Toronto",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Gets the application status based on the current phase
 */
function getApplicationStatus(
  phase: HackathonPhase,
): "open" | "closed" | "coming soon" {
  switch (phase) {
    case "pre-registration":
      return "coming soon";
    case "registration-open":
      return "open";
    default:
      return "closed";
  }
}

const VOLUNTEER_FORM =
  "https://docs.google.com/forms/d/e/1FAIpQLScZKamvqw-QrqEv_CO2YmZol8KrO98KAJV9tFWbg3g-3L9cmw/viewform";
// Whole day of January 1, 2027 in Toronto.
const VOLUNTEER_DEADLINE = new Date("2027-01-01T23:59:59-05:00");

/**
 * Gets all applications with phase-aware status and deadlines
 */
export function getApplications(
  phase: HackathonPhase,
  hackerDeadline: Date,
  now = new Date(),
): Application[] {
  const status = getApplicationStatus(phase);
  const volunteerOpen = now.getTime() <= VOLUNTEER_DEADLINE.getTime();

  return [
    {
      title: "Hacker Applications",
      href: "/apply",
      status: status,
      deadline:
        status === "closed" ? undefined : formatDeadline(hackerDeadline),
      description:
        "Ready to build something awesome? Join hundreds of hackers for an unforgettable weekend!",
      icon: User,
      disabled: status !== "open",
    },
    {
      title: "Mentor & Judge Applications",
      href: "https://forms.gle/tUCGaGi5HgHGQtKD9",
      status: "coming soon",
      description:
        // for mentors and judges,
        "Share your wisdom and help hackers bring their ideas to life!",
      icon: Lightbulb,
      disabled: true,
    },
    // {
    //   title: "Judge Applications",
    //   href: "https://docs.google.com/forms/d/e/1FAIpQLScCS76RX3C1AvGGFOQ5J69XpoYb6rvdYQ-B0aYxS_GLaf4jmQ/viewform?usp=sf_link",
    //   status: "coming soon",
    //   description:
    //     "Help crown the champions and discover the next big thing!",
    //   deadline: "February 28th (11:59:59 PM), 2027",
    //   icon: Gavel,
    //   disabled: true,
    // },
    {
      title: "Volunteer Applications",
      href: VOLUNTEER_FORM,
      status: volunteerOpen ? "open" : "closed",
      description:
        "Help us run an amazing event and make a difference behind the scenes!",
      deadline: volunteerOpen ? formatDeadline(VOLUNTEER_DEADLINE) : undefined,
      icon: HandHelping,
      disabled: !volunteerOpen,
    },
  ];
}
