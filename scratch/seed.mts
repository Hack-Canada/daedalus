// THROWAWAY seed for writeup screenshots. Local container only. All people are fictional.
import bcrypt from "bcryptjs";
import pg from "pg";

const { Pool } = pg;
const pool = new Pool({
  connectionString: "postgres://postgres:pw@localhost:55432/postgres",
});
const q = (text: string, values: unknown[] = []) => pool.query(text, values);

const PASSWORD = "hackcanada-demo";
const hash = bcrypt.hashSync(PASSWORD, 10);
// NB: run with TZ=UTC. The columns are timestamp-without-time-zone and drizzle reads them as UTC;
// node-postgres serializes Dates in the process TZ, so a non-UTC TZ shifts every time.
// Eastern time; DST began 2026-03-08 02:00, so Sunday-morning times are EDT (-04:00).
const et = (s: string) => new Date(`${s}${s >= "2026-03-08T02:00" && s < "2026-11-01" ? "-04:00" : "-05:00"}`); // Eastern (EST, March 6-8 2026 is before DST)

// local-only convenience: app-side $defaultFn ids get a DB default so raw SQL inserts work
await q(`DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='id' AND data_type='text' LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN id SET DEFAULT gen_random_uuid()::text', r.table_name);
  END LOOP; END $$`);
// wipe
await q(`TRUNCATE "user","eventConfig","schedule","challenges","shopItem","banner","mailingListSubscriber" CASCADE`);

await q(
  `INSERT INTO "eventConfig" (id, phase, "registrationOpen", "registrationClose", "eventStart", "eventEnd")
   VALUES ('default', NULL, $1, $2, $3, $4)`,
  [
    "2026-02-05T00:00:00-05:00",
    "2026-02-28T23:59:59-05:00",
    "2026-03-06T16:00:00-05:00",
    "2026-03-08T16:00:00-05:00", // as committed (this is 17:00 EDT; see MANIFEST observations)
  ],
);

type U = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  first: string;
  last: string;
  school: string;
  level: string;
  track: "quick" | "normal" | "team" | null;
  submission: "draft" | "submitted" | null;
};

const FIRST = [
  "Maya", "Liam", "Priya", "Noah", "Zara", "Ethan", "Aisha", "Lucas", "Chloe", "Omar",
  "Hana", "Mateo", "Sofia", "Kai", "Amara", "Leo", "Nadia", "Theo", "Yuki", "Isaac",
  "Elena", "Ravi", "Grace", "Felix", "Mei", "Jonah", "Layla", "Owen", "Ines", "Dev",
  "Clara", "Arjun", "Rosa", "Sami", "Wren", "Tariq", "Lena", "Marco",
];
const LAST = [
  "Chen", "Tremblay", "Patel", "Nguyen", "Singh", "Martin", "Okafor", "Roy", "Kim", "Haddad",
  "Sato", "Garcia", "Rossi", "Lee", "Mensah", "Dubois", "Ali", "Fraser", "Tanaka", "Cohen",
  "Petrov", "Iyer", "Campbell", "Wagner", "Lin", "Morrison", "Khan", "Murphy", "Silva", "Shah",
  "Bouchard", "Rao", "Moreno", "Yilmaz", "Gallagher", "Aziz", "Hoffmann", "Bianchi",
];
const SCHOOLS = [
  "University of Waterloo", "University of Toronto", "McGill University",
  "University of British Columbia", "Queen's University", "Toronto Metropolitan University",
  "Wilfrid Laurier University", "McMaster University", "University of Ottawa", "Western University",
];
const LEVELS = [
  "Undergraduate University (3+ year)",
  "Undergraduate University (2 year - community college or similar)",
  "Secondary/High School",
  "Master's Degree",
];
const STATUSES = ["pending", "pending", "accepted", "accepted", "accepted", "waitlisted", "rejected", "not_applied"];
const TRACKS = ["quick", "normal", "team", "normal", "quick"] as const;

const users: U[] = [];

