import assert from "node:assert/strict";

import {
  LOGGED_OUT_VIEWER,
  matchesAudience,
  type BannerViewer,
} from "./banner-audience";

const loggedIn = (overrides: Partial<BannerViewer> = {}): BannerViewer => ({
  loggedIn: true,
  role: "unassigned",
  applicationStatus: "not_applied",
  submissionStatus: null,
  hasApplication: false,
  rsvpAt: null,
  travelDecision: null,
  hasTeam: false,
  ...overrides,
});

assert.equal(matchesAudience([], LOGGED_OUT_VIEWER), true);
assert.equal(matchesAudience(null, loggedIn()), true);
assert.equal(matchesAudience(["logged_out"], LOGGED_OUT_VIEWER), true);
assert.equal(matchesAudience(["logged_in"], LOGGED_OUT_VIEWER), false);
assert.equal(matchesAudience(["logged_in"], loggedIn()), true);
assert.equal(matchesAudience(["not_applied"], LOGGED_OUT_VIEWER), false);

assert.equal(matchesAudience(["not_applied"], loggedIn()), true);
assert.equal(
  matchesAudience(
    ["not_applied"],
    loggedIn({ hasApplication: true, submissionStatus: "draft" }),
  ),
  false,
);
assert.equal(
  matchesAudience(
    ["draft"],
    loggedIn({ hasApplication: true, submissionStatus: "draft" }),
  ),
  true,
);
assert.equal(matchesAudience(["draft"], loggedIn()), false);

const acceptedNoRsvp = loggedIn({
  applicationStatus: "accepted",
  role: "unassigned",
});
assert.equal(matchesAudience(["not_rsvpd"], acceptedNoRsvp), true);
assert.equal(matchesAudience(["rsvpd"], acceptedNoRsvp), false);
assert.equal(matchesAudience(["hacker"], acceptedNoRsvp), false);

const acceptedEpoch = loggedIn({
  applicationStatus: "accepted",
  rsvpAt: new Date(0),
});
assert.equal(matchesAudience(["not_rsvpd"], acceptedEpoch), true);
assert.equal(matchesAudience(["rsvpd"], acceptedEpoch), false);

const acceptedRsvp = loggedIn({
  applicationStatus: "accepted",
  role: "hacker",
  rsvpAt: new Date("2026-12-01T00:00:00Z"),
  hasTeam: true,
});
assert.equal(matchesAudience(["rsvpd"], acceptedRsvp), true);
assert.equal(matchesAudience(["hacker"], acceptedRsvp), true);
assert.equal(matchesAudience(["no_team"], acceptedRsvp), false);

assert.equal(
  matchesAudience(
    ["waitlisted", "rejected"],
    loggedIn({ applicationStatus: "waitlisted" }),
  ),
  true,
);
assert.equal(matchesAudience(["unknown"], loggedIn()), false);
assert.equal(
  matchesAudience(
    ["travel_approved"],
    loggedIn({ travelDecision: "approved" }),
  ),
  true,
);
assert.equal(matchesAudience(["no_team"], loggedIn()), true);
assert.equal(matchesAudience(["no_team"], LOGGED_OUT_VIEWER), false);

console.log("banner audience check ok");
