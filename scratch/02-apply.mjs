import { launch, context, shot, settle, sql, BASE } from "./lib.mjs";
const ALEX = "00000000-0000-4000-8000-00000000a1ec";
// Application-time state: Alex hasn't submitted yet; team-track draft.
sql(`UPDATE "user" SET role='unassigned', "applicationStatus"='not_applied', "acceptedAt"=NULL, "rsvpAt"=NULL WHERE id='${ALEX}';
     UPDATE "hackerApplication" SET "submissionStatus"='draft', "applicationType"='team' WHERE "userId"='${ALEX}';`);
const b = await launch();
const ctx = await context(b, { user: "alex", phase: "registration-open" });
const p = await ctx.newPage();
await p.goto(BASE + "/apply"); await settle(p, 3000);
const panel = p.locator("section[aria-labelledby='normal-title']");
await panel.hover({ position: { x: 200, y: 300 } }); await p.waitForTimeout(1500);
await shot(p, "apply-tracks-hover", { full: false });

await p.goto(BASE + "/apply/normal"); await settle(p, 2500);
await shot(p, "apply-form");

await p.goto(BASE + "/apply/teams"); await settle(p, 2500);
await shot(p, "apply-team");
await b.close();
