import { readFileSync } from "node:fs";
import { join } from "node:path";

import { passIdentity } from "./artwork";
import event from "./kit/event.json";
import { isWalletRole, WALLET_ROLES, type WalletRole } from "./roles";

export { event, isWalletRole, WALLET_ROLES, type WalletRole };

export type WalletDesign =
  | "cloud"
  | "first-light"
  | "welcome-back"
  | "flag-captured"
  | "shell"
  | "northern"
  | "moonwatch";

const designs = {
  cloud: {
    folder: "10-Cloud-Nine",
    arrival: "Welcome to Hack Canada! Have your hacker QR ready for check-in.",
    instructions:
      "Show your QR code to the check-in team. Bring your student ID.",
  },
  "first-light": {
    folder: "First-Light",
    arrival: "Welcome to Hack Canada! Have your hacker QR ready for check-in.",
    instructions:
      "Show your QR code to the check-in team. Bring your student ID.",
  },
  "welcome-back": {
    folder: "Welcome-Back",
    arrival: "Welcome to Hack Canada! Have your hacker QR ready for check-in.",
    instructions:
      "Show your QR code to the check-in team. Bring your student ID.",
  },
  "flag-captured": {
    folder: "Flag-Captured",
    arrival: "Welcome to Hack Canada! Have your hacker QR ready for check-in.",
    instructions:
      "Show your QR code to the check-in team. Bring your student ID.",
  },
  shell: {
    folder: "03-Shell-Garden",
    arrival: "Welcome, judge! Show your judge pass when you arrive.",
    instructions: "Show your QR code and check in with the judging team.",
  },
  northern: {
    folder: "06-Northern-Lights",
    arrival: "Welcome, sponsor! Show your sponsor pass when you arrive.",
    instructions: "Show your QR code and check in with the event team.",
  },
  moonwatch: {
    folder: "04-Moonwatch",
    arrival: "Welcome to Hack Canada! Have your organizer QR ready.",
    instructions: "Show your organizer QR code at check-in.",
  },
} as const;

const roleDesign: Record<WalletRole, WalletDesign> = {
  hacker: "first-light",
  judge: "shell",
  sponsor: "northern",
  organizer: "moonwatch",
  admin: "moonwatch",
};

export function designForRole(role: WalletRole): WalletDesign {
  return roleDesign[role];
}

export function profileQrValue(userId: string) {
  return `https://app.hackcanada.org/profile/${userId}`;
}

function kitDir(...parts: string[]) {
  return join(process.cwd(), "lib", "wallet", "kit", ...parts);
}

function loadDesign(folder: string) {
  const config = JSON.parse(
    readFileSync(kitDir(folder, "config.json"), "utf8"),
  ) as { color: string; role: string };
  const images = {
    logoURL: "",
    wideLogoURL: "",
    iconURL: "",
    backgroundURL: "",
    stripURL: "",
  };
  for (const slot of ["logo", "wideLogo", "icon", "background", "strip"] as const) {
    const data = readFileSync(kitDir(folder, `${slot}.png`));
    images[`${slot}URL`] = `data:image/png;base64,${data.toString("base64")}`;
  }
  return { ...config, images };
}

const cache = new Map<WalletDesign, ReturnType<typeof loadDesign>>();

function validText(
  value: string,
  maximum: number,
  name: string,
  optional = false,
) {
  if (
    typeof value !== "string" ||
    (!optional && !value.trim()) ||
    value.length > maximum
  ) {
    throw new Error(`Invalid ${name}`);
  }
  return value;
}

export function walletPass({
  design,
  name,
  email = "",
  qrValue,
  badgeId = "",
  school = "",
  team = "",
  points,
  status = "Ready for check-in",
  organization = "",
  assignment = "",
  demo = false,
}: {
  design: WalletDesign;
  name: string;
  email?: string;
  qrValue: string;
  badgeId?: string;
  school?: string;
  team?: string;
  points?: number;
  status?: string;
  organization?: string;
  assignment?: string;
  demo?: boolean;
}) {
  const selected = designs[design];
  if (!selected) throw new Error("Unknown design");
  if (!cache.has(design)) cache.set(design, loadDesign(selected.folder));
  const { color, role, images } = cache.get(design)!;
  validText(name, 256, "name");
  validText(email, 254, "email", true);
  email = email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Invalid email");
  }
  validText(qrValue, 1024, "barcode");
  validText(badgeId, 128, "badge ID", true);
  validText(school, 64, "school", true);
  validText(team, 256, "team", true);
  validText(status, 100, "status");
  validText(organization, 256, "organization", true);
  validText(assignment, 100, "assignment", true);
  const {
    venue,
    scheduleUrl,
    relevanceStart,
    relevanceEnd,
    expirationDate,
  } = event;

  const identity = passIdentity(role, badgeId, school);
  // WalletWallet allows 10 back fields; a hacker with a school and team uses all 10,
  // so the points link takes the "Full name" row (the name is already on the front).
  const backFields: {
    label: string;
    value: string;
    changeMessage?: string;
  }[] = [
    points === undefined
      ? { label: "Full name", value: name }
      : {
          label: "Points history",
          value: "https://app.hackcanada.org/points-history",
        },
    ...(email ? [{ label: "Registration email", value: email }] : []),
    ...(school ? [{ label: "School", value: school }] : []),
    ...(team ? [{ label: "Team", value: team }] : []),
    { label: "Event", value: "Hack Canada · January 8–10, 2027" },
    { label: "Venue", value: `${venue.name} · ${venue.address}` },
    {
      label: "Check-in status",
      value: demo ? "Demo only" : status,
      changeMessage: "Check-in status: %@",
    },
    {
      label: "Check-in",
      value: demo
        ? "Sample credential. Does not grant admission."
        : selected.instructions,
    },
    { label: "Schedule & portal", value: scheduleUrl },
    { label: "Directions", value: venue.directionsUrl },
  ];
  if (organization) backFields.push({ label: "Organization", value: organization });
  if (assignment) {
    backFields.push({
      label: "Assignment",
      value: assignment,
      changeMessage: "Your updated assignment: %@",
    });
  }
  if (design === "shell") {
    backFields.push({ label: "Judging contact", value: "judge@hackcanada.org" });
  }

  return {
    ...images,
    organizationName: "Hack Canada",
    description: event.name,
    color,
    // iOS 27 draws only one header field, so points replace the date for hackers.
    // No changeMessage: points move often and each change would notify.
    // hack-canada-admin/lib/wallet-points.ts updates this field by its label.
    headerFields: [
      points === undefined
        ? { label: "JANUARY", value: "8–10" }
        : { label: "POINTS", value: String(points) },
    ],
    primaryFields: [{ value: name }],
    secondaryFields: [
      { label: "ROLE / ID", value: identity },
      { label: "VENUE", value: venue.name },
    ],
    footerFields: [{ value: identity }],
    backFields,
    barcodeFormat: "QR" as const,
    barcodeValue: qrValue,
    ...(demo ? { barcodeAltText: "DEMO · NO ADMISSION" } : {}),
    locations: [
      {
        latitude: venue.latitude,
        longitude: venue.longitude,
        relevantText: demo ? "Hack Canada demo pass." : selected.arrival,
      },
    ],
    relevantDates: [{ startDate: relevanceStart, endDate: relevanceEnd }],
    expirationDate,
    sharingProhibited: true,
    featuredActions: [
      { identifier: "schedule", type: "viewSchedule", url: scheduleUrl },
      {
        identifier: "venue",
        type: "place",
        placeIdentifier: venue.applePlaceIdentifier,
        url: venue.directionsUrl,
      },
    ],
  };
}