const alex: U = {
  id: "00000000-0000-4000-8000-00000000a1ec",
  name: "Alex Rivera",
  email: "alex.rivera@example.com",
  role: "hacker",
  status: "accepted",
  first: "Alex",
  last: "Rivera",
  school: "University of Waterloo",
  level: "Undergraduate University (3+ year)",
  track: "team",
  submission: "submitted",
};
const organizer: U = {
  id: "00000000-0000-4000-8000-0000000000aa",
  name: "Jordan Okafor",
  email: "jordan.organizer@example.com",
  role: "admin",
  status: "not_applied",
  first: "Jordan",
  last: "Okafor",
  school: "University of Waterloo",
  level: "Undergraduate University (3+ year)",
  track: null,
  submission: null,
};
users.push(alex, organizer);

for (let i = 0; i < 38; i++) {
  const status = STATUSES[i % STATUSES.length];
  const track = status === "not_applied" ? (i % 2 ? "normal" : null) : TRACKS[i % TRACKS.length];
  users.push({
    id: crypto.randomUUID(),
    name: `${FIRST[i]} ${LAST[i]}`,
    email: `${FIRST[i].toLowerCase()}.${LAST[i].toLowerCase()}@example.com`,
    role: status === "accepted" ? (i % 3 === 0 ? "volunteer" : "hacker") : "unassigned",
    status,
    first: FIRST[i],
    last: LAST[i],
    school: SCHOOLS[i % SCHOOLS.length],
    level: LEVELS[i % LEVELS.length],
    track,
    submission: track ? (status === "not_applied" ? "draft" : "submitted") : null,
  });
}

