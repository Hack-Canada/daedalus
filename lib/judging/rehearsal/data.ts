/** Synthetic content. Every value is made up and derived from its index. */
export const REHEARSAL_PASSWORD = "rehearsal";
export const address = (local: string) => `${local}@rehearsal.test`;
export const pad = (n: number, width = 3) => String(n).padStart(width, "0");

const FIRST = ["Maple", "Tundra", "Harbour", "Lantern", "Granite", "Loonie", "Cedar", "Signal", "Prairie", "Kettle", "Birch", "Beacon", "Canoe", "Ember", "Glacier", "Paddle", "Juniper", "Compass", "Snowline", "Trillium"];
const SECOND = ["Desk", "Relay", "Ledger", "Atlas", "Pantry", "Scout", "Loop", "Bench", "Radar", "Notebook", "Bridge", "Clinic", "Workshop", "Market", "Studio"];
const WHO = ["night-shift nurses", "first-year students", "small farms", "transit riders", "tenants", "newcomers", "food banks", "school coaches", "field technicians", "caregivers"];
const DOES = ["plan the week without a spreadsheet", "find help in their own language", "share spare supplies nearby", "catch billing mistakes before they pay", "practise hard conversations", "see delays before they leave home", "keep records when the network drops", "turn voice notes into checklists", "compare options side by side", "get a second pair of eyes on a form"];
const PEOPLE = ["Amara", "Devon", "Mei", "Oluwaseun", "Priya", "Tomasz", "Yara", "Noor", "Luca", "Imogen", "Kenji", "Sofia", "Rowan", "Farah", "Mateus", "Anneliese"];
const FAMILY = ["Okafor", "Tremblay", "Singh", "Nowak", "Haddad", "Chen", "Bouchard", "Mensah", "Petrov", "Alvarez", "Kowalczyk", "Ibrahim", "MacLeod", "Nakamura", "Desrochers"];

export function projectFor(i: number) {
  // 20 x 15 combinations, so 300 names never repeat.
  const base = `${FIRST[i % 20]} ${SECOND[Math.floor(i / 20) % 15]}`;
  const name =
    i === 41
      ? `${base}: réservations d'équipement pour les coopératives du Grand Nord`
      : base;
  const who = WHO[i % 10];
  const does = DOES[Math.floor(i / 10) % 10];
  return {
    name,
    summary: `Helps ${who} ${does}.`,
    writeUp: [
      `${base} helps ${who} ${does}. We started from interviews with four people who deal with this every week, and kept the part they asked for twice.`,
      `The app is a small web client in front of a queue and a Postgres database. The hard part was keeping two devices in step when one of them loses its connection, which we handle with an operation log.`,
      `Next we would test it with a real group for a month and cut whatever they ignore.`,
    ].join("\n\n"),
    repoUrl: `https://github.com/hc-rehearsal/project-${pad(i + 1)}`,
    devpostUrl: `https://devpost.com/software/hc-rehearsal-${pad(i + 1)}`,
    demoUrl: `https://project-${pad(i + 1)}.rehearsal.example.com`,
    videoUrl: i % 3 === 0 ? `https://video.rehearsal.example.com/${pad(i + 1)}` : "",
    aiDisclosure:
      i % 4 === 0
        ? "None"
        : "Used a coding assistant for boilerplate and tests. We wrote the sync logic ourselves.",
  };
}

export const personName = (i: number) =>
  `${PEOPLE[i % PEOPLE.length]} ${FAMILY[Math.floor(i / PEOPLE.length + i) % FAMILY.length]}`;

/** Mostly teams of two to four, with some solo entrants. */
export const teamSize = (i: number) => [3, 4, 2, 4, 1, 3, 2, 4][i % 8];

export const ORGS = ["Shopify", "Cohere", "Wealthsimple", "University of Waterloo", "Vidyard", "Independent"];

/** Known only to the rehearsal database. Real codes are random. */
export const rehearsalCode = (sponsor: string) =>
  `REHEARSE-${sponsor.toUpperCase().replace(/[^A-Z]/g, "")}`;
