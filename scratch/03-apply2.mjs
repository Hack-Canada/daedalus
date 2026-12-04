import { launch, context, shot, settle, sql, BASE } from "./lib.mjs";
const ALEX = "00000000-0000-4000-8000-00000000a1ec";
const b = await launch();
const ctx = await context(b, { user: "alex", phase: "registration-open" });
const p = await ctx.newPage();

// Team page: open the join-requests pane
await p.goto(BASE + "/apply/teams"); await settle(p, 2500);
await p.getByRole("button", { name: /join requests/ }).click();
await p.waitForTimeout(1500);
await shot(p, "apply-team-requests", { full: false });

// Normal form step 2, partway through
await p.goto(BASE + "/apply/normal"); await settle(p, 2500);
await p.getByRole("button", { name: "Next" }).click();
await p.waitForTimeout(2500);
const areas = p.locator("#apply-form textarea");
console.log("textareas", await areas.count());
await areas.nth(0).click();
await areas.nth(0).pressSequentially("Reykjavík. I'd pack a rain shell, my film camera, a paperback, and the half-finished transit app I keep promising to ship. Layovers are the best place to debug.", { delay: 5 });
await areas.nth(1).click();
await areas.nth(1).pressSequentially("Last winter I built a bus-arrival predictor for Waterloo's GRT network. The key decision was", { delay: 5 });
await p.mouse.click(5, 5);
await p.evaluate(() => window.scrollTo(0, 0));
await p.waitForTimeout(800);
await shot(p, "apply-form-step2");
await b.close();
// put Alex's draft back on the team track (clicking Next saved it as normal)
sql(`UPDATE "hackerApplication" SET "applicationType"='team', "isTeam"=true, "shortAnswer1"=NULL, "shortAnswer2"=NULL WHERE "userId"='${ALEX}';`);