for (const [i, u] of users.entries()) {
  const created = new Date(Date.UTC(2026, 1, 5 + (i % 20), 14 + (i % 8)));
  await q(
    `INSERT INTO "user" (id, name, email, "emailVerified", password, role, "applicationStatus", "acceptedAt", "rsvpAt", "createdAt", "updatedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
    [
      u.id, u.name, u.email, created, hash, u.role, u.status,
      u.status === "accepted" ? new Date(Date.UTC(2026, 1, 20)) : null,
      u.role === "hacker" || u.role === "volunteer" ? new Date(Date.UTC(2026, 1, 22)) : null,
      created,
    ],
  );
  if (!u.track) continue;
  const slug = u.first.toLowerCase() + u.last.toLowerCase();
  await q(
    `INSERT INTO "hackerApplication" ("userId","firstName","lastName",age,email,github,linkedin,"personalWebsite","shareResume",
       school,"levelOfStudy",country,"shortAnswer1","shortAnswer2","hackathonsAttended","mlhCheckbox1","mlhCheckbox2","mlhCheckbox3",
       "submissionStatus","isTeam","applicationType","needsTravelReimbursement","travelAmount","travelFrom","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'Canada',$12,$13,$14,true,true,$15,$16,$17,$18,$19,$20,$21,$22,$22)`,
    [
      u.id, u.first, u.last, 19 + (i % 5), u.email,
      `https://github.com/${slug}`, `https://linkedin.com/in/${slug}`,
      u === alex ? "https://alexrivera.example.com" : null,
      i % 2 === 0, u.school, u.level,
      u.track === "normal" ? "Reykjavík, with a rain shell, a film camera and a half-finished side project to work on during the layover." : null,
      u.track === "normal" ? "I built a transit-delay predictor for my city's bus network. The hardest call was ditching the ML model for a simple heuristic that turned out to be more accurate." : null,
      String(i % 6), i % 3 === 0,
      u.submission, u.track === "team", u.track,
      u === alex ? true : i % 7 === 0,
      u === alex ? 120 : i % 7 === 0 ? 150 : null,
      u === alex ? "Montréal, QC" : i % 7 === 0 ? "Ottawa, ON" : null,
      new Date(Date.UTC(2026, 1, 10 + (i % 15))),
    ],
  );
}

// Alex's profile
const alexProfileId = crypto.randomUUID();
await q(
  `INSERT INTO profile (id,"userId",bio,hobbies,skills,"askMeAbout") VALUES ($1,$2,$3,$4,$5,$6)`,
  [
    alexProfileId,
    alex.id,
    "Third-year Software Engineering at Waterloo. I like building tools that make messy real-world data feel simple: transit, weather, and anything with a map.",
    "Bouldering, Film photography, Making way too much pasta, Late-night Mario Kart",
    ["TypeScript", "React", "Next.js", "Python", "PostgreSQL", "Rust", "Figma", "Mapbox"],
    "Why every bus app gets arrival times wrong, and the one trick that fixes most of it.",
  ],
);
for (const [platform, url] of [
  ["github", "https://github.com/alexrivera"],
  ["linkedin", "https://linkedin.com/in/alexrivera"],
  ["instagram", "https://instagram.com/alex.shoots.film"],
  ["portfolio", "https://alexrivera.example.com"],
]) {
  await q(`INSERT INTO "profileIntegration" ("profileId",platform,url) VALUES ($1,$2,$3)`, [alexProfileId, platform, url]);
}
// a few other profiles
for (const u of users.slice(2, 12)) {
  await q(`INSERT INTO profile ("userId",bio,skills,"askMeAbout") VALUES ($1,$2,$3,$4)`, [
    u.id,
    `${u.school} student who loves hackathons.`,
    ["Python", "React", "Figma"].slice(0, 1 + (u.first.length % 3)),
    "My last hackathon project",
  ]);
}

// Teams
const byFirst = (f: string) => users.find((u) => u.first === f)!;
const maya = byFirst("Maya"), noah = byFirst("Noah"), priya = byFirst("Priya"), liam = byFirst("Liam");
const teamId = "11111111-2222-4333-8444-555555555555";
await q(
  `INSERT INTO team (id,name,"isPublic","inviteToken","lookingFor","answersLocked",essay,"essayUpdatedBy","essayUpdatedAt","createdBy","createdAt")
   VALUES ($1,'Maple Byte',true,'mapleb-yte7-k2q9',$2,false,$3,$4,$5,$6,$7)`,
  [
    teamId,
    "One more builder who enjoys hardware or embedded work. We have frontend, backend and design covered.",
    "We met in a second-year systems course at Waterloo when Maya and I were the only two people who showed up to a 8:30 a.m. tutorial during a snowstorm. Noah joined after he fixed our broken CI the night before a group project was due. Maya is our designer and thinks in user flows; Noah is the infrastructure person who quietly makes everything reliable; I bounce between backend and maps. We all want to get better at scoping: our last project tried to do too much. Hack Canada is our chance to ship something small, polished and genuinely useful together.",
    alex.id,
    new Date(Date.UTC(2026, 1, 18, 2, 14)),
    alex.id,
    new Date(Date.UTC(2026, 1, 12)),
  ],
);
const mars: Record<string, string> = {
  [alex.id]: "A solar-powered espresso machine. Morale is a life-support system.",
  [maya.id]: "My sketchbook, so we can design the first Martian city by hand.",
  [noah.id]: "A Raspberry Pi with a long-range radio, because someone has to keep us online.",
};
for (const [i, u] of [alex, maya, noah].entries()) {
  // these three are team-track
  await q(`UPDATE "hackerApplication" SET "applicationType"='team', "isTeam"=true, "shortAnswer1"=NULL, "shortAnswer2"=NULL WHERE "userId"=$1`, [u.id]);
  await q(`INSERT INTO "teamMember" ("teamId","userId","marsAnswer","joinedAt") VALUES ($1,$2,$3,$4)`, [
    teamId, u.id, mars[u.id], new Date(Date.UTC(2026, 1, 12, 15 + i)),
  ]);
}
for (const [u, via, msg] of [
  [priya, "public", "Hi! I've done two hardware hacks with Arduino and ESP32 and would love to build something physical with you."],
  [liam, "link", "Maya sent me the link. I'm a backend dev who's been learning embedded Rust."],
] as const) {
  await q(`INSERT INTO "teamRequest" ("teamId","userId",status,via,message,"consentAt","createdAt") VALUES ($1,$2,'pending',$3,$4,$5,$5)`, [
    teamId, u.id, via, msg, new Date(Date.UTC(2026, 1, 19, 18)),
  ]);
}
// two more public teams
for (const [name, owner, members, looking] of [
  ["Northern Lights Labs", byFirst("Zara"), [byFirst("Ethan"), byFirst("Aisha"), byFirst("Lucas")], "Full team, but say hi!"],
  ["Poutine Stack", byFirst("Chloe"), [byFirst("Omar")], "Looking for a designer and someone who likes data viz."],
] as const) {
  const id = crypto.randomUUID();
  await q(`INSERT INTO team (id,name,"isPublic","inviteToken","lookingFor","createdBy") VALUES ($1,$2,true,$3,$4,$5)`, [
    id, name, crypto.randomUUID().slice(0, 16), looking, owner.id,
  ]);
  for (const m of [owner, ...members]) {
    await q(`INSERT INTO "teamMember" ("teamId","userId") VALUES ($1,$2)`, [id, m.id]);
  }
}

// RSVP for Alex
await q(
  `INSERT INTO rsvp ("userId","emergencyContactName","relationshipToParticipant","emergencyContactPhoneNumber","dietaryRestrictions","tshirtSize","agreeToTerms","mediaConsent")
   VALUES ($1,'Carmen Rivera','Parent','+15145550142','Vegetarian','M',true,true)`,
  [alex.id],
);

// Schedule: Fri Mar 6 16:00 -> Sun Mar 8 16:00 ET
const sched: [string, string, string, string, string, string?][] = [
  ["Check-in & Registration", "general", "Main Lobby", "2026-03-06T16:00", "2026-03-06T18:00", "Grab your badge and swag."],
  ["Sponsor Fair", "fun", "Atrium", "2026-03-06T17:00", "2026-03-06T18:30", "Meet the companies behind the prizes."],
  ["Opening Ceremony", "ceremonies", "Main Hall", "2026-03-06T18:30", "2026-03-06T19:30", "Kickoff, prizes and rules."],
  ["Team Formation Mixer", "fun", "Room 1100", "2026-03-06T19:30", "2026-03-06T20:00", "Still looking for teammates? Come here."],
  ["Hacking Begins", "general", "Everywhere", "2026-03-06T20:00", "2026-03-06T20:30", "Start building!"],
  ["Dinner", "meals", "Cafeteria", "2026-03-06T20:00", "2026-03-06T21:30", "Pizza and salads."],
  ["Intro to Git & GitHub", "workshops", "Room 2050", "2026-03-06T21:00", "2026-03-06T22:00", "For first-time hackers."],
  ["Late-night Snack", "meals", "Cafeteria", "2026-03-07T00:00", "2026-03-07T00:30", "Timbits and hot chocolate."],
  ["Breakfast", "meals", "Cafeteria", "2026-03-07T08:00", "2026-03-07T09:30", "Bagels, fruit and coffee."],
  ["Building with LLM APIs", "workshops", "Room 2050", "2026-03-07T10:00", "2026-03-07T11:00", "Prompting, tool use and evals."],
  ["Hardware Lab Open", "general", "Makerspace", "2026-03-07T10:00", "2026-03-07T18:00", "Borrow Arduinos, sensors and soldering irons."],
  ["Pitching 101", "workshops", "Room 1100", "2026-03-07T11:30", "2026-03-07T12:15", "How to demo in three minutes."],
  ["Lunch", "meals", "Cafeteria", "2026-03-07T12:30", "2026-03-07T14:00", "Shawarma bar."],
  ["Mentor Office Hours", "general", "Room 1300", "2026-03-07T14:00", "2026-03-07T17:00", "Drop in with questions."],
  ["Cup Stacking Contest", "fun", "Atrium", "2026-03-07T16:00", "2026-03-07T16:45", "Points for the winners."],
  ["Dinner", "meals", "Cafeteria", "2026-03-07T18:30", "2026-03-07T20:00", "Butter chicken and rice."],
  ["Midnight Karaoke", "fun", "Main Hall", "2026-03-08T00:00", "2026-03-08T01:00", "Take a break and sing."],
  ["Breakfast", "meals", "Cafeteria", "2026-03-08T08:00", "2026-03-08T09:30", "Pancakes."],
  ["Hacking Ends / Devpost Deadline", "general", "Everywhere", "2026-03-08T10:00", "2026-03-08T10:30", "Submit to Devpost by 10:00."],
  ["Judging Expo", "general", "Main Hall", "2026-03-08T10:30", "2026-03-08T13:00", "Demo to the judges."],
  ["Lunch", "meals", "Cafeteria", "2026-03-08T12:30", "2026-03-08T13:30", "Sandwiches."],
  ["Closing Ceremony", "ceremonies", "Main Hall", "2026-03-08T14:00", "2026-03-08T16:00", "Winners announced."],
];
for (const [name, type, loc, start, end, desc] of sched) {
  await q(`INSERT INTO schedule ("eventName","eventDescription",type,location,"startTime","endTime") VALUES ($1,$2,$3,$4,$5,$6)`, [
    name, desc ?? null, type, loc, et(`${start}:00`), et(`${end}:00`),
  ]);
}

// Challenges. Real rules (app/api/challenges/submit/route.ts): every completion awards
// POINTS_PER_CHALLENGE = 5, and a balance can't grow past MAX_TOTAL_POINTS = 250.
const ch: [string, string, string, string, string, boolean][] = [
  ["Attend the LLM APIs Workshop", "Workshop", "easy", "Learn to build with model APIs.", "Show up to Room 2050 on Saturday at 10:00 and stay for the session.", true],
  ["Intro to Git & GitHub", "Workshop", "easy", "Learn version control basics.", "Attend the Friday 21:00 workshop in Room 2050.", true],
  ["Pitching 101", "Workshop", "easy", "Learn to demo in three minutes.", "Attend Pitching 101 in Room 1100 on Saturday.", true],
  ["Meet 5 Sponsors", "Networking", "easy", "Chat with five sponsor booths.", "Visit five sponsor booths at the fair and get your QR scanned at each.", true],
  ["Team Formation Mixer", "Networking", "easy", "Meet three new hackers.", "Show up to the Friday mixer and swap profiles with three people.", true],
  ["Mentor Office Hours", "Networking", "easy", "Get unstuck with a mentor.", "Visit Room 1300 and talk through your project with a mentor.", true],
  ["Post on LinkedIn", "Social", "easy", "Share your Hack Canada experience.", "Post about your weekend and tag Hack Canada.", false],
  ["Snap the Mascot", "Social", "easy", "Take a photo with the beaver mascot.", "Find the beaver and post a photo in #photos.", false],
  ["Cup Stacking Champion", "Fun", "medium", "Win a round of cup stacking.", "Beat the reigning stacker in the Atrium on Saturday at 16:00.", true],
  ["Midnight Karaoke", "Fun", "medium", "Sing one song at midnight karaoke.", "Grab the mic in the Main Hall on Sunday at 00:00.", true],
  ["Late-night Snack Run", "Fun", "easy", "Grab a Timbit at midnight.", "Check in at the cafeteria for the Friday late-night snack.", true],
  ["Hackathon Bingo", "Fun", "medium", "Fill a row on the bingo card.", "Collect five stamps in a row from organizers around the venue.", true],
  ["Ship a Hardware Hack", "Build", "hard", "Use something from the hardware lab.", "Demo a project that uses a sensor or microcontroller from the Makerspace.", false],
  ["Deploy Before Midnight", "Build", "medium", "Get a live URL up by Saturday 23:59.", "Show an organizer your deployed app before midnight on Saturday.", false],
  ["Bug Bounty", "Build", "hard", "Find a bug in the hacker portal.", "Report a reproducible bug in this portal to the #bug-bounty channel.", false],
  ["Write a README", "Build", "easy", "Document your project.", "Show an organizer a README with setup steps and a screenshot.", false],
  ["Help a First-timer", "Community", "medium", "Pair with a first-time hacker for 30 minutes.", "Find a first-time hacker and help them get unstuck. Both of you check in with an organizer.", true],
  ["Answer in #help", "Community", "easy", "Answer someone's question on Discord.", "Reply helpfully to a question in #help and show an organizer.", false],
  ["Sustainability Pledge", "Community", "easy", "Sort your waste all weekend.", "Sign the pledge at the info desk.", true],
  ["Submit on Devpost", "Build", "easy", "Get your project on Devpost.", "Submit before Sunday 10:00 and show an organizer the page.", false],
  ["Judges' Favourite Demo", "Build", "hard", "Get a judge to star your demo.", "Ask a judge to sign your demo card at the expo.", true],
];
const chIds: string[] = [];
for (const [name, cat, diff, short, instr, qr] of ch) {
  const id = crypto.randomUUID();
  chIds.push(id);
  await q(
    `INSERT INTO challenges (id,name,category,points,difficulty,"shortDescription",instructions,hints,"qrCode","submissionInstructions","maxCompletions")
     VALUES ($1,$2,$3,5,$4,$5,$6,$7,$8,$9,NULL)`,
    [id, name, cat, diff, short, instr, ["Ask an organizer in a red shirt."], qr,
      qr ? "An organizer will scan your QR code." : "Show an organizer your proof to get it verified."],
  );
}
// Alex: 17 completions from Friday night to Sunday morning, 1 in progress, 3 not started.
const alexDone = [1, 4, 10, 3, 0, 2, 5, 7, 6, 8, 11, 13, 16, 17, 9, 18, 15];
const alexDoneAt = [
  "2026-03-06T21:55", "2026-03-06T22:20", "2026-03-07T00:10", "2026-03-07T09:40", "2026-03-07T11:05",
  "2026-03-07T12:20", "2026-03-07T14:30", "2026-03-07T15:10", "2026-03-07T15:45", "2026-03-07T16:40",
  "2026-03-07T19:15", "2026-03-07T23:30", "2026-03-07T23:50", "2026-03-08T00:25", "2026-03-08T00:45",
  "2026-03-08T08:30", "2026-03-08T09:20",
];
const ledger: [number, string | null, object, string][] = [];
for (const [k, idx] of alexDone.entries()) {
  await q(`INSERT INTO "challengesSubmitted" ("userId","challengeId","submittedAt") VALUES ($1,$2,$3)`, [
    alex.id, chIds[idx], et(`${alexDoneAt[k]}:00`),
  ]);
  ledger.push([5, chIds[idx], { type: "challenge_completion", challengeName: ch[idx][0] }, `${alexDoneAt[k]}:00`]);
}
await q(`INSERT INTO "challengesStarted" ("userId","challengeId") VALUES ($1,$2)`, [alex.id, chIds[12]]);
// other hackers: a handful of completions each, balance = 5 x completions (well under the cap)
const otherBal = new Map<string, number>();
for (const [i, u] of users.slice(2, 20).entries()) {
  const n = 2 + (i % 9);
  for (let j = 0; j < n; j++) {
    await q(`INSERT INTO "challengesSubmitted" ("userId","challengeId") VALUES ($1,$2)`, [u.id, chIds[(i + j) % ch.length]]);
  }
  otherBal.set(u.id, n * 5);
}

// Alex's profile visits: 16 profiles visited -> 4 x +1 (VISITS_PER_POINT = 4 in app/api/profile/visit/route.ts)
for (const [k, u] of users.slice(2, 18).entries()) {
  const at = et(`2026-03-07T${String(10 + Math.floor(k / 2)).padStart(2, "0")}:${k % 2 ? "35" : "05"}:00`);
  await q(`INSERT INTO "profileVisit" ("visitorId","visitedUserId","visitedAt") VALUES ($1,$2,$3)`, [alex.id, u.id, at]);
  if ((k + 1) % 4 === 0) {
    ledger.push([1, u.id, { type: "profile_visit_reward", visitCount: k + 1 }, `2026-03-07T${String(10 + Math.floor(k / 2)).padStart(2, "0")}:${k % 2 ? "35" : "05"}:00`]);
  }
}

// Shop: prices 10-150
const shopIds: Record<string, string> = {};
for (const [name, desc, price, stock, image] of [
  ["Hack Canada Sticker Pack", "Five die-cut vinyl stickers for your laptop.", 15, null, null],
  ["Maple Syrup (Large)", "A full litre of Canadian liquid gold. Only a few left!", 120, 3, null],
  ["Beaver Plushie", "The official Hack Canada mascot, soft and huggable.", 80, 12, "/beaver-star.png"],
  ["Energy Drink", "Keep the caffeine levels high for the overnight push.", 20, 48, null],
  ["Hack Canada Hoodie", "Heavyweight hoodie with the HC2026 maple-leaf logo.", 150, 8, "/beaver-laptop.png"],
  ["Mechanical Keyboard Raffle Ticket", "One entry into the Sunday keyboard draw.", 30, null, "/beaver-money.png"],
  ["Full-size Candy Bar", "A sugar boost for those late-night sessions.", 10, 60, null],
  ["Mentor 1:1 Resume Review", "A 15-minute resume review with an industry mentor.", 60, 10, "/beaver-pencil.png"],
] as const) {
  const id = crypto.randomUUID();
  shopIds[name] = id;
  await q(`INSERT INTO "shopItem" (id,image,"itemName","itemDescription","purchasePrice",stock,name) VALUES ($1,$2,$3,$4,$5,$6,$3)`, [
    id, image, name, desc, price, stock,
  ]);
}
ledger.push([-15, shopIds["Hack Canada Sticker Pack"], { type: "shop_redemption", itemName: "Hack Canada Sticker Pack" }, "2026-03-07T16:55:00"]);
ledger.push([-20, shopIds["Energy Drink"], { type: "shop_redemption", itemName: "Energy Drink" }, "2026-03-08T00:30:00"]);

// Points ledger for Alex (sorted by time; running balance never exceeds 250)
ledger.sort((x, y) => x[3].localeCompare(y[3]));
let bal = 0;
for (const [pts, ref, meta, at] of ledger) {
  bal += pts;
  if (bal > 250) throw new Error("balance over cap");
  await q(`INSERT INTO "pointsTransaction" ("userId",points,"referenceId",metadata,"createdAt") VALUES ($1,$2,$3,$4,$5)`, [
    alex.id, pts, ref, JSON.stringify(meta), et(at),
  ]);
}
await q(`INSERT INTO "shopPurchase" ("userId","itemId","pointsSpent","purchasedAt") VALUES ($1,$2,15,$3),($1,$4,20,$5)`, [
  alex.id, shopIds["Hack Canada Sticker Pack"], et("2026-03-07T16:55:00"), shopIds["Energy Drink"], et("2026-03-08T00:30:00"),
]);
await q(`INSERT INTO "userBalance" ("userId",points) VALUES ($1,$2)`, [alex.id, bal]);
for (const [id, pts] of otherBal) {
  await q(`INSERT INTO "userBalance" ("userId",points) VALUES ($1,$2)`, [id, pts]);
}

// Check-ins
await q(`INSERT INTO "checkIn" ("eventName","userId","createdAt") VALUES
  ('hackathon-check-in',$1,$2),('friday-dinner',$1,$3),('saturday-breakfast',$1,$4),('saturday-lunch',$1,$5)`, [
  alex.id, et("2026-03-06T16:42:00"), et("2026-03-06T20:15:00"), et("2026-03-07T08:40:00"), et("2026-03-07T12:50:00"),
]);
for (const u of users.slice(2, 30)) {
  if (u.role === "hacker" || u.role === "volunteer") {
    await q(`INSERT INTO "checkIn" ("eventName","userId") VALUES ('hackathon-check-in',$1)`, [u.id]);
  }
}

console.log(`seeded ${users.length} users; Alex balance ${bal}; password "${PASSWORD}"`);
await pool.end();
