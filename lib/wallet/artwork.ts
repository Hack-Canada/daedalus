import { displayRole } from "@/lib/role-label";

import { isWalletRole } from "./roles";

type WalletDesign =
  | "cloud"
  | "first-light"
  | "welcome-back"
  | "flag-captured"
  | "shell"
  | "northern"
  | "moonwatch";

export const PASS_CREAM = "#FFF8E7";

export const passArtwork = {
  cloud: {
    kit: "10-Cloud-Nine",
    slug: "cloud",
    color: "#004a8c",
    roleLabel: "Hacker Pass",
  },
  "first-light": {
    kit: "First-Light",
    slug: "first-light",
    color: "#004a8c",
    roleLabel: "Hacker Pass",
  },
  "welcome-back": {
    kit: "Welcome-Back",
    slug: "welcome-back",
    color: "#004a8c",
    roleLabel: "Hacker Pass",
  },
  "flag-captured": {
    kit: "Flag-Captured",
    slug: "flag-captured",
    color: "#004a8c",
    roleLabel: "Hacker Pass",
  },
  shell: {
    kit: "03-Shell-Garden",
    slug: "shell",
    color: "#951d4c",
    roleLabel: "Judge Pass",
  },
  northern: {
    kit: "06-Northern-Lights",
    slug: "northern",
    color: "#06162c",
    roleLabel: "Sponsor Pass",
  },
  moonwatch: {
    kit: "04-Moonwatch",
    slug: "moonwatch",
    color: "#15112f",
    roleLabel: "Organizer Pass",
  },
} as const;

export function artworkForRole(
  role: string | null | undefined,
  design?: WalletDesign,
) {
  const chosen: WalletDesign =
    design ??
    (role === "judge"
      ? "shell"
      : role === "sponsor"
        ? "northern"
        : role === "organizer" || role === "admin"
          ? "moonwatch"
          : role === "hacker"
            ? "first-light"
            : "cloud");
  const art = passArtwork[chosen];
  return {
    ...art,
    design: chosen,
    wallet: isWalletRole(role),
    roleLabel: isWalletRole(role)
      ? art.roleLabel
      : `${displayRole(role)} Pass`,
  };
}

export function passFileName(roleLabel: string) {
  return `hack-canada-2027-${roleLabel.toLowerCase().replaceAll(" ", "-")}.png`;
}

// Custom school names are free text, so cap them below the wallet field limit.
export function passSchool(
  role: string | null | undefined,
  school: string | null | undefined,
) {
  const name = school?.trim().replace(/\s+/g, " ") ?? "";
  if (
    role !== "hacker" ||
    /^(not applicable|n\/?a|other \(please specify\))$/i.test(name)
  ) {
    return "";
  }
  return name.length > 64 ? `${name.slice(0, 63).trimEnd()}…` : name;
}

export function passIdentity(roleLabel: string, badgeId = "", school = "") {
  return [
    roleLabel.replace(/ Pass$/, "").toUpperCase(),
    badgeId.trim(),
    school.trim(),
  ]
    .filter(Boolean)
    .join(" • ");
}
