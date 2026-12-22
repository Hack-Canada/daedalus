const LABELS: Record<string, string> = {
  hacker: "Hacker",
  unassigned: "Hacker",
  organizer: "Organizer",
  admin: "Admin",
  volunteer: "Volunteer",
  mentor: "Mentor",
  judge: "Judge",
  sponsor: "Sponsor",
};

export function displayRole(role: string | null | undefined) {
  if (!role) return "Hacker";
  return LABELS[role] ?? "Hacker";
}
