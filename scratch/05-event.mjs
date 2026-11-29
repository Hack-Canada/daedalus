import { launch, context, shot, settle, sql, BASE } from "./lib.mjs";
const ALEX = "00000000-0000-4000-8000-00000000a1ec";
const only = process.argv[2];
sql(`UPDATE "hackerApplication" SET "hackathonsAttended"='3' WHERE "userId"='${ALEX}';`);
const b = await launch();

if (!only || only === "review") {
  const ctx = await context(b, { user: "alex", phase: "registration-open" });
  const p = await ctx.newPage();
  await p.goto(BASE + "/apply/review"); await settle(p, 2500);
  await shot(p, "apply-review");
  await ctx.close();
}

if (!only || only === "rsvp") {
  // Accepted, not yet RSVP'd (role still unassigned): the only state /rsvp renders in.
  sql(`UPDATE "user" SET role='unassigned', "applicationStatus"='accepted', "acceptedAt"='2026-02-20 15:00', "rsvpAt"=NULL WHERE id='${ALEX}';`);
  const ctx = await context(b, { user: "alex", phase: "pre-event" });
  const p = await ctx.newPage();
  await p.goto(BASE + "/rsvp"); await settle(p, 2500);
  await p.fill('input[name="emergencyContactName"]', "Carmen Rivera");
  await p.fill('input[name="relationshipToParticipant"]', "Parent");
  await p.locator('input[type="tel"]').first().fill("514 555 0142");
  await p.mouse.click(5, 5); await p.waitForTimeout(500);
  await shot(p, "rsvp");
  await ctx.close();
}

// During the event: Alex is an RSVP'd hacker.
sql(`UPDATE "user" SET role='hacker', "applicationStatus'='accepted', "rsvpAt"='2026-02-22 15:00' WHERE id='${ALEX}';`.replace(`"applicationStatus'`, `"applicationStatus"`));
const ctx = await context(b, { user: "alex", phase: "during-event" });
const p = await ctx.newPage();
for (const [name, path] of [
  ["dashboard", "/"],
  ["schedule", "/schedule"],
  ["qr-code", "/qr-code"],
  ["challenges", "/challenges"],
  ["shop", "/shops"],
  ["points-history", "/points-history"],
  ["profile", `/profile/${ALEX}`],
]) {
  if (only && only !== "event" && only !== name) continue;
  await p.goto(BASE + path); await settle(p, 3000);
  await shot(p, name, { full: name === "profile" ? true : "auto" });
}
await b.close();
