import fs from "node:fs";
import { launch, context, shot, settle, BASE } from "./lib.mjs";
const qrPng = fs.readFileSync(new URL("./qr-prep.png", import.meta.url));
const b = await launch();
const ctx = await context(b, { user: "alex", phase: "during-event" });
// The Hackathon Prep template hot-links api.qrserver.com; serve a locally generated QR instead.
await ctx.route("**://api.qrserver.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: qrPng }));
const p = await ctx.newPage();
await p.goto(BASE + "/email-preview"); await settle(p, 3000);
await shot(p, "email-qr", { full: false }); // first template = throwaway QR entry
await p.getByText("Hackathon Prep", { exact: true }).first().click();
await settle(p, 3000);
await shot(p, "email-prep", { full: false });
await b.close();
