export type BannerViewer = {
  loggedIn: boolean;
  role: string | null;
  applicationStatus: string | null;
  submissionStatus: string | null;
  hasApplication: boolean;
  rsvpAt: Date | null;
  travelDecision: string | null;
  hasTeam: boolean;
};

export const LOGGED_OUT_VIEWER: BannerViewer = {
  loggedIn: false,
  role: null,
  applicationStatus: null,
  submissionStatus: null,
  hasApplication: false,
  rsvpAt: null,
  travelDecision: null,
  hasTeam: false,
};

const ROLE_AUDIENCES = new Set([
  "hacker",
  "mentor",
  "volunteer",
  "judge",
  "sponsor",
  "organizer",
  "admin",
]);

// Cancel stores Unix epoch in rsvpAt, and restore leaves it there.
function hasRealRsvp(rsvpAt: Date | null) {
  return rsvpAt != null && rsvpAt.getTime() > 0;
}

function matchesOne(key: string, viewer: BannerViewer): boolean {
  switch (key) {
    case "logged_in":
      return viewer.loggedIn;
    case "logged_out":
      return !viewer.loggedIn;
    case "not_applied":
      return (
        viewer.loggedIn &&
        viewer.applicationStatus === "not_applied" &&
        !viewer.hasApplication
      );
    case "draft":
      return viewer.loggedIn && viewer.submissionStatus === "draft";
    case "pending":
    case "accepted":
    case "waitlisted":
    case "rejected":
    case "cancelled":
      return viewer.loggedIn && viewer.applicationStatus === key;
    case "rsvpd":
      return (
        viewer.loggedIn &&
        viewer.applicationStatus === "accepted" &&
        hasRealRsvp(viewer.rsvpAt)
      );
    case "not_rsvpd":
      return (
        viewer.loggedIn &&
        viewer.applicationStatus === "accepted" &&
        !hasRealRsvp(viewer.rsvpAt)
      );
    case "travel_approved":
      return viewer.loggedIn && viewer.travelDecision === "approved";
    case "no_team":
      return viewer.loggedIn && !viewer.hasTeam;
    default:
      return viewer.loggedIn && ROLE_AUDIENCES.has(key) && viewer.role === key;
  }
}

export function matchesAudience(
  audience: string[] | null | undefined,
  viewer: BannerViewer,
) {
  if (!audience || audience.length === 0) return true;
  return audience.some((key) => matchesOne(key, viewer));
}
