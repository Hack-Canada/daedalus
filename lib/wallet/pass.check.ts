import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { artworkForRole, passArtwork, passFileName, passIdentity, passSchool } from "./artwork";
import { fillTemplate, walletClient } from "./client";
import { walletDevice } from "./device";
import {
  hackerDesignFor,
  hackerSchool,
  hackerTemplateValues,
} from "./hacker-design";
import {
  designForRole,
  isWalletRole,
  profileQrValue,
  walletPass,
} from "./pass";

function kitFile(folder: string, ...parts: string[]) {
  return readFileSync(join(process.cwd(), "lib", "wallet", "kit", folder, ...parts));
}

function publicFile(slug: string, file: string) {
  return readFileSync(join(process.cwd(), "public", "wallet", slug, file));
}

function dataUri(file: Buffer) {
  return `data:image/png;base64,${file.toString("base64")}`;
}

assert.equal(designForRole("hacker"), "first-light");
assert.equal(hackerDesignFor("ada@example.com", false), "first-light");
assert.equal(hackerDesignFor("ada@example.com", true), "welcome-back");
assert.equal(hackerDesignFor("SavNitya@gmail.com", true), "flag-captured");
assert.equal(hackerSchool(""), "Hacker");
assert.deepEqual(
  hackerTemplateValues("welcome-back", {
    name: "Ada Lovelace",
    email: "ada@example.com",
    qrValue: profileQrValue("user-1"),
    school: "",
    team: "",
    points: 4,
  }),
  {
    name: "Ada Lovelace",
    school: "Hacker",
    email: "ada@example.com",
    points: "4",
    qr_value: profileQrValue("user-1"),
  },
);
assert.deepEqual(
  fillTemplate(
    { backFields: [{ label: "Team", value: "{{team}}" }, { label: "Event", value: "HC27" }] },
    hackerTemplateValues("first-light", {
      name: "Ada Lovelace",
      email: "ada@example.com",
      qrValue: profileQrValue("user-1"),
    }),
  ),
  { backFields: [{ label: "Event", value: "HC27" }] },
);
assert.equal(
  hackerTemplateValues("first-light", {
    name: "Ada Lovelace",
    email: "ada@example.com",
    qrValue: profileQrValue("user-1"),
    team: "Team Beaver",
  }).team,
  "Team Beaver",
);
assert.equal(designForRole("judge"), "shell");
assert.equal(designForRole("sponsor"), "northern");
assert.equal(designForRole("organizer"), "moonwatch");
assert.equal(designForRole("admin"), "moonwatch");
assert.equal(isWalletRole("hacker"), true);
assert.equal(isWalletRole("organizer"), true);
assert.equal(isWalletRole("mentor"), false);
assert.equal(
  profileQrValue("abc"),
  "https://app.hackcanada.org/profile/abc",
);

for (const design of ["cloud", "shell", "northern", "moonwatch"] as const) {
  const art = passArtwork[design];
  const iosBackground = kitFile(art.kit, "background.png");
  const normalBackground = kitFile(art.kit, "normal", "background.png");
  const normalWebp = kitFile(art.kit, "normal", "background.webp");
  const strip = kitFile(art.kit, "strip.png");
  const classicStrip = kitFile(art.kit, "strip-classic.png");
  assert.ok(classicStrip.length > 0);
  assert.notEqual(strip.equals(classicStrip), true);
  assert.equal(publicFile(art.slug, "background.png").equals(normalBackground), true);
  assert.equal(publicFile(art.slug, "background.webp").equals(normalWebp), true);
  assert.equal(publicFile(art.slug, "strip.png").equals(strip), true);
  if (design !== "moonwatch") {
    assert.equal(publicFile(art.slug, "background.png").equals(iosBackground), false);
  }

  const pass = walletPass({
    design,
    name: "Ada Lovelace",
    email: "ada@example.com",
    qrValue: profileQrValue("user-1"),
  });
  assert.equal(pass.barcodeFormat, "QR");
  assert.equal(pass.barcodeValue, "https://app.hackcanada.org/profile/user-1");
  assert.equal(pass.sharingProhibited, true);
  assert.equal("logoText" in pass, false);
  assert.equal(pass.headerFields[0]?.label, "JANUARY");
  assert.equal(pass.headerFields[0]?.value, "8–10");
  assert.ok(pass.logoURL.startsWith("data:image/png;base64,"));
  assert.equal(pass.backgroundURL, dataUri(iosBackground));
  assert.equal(pass.stripURL, dataUri(strip));
  assert.equal(pass.primaryFields[0]?.value, "Ada Lovelace");
  assert.deepEqual(pass.secondaryFields, [
    { label: "ROLE / ID", value: passIdentity(art.roleLabel) },
    { label: "VENUE", value: "Myhal Centre" },
  ]);
  assert.deepEqual(pass.footerFields, [{ value: passIdentity(art.roleLabel) }]);
  assert.equal(pass.backFields[0]?.label, "Full name");
  assert.equal(pass.backFields[0]?.value, "Ada Lovelace");
  assert.equal(
    pass.backFields.some(
      (field) =>
        field.label === "Registration email" && field.value === "ada@example.com",
    ),
    true,
  );
  assert.equal(pass.featuredActions.length, 2);
  assert.equal(
    pass.featuredActions[0]?.url,
    "https://app.hackcanada.org/schedule",
  );
  assert.equal("barcodeAltText" in pass, false);
}

