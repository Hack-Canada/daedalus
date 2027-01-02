import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { priorYear } from "@/lib/db/schema";

export const HACKER_DESIGNS = [
  "first-light",
  "welcome-back",
  "flag-captured",
] as const;
export type HackerDesign = (typeof HACKER_DESIGNS)[number];

const CTF_EMAILS = new Set([
  "dewey.liang.zr@gmail.com",
  "rongzeliu00@gmail.com",
  "savnitya@gmail.com",
  "leonzhao0222@gmail.com",
  "marcusyuca@gmail.com",
  "ramushu0410@gmail.com",
  "sean.le3131@gmail.com",
  "thomashao2020@gmail.com",
  "yuvdil123@gmail.com",
]);

export const HACKER_TEMPLATES: Record<
  HackerDesign,
  { id: string; qr: "qrValue" | "qr_value" }
> = {
  "first-light": {
    id: "603e903f-d86d-4fd6-8405-9d600cd27e75",
    qr: "qrValue",
  },
  "welcome-back": {
    id: "c12a128d-77a1-44ba-95b1-921151f65de8",
    qr: "qr_value",
  },
  "flag-captured": {
    id: "3cd6f3ac-ecbe-47cb-84ff-ca16f9881779",
    qr: "qrValue",
  },
};

export function isHackerDesign(
  design: string | null | undefined,
): design is HackerDesign {
  return HACKER_DESIGNS.includes(design as HackerDesign);
}

export function normalizePassEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() ?? "";
}

export function hackerDesignFor(
  email: string | null | undefined,
  returning: boolean,
): HackerDesign {
  const key = normalizePassEmail(email);
  if (CTF_EMAILS.has(key)) return "flag-captured";
  if (returning) return "welcome-back";
  return "first-light";
}

export async function hackerDesignForEmail(
  email: string | null | undefined,
): Promise<HackerDesign> {
  const key = normalizePassEmail(email);
  if (!key || CTF_EMAILS.has(key)) return hackerDesignFor(key, false);
  const [row] = await db
    .select({ email: priorYear.email })
    .from(priorYear)
    .where(eq(priorYear.email, key))
    .limit(1);
  return hackerDesignFor(key, Boolean(row));
}

export function hackerSchool(school: string | null | undefined) {
  return school?.trim() || "Hacker";
}

export function hackerTemplateValues(
  design: HackerDesign,
  attendee: {
    name: string;
    email?: string;
    qrValue: string;
    school?: string;
    team?: string;
    points?: number;
  },
) {
  const values: Record<string, string> = {
    name: attendee.name,
    school: hackerSchool(attendee.school),
    email: attendee.email?.trim() ?? "",
    points: String(attendee.points ?? 0),
    [HACKER_TEMPLATES[design].qr]: attendee.qrValue,
  };
  const team = attendee.team?.trim();
  if (team) values.team = team;
  return values;
}
