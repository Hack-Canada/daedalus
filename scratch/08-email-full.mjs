import fs from "node:fs";
import { launch, context, settle, BASE, OUT } from "./lib.mjs";
const qrPng = fs.readFileSync(new URL("./qr-prep.png", import.meta.url));
const b = await launch();
const ctx = await context(b, { user: "alex", phase: "during-event" });
await ctx.route("**://api.qrserver.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: qrPng }));
const p = await ctx.newPage();
for (const [name, id] of [["email-qr-full", "qr-code"], ["email-prep-full", "hackathon-prep"]]) {
  await p.goto(`${BASE}/api/email-preview?template=${id}`); await settle(p, 2500);
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log(name, await p.evaluate(() => document.documentElement.scrollHeight));
}
await b.close();