const badged = walletPass({
  design: "cloud",
  name: "Ada Lovelace",
  email: "ada@example.com",
  qrValue: profileQrValue("user-1"),
  badgeId: "HC-0274",
});
assert.equal(badged.secondaryFields[0]?.value, "HACKER • HC-0274");
assert.equal(passIdentity("Hacker Pass", "HC-0274"), "HACKER • HC-0274");

const schooled = walletPass({
  design: "cloud",
  name: "Ada Lovelace",
  email: "ada@example.com",
  qrValue: profileQrValue("user-1"),
  school: passSchool("hacker", " University of  Waterloo "),
});
assert.equal(schooled.footerFields[0]?.value, "HACKER • University of Waterloo");
assert.ok(schooled.backFields.some((field) => field.label === "School"));
assert.ok(schooled.backFields.length <= 10);

const hacker = {
  design: "cloud" as const,
  name: "Ada Lovelace",
  email: "ada@example.com",
  qrValue: profileQrValue("user-1"),
  school: "University of Waterloo",
  team: "Team Beaver",
  points: 120,
};
async function syncMethods(stored: unknown, attendee: typeof hacker) {
  const methods: string[] = [];
  const request = (async (_url: string, init: RequestInit) => {
    methods.push(init.method!);
    return Response.json({ body: stored });
  }) as unknown as typeof fetch;
  await walletClient("test", request).syncPass("serial", attendee);
  return methods;
}
assert.equal(walletPass(hacker).backFields.length, 10);
assert.deepEqual(walletPass({ ...hacker, points: 0 }).headerFields, [
  { label: "POINTS", value: "0" },
]);
assert.deepEqual(
  await syncMethods(walletPass(hacker), { ...hacker, points: 95 }),
  ["GET", "PUT"],
);
assert.deepEqual(await syncMethods(walletPass(hacker), hacker), ["GET"]);
assert.deepEqual(
  await syncMethods(walletPass(hacker), { ...hacker, team: "New Team" }),
  ["GET", "PUT"],
);
assert.deepEqual(
  await syncMethods(walletPass(hacker), { ...hacker, team: "" }),
  ["GET", "PUT"],
);

const templated = {
  design: "welcome-back" as const,
  name: "Ada Lovelace",
  email: "ada@example.com",
  qrValue: profileQrValue("user-1"),
  school: "University of Waterloo",
  points: 12,
};
const templateCalls: { method: string; body?: unknown }[] = [];
const templateRequest = (async (_url: string, init: RequestInit) => {
  templateCalls.push({
    method: init.method!,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
  });
  return Response.json({
    template: "c12a128d-77a1-44ba-95b1-921151f65de8",
    values: hackerTemplateValues("welcome-back", templated),
  });
}) as unknown as typeof fetch;
async function checkTemplateSync() {
  await walletClient("test", templateRequest).syncPass("serial", templated);
  assert.deepEqual(
    templateCalls.map((call) => call.method),
    ["GET"],
  );
}
assert.equal(passSchool("hacker", "Not Applicable"), "");
assert.equal(passSchool("judge", "University of Waterloo"), "");
assert.equal(passSchool("hacker", "x".repeat(300)).length, 64);

assert.equal(artworkForRole("hacker").slug, "first-light");
assert.equal(artworkForRole("hacker", "welcome-back").slug, "welcome-back");
assert.equal(artworkForRole("hacker", "flag-captured").kit, "Flag-Captured");
for (const design of ["first-light", "welcome-back", "flag-captured"] as const) {
  const art = passArtwork[design];
  assert.equal(
    publicFile(art.slug, "background.png").equals(
      kitFile(art.kit, "normal", "background.png"),
    ),
    true,
  );
  assert.ok(kitFile(art.kit, "background.png").length > 0);
  assert.ok(kitFile(art.kit, "strip.png").length > 0);
}
assert.equal(artworkForRole("hacker").color, "#004a8c");
assert.equal(artworkForRole("judge").roleLabel, "Judge Pass");
assert.equal(artworkForRole("sponsor").wallet, true);
assert.equal(artworkForRole("organizer").slug, "moonwatch");
assert.equal(artworkForRole("admin").roleLabel, "Organizer Pass");
assert.equal(artworkForRole("mentor").wallet, false);
assert.equal(passFileName("Hacker Pass"), "hack-canada-2027-hacker-pass.png");
assert.deepEqual(walletDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)"), {
  appleFirst: true,
  phone: true,
});
assert.deepEqual(walletDevice("Mozilla/5.0 (Linux; Android 14; Pixel) Mobile"), {
  appleFirst: false,
  phone: true,
});
assert.deepEqual(walletDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), {
  appleFirst: true,
  phone: false,
});
assert.deepEqual(walletDevice("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)"), {
  appleFirst: true,
  phone: true,
});
assert.deepEqual(walletDevice("Mozilla/5.0 (Linux; Android 14; Pixel Tablet)"), {
  appleFirst: false,
  phone: true,
});

await checkTemplateSync();
console.log("wallet pass check ok");
