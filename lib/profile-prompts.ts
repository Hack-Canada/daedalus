export type ProfilePrompt = { topic: string | null; text: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function splitHobbies(hobbies: string | null | undefined) {
  return [
    ...new Set(
      (hobbies ?? "")
        .split(",")
        .map((hobby) => hobby.trim())
        .filter(Boolean),
    ),
  ];
}

/** Topics on this profile that the viewer also picked. */
export function sharedTopics(theirs: string[], mine: string[]) {
  return theirs.filter((topic) => mine.some((other) => same(topic, other)));
}

// Questions written for one topic. Keys are lowercase.
const TOPIC_QUESTIONS: Record<string, string> = {
  // Skills
  javascript: "What's a JavaScript quirk that has burned you?",
  typescript: "What bug did TypeScript catch for you recently?",
  python: "Script, notebook or full app: what do you reach for Python for?",
  java: "What's the most Java thing you've ever built?",
  "c++": "What's the hardest bug you've chased in C++?",
  "c#": "Unity, .NET or something else: what do you use C# for?",
  go: "What made you pick Go over everything else?",
  rust: "Has the borrow checker beaten you yet?",
  ruby: "What do you still love about Ruby?",
  swift: "What's your favourite thing you've built for Apple devices?",
  kotlin: "What do you like about Kotlin that Java doesn't have?",
  react: "What's a React pattern you use in every project?",
  vue: "Why Vue over the other frameworks?",
  angular: "What's the biggest Angular app you've worked on?",
  "next.js": "What's your favourite Next.js trick?",
  "node.js": "What's the busiest thing you've run on Node?",
  django: "What have you shipped with Django?",
  flask: "What's the smallest useful thing you've built with Flask?",
  spring: "What's the biggest Spring project you've worked on?",
  express: "What's the first route you write in a new Express app?",
  postgresql: "What's a SQL query you're proud of?",
  mongodb: "When do you pick MongoDB over a SQL database?",
  mysql: "What's the biggest MySQL database you've worked with?",
  redis: "What do you use Redis for besides caching?",
  aws: "Which AWS service has surprised you the most?",
  gcp: "What do you run on Google Cloud?",
  azure: "What have you built on Azure?",
  docker: "What's in the most useful container you've built?",
  kubernetes: "What's the scariest thing that's happened to you in Kubernetes?",
  "machine learning": "What model are you training or playing with right now?",
  "ai/llms": "What have you built with an LLM that actually works?",
  "data science": "What's the most surprising thing you've found in a dataset?",
  "computer vision": "What's the coolest thing you've taught a computer to see?",
  nlp: "What's the hardest language problem you've worked on?",
  blockchain: "What would you actually build on a blockchain?",
  web3: "What are you building in web3 right now?",
  "mobile dev": "iOS or Android, and why?",
  ios: "What's your favourite app on your phone, and why?",
  android: "What's an Android feature you wish every phone had?",
  flutter: "Why Flutter for your apps?",
  "react native": "What's the trickiest part of React Native for you?",
  devops: "What's the deploy you're most proud of automating?",
  cybersecurity: "What's the most interesting vulnerability you've learned about?",
  "game dev": "What game are you making, or want to make?",
  "ui/ux design": "What's an app whose design you love?",
  figma: "What's the best Figma trick you know?",
  "hardware/iot": "What's the last thing you wired up?",
  "ar/vr": "What's the best VR experience you've tried?",
  // Technical hobbies
  programming: "What's the first program you ever wrote?",
  "web development": "What was the first website you ever made?",
  "mobile development": "What's an app idea you keep coming back to?",
  "ai/machine learning": "What would you teach a model to do if you had a free weekend?",
  "ctf competitions": "What's your favourite kind of CTF challenge?",
  robotics: "What robot would you build if parts were free?",
  iot: "What's the most useful thing you've connected to the internet?",
  "hardware hacking": "What's the most interesting thing you've taken apart?",
  "3d printing": "What's the most useful thing you've printed?",
  "cloud computing": "Which cloud do you trust with your projects?",
  "embedded systems": "What's the smallest chip you've programmed?",
  "quantum computing": "Can you explain a qubit in one sentence?",
  bioinformatics: "What biology question would you answer with code?",
  "competitive programming": "What's your favourite kind of problem to solve?",
  "open source": "What open source project do you rely on most?",
  "home servers": "What's running on your home server right now?",
  "mechanical keyboards": "What switches are you using right now?",
  "retro computing": "What's the oldest computer you've used?",
  "ham radio": "Who's the farthest person you've reached on the radio?",
  "lock picking": "What's the hardest lock you've opened?",
  "game development": "What game would you make with one weekend and no sleep?",
  // Creative
  "digital art": "What do you draw with, and what are you working on?",
  "3d modeling": "What software do you model in?",
  animation: "What's an animated scene you could watch forever?",
  filmmaking: "What film changed how you see movies?",
  "music production": "What software do you make music in?",
  "playing an instrument": "What do you play, and what song are you learning?",
  singing: "What's your go-to karaoke song?",
  "creative writing": "What story have you been meaning to write?",
  poetry: "Who's a poet everyone should read?",
  "graphic design": "What's a logo or poster you think is perfect?",
  cosplay: "What's the best cosplay you've made or seen?",
  fashion: "What's your go-to outfit?",
  pottery: "What's the first thing you made on the wheel?",
  knitting: "What are you knitting right now?",
  origami: "What's the hardest fold you can do from memory?",
  cooking: "What's your signature dish?",
  baking: "What's the best thing you've ever baked?",
  photography: "What's the best photo you've ever taken?",
  music: "What are you listening to on repeat right now?",
  writing: "What are you writing these days?",
  // Games and fandom
  gaming: "What game are you playing right now?",
  esports: "Which team or player do you follow?",
  speedrunning: "What game would you speedrun, and what's the trick?",
  "tabletop rpgs": "What character are you playing right now?",
  "board games": "What's your favourite board game, and how do you win it?",
  chess: "What's your opening?",
  puzzles: "What's the hardest puzzle you've solved?",
  "escape rooms": "What's the best escape room you've done?",
  "magic tricks": "Show me a trick?",
  "rubik's cubes": "What's your best solve time?",
  "game collecting": "What's the rarest game you own?",
  anime: "What anime should everyone watch at least once?",
  "shonen anime": "Who's your favourite shonen protagonist?",
  "slice of life anime": "Which slice of life anime feels the most like your life?",
  "mecha anime": "Which mecha would you pilot?",
  isekai: "If you got transported to another world, what power would you want?",
  "studio ghibli": "Which Ghibli movie is your comfort movie?",
  "anime figures": "Which figure is the centrepiece of your shelf?",
  "light novels": "Which light novel should be adapted next?",
  manhwa: "Which manhwa are you reading right now?",
  webtoons: "Which webtoon are you waiting on an update for?",
  vtubers: "Which VTuber do you watch?",
  vocaloid: "What's your favourite Vocaloid song?",
  "j-pop": "Which J-Pop artist should more people know?",
  "k-pop": "Who's your bias?",
  "k-dramas": "Which K-drama should everyone watch?",
  manga: "Which manga are you reading right now?",
  "urban exploring": "What's the most interesting place you've explored?",
  geocaching: "What's the best cache you've found?",
  birdwatching: "What's the rarest bird you've spotted?",
  stargazing: "What's your favourite thing to find in the night sky?",
  foraging: "What's the best thing you've found growing wild?",
  aquariums: "What fish are in your tank?",
  houseplants: "Which plant have you kept alive the longest?",
  // Personality
  "public speaking": "What's the biggest crowd you've spoken to?",
  debating: "What's a hill you'd happily debate on?",
  volunteering: "What cause do you give your time to?",
  mentoring: "Who's the best mentor you've had?",
  teaching: "What's something you could teach a whole room right now?",
  "community organizing": "What community have you helped build?",
  "tech communities": "Which tech community are you part of?",
  entrepreneurship: "What business would you start tomorrow?",
  startups: "What startup idea are you sitting on?",
  "problem solving": "What's a problem you solved in a way nobody expected?",
  journaling: "What do you write about in your journal?",
  "language learning": "What language are you learning, and how do you practise?",
  "trivia nights": "What's your strongest trivia category?",
  karaoke: "What's your karaoke song?",
  "improv comedy": "Yes, and... what's the best improv scene you've been in?",
  "stand-up comedy": "Who's the funniest comedian right now?",
  podcasts: "Which podcast should I start this week?",
  meditation: "How do you switch off after a long day?",
  journalism: "What story do you think deserves more attention?",
  // Active and outdoors
  sports: "Which sport do you play or watch?",
  travel: "Where's the best place you've travelled?",
  hiking: "What's the best trail you've hiked?",
  "rock climbing": "What's the hardest route you've climbed?",
  cycling: "What's your longest ride?",
  running: "What's your favourite route to run?",
  swimming: "Pool, lake or ocean?",
  "martial arts": "Which martial art do you train?",
  yoga: "What's your favourite pose?",
  dance: "What kind of dance do you do?",
  skateboarding: "What trick took you the longest to land?",
  snowboarding: "What's the best mountain you've ridden?",
  camping: "What's your best camping story?",
  fitness: "What's your favourite workout?",
  volleyball: "What position do you play?",
  badminton: "Singles or doubles?",
  soccer: "Which club do you support?",
  basketball: "Who's the greatest player of all time?",
  // Everyday
  reading: "What book are you reading right now?",
  coffee: "How do you take your coffee?",
  tea: "What's your favourite kind of tea?",
  boba: "What's your boba order?",
  foodie: "What's the best meal you've had in Toronto?",
  movies: "What movie can you watch over and over?",
  thrillers: "Which thriller had the best twist?",
  "sci-fi": "Which sci-fi world would you want to live in?",
  cars: "What's your dream car?",
  "fashion design": "What would you make if you had any fabric you wanted?",
  sneakers: "What's your favourite pair of sneakers?",
  gardening: "What are you growing right now?",
  pets: "Tell me about your pet.",
  // Collecting
  pokemon: "Who's your starter, and why?",
  "pokemon cards": "What's the best card you've ever pulled?",
  "trading card games": "Which card game do you play, and what's your deck?",
  "magic: the gathering": "What colours do you play?",
  "yu-gi-oh!": "What's your favourite card?",
  collecting: "What do you collect, and how did it start?",
  "vinyl records": "What's the record you play the most?",
  cds: "Which CD did you play until it skipped?",
  cassettes: "What's on your favourite mixtape?",
  "comic books": "Which comic run should everyone read?",
  "manga collecting": "Which series is complete on your shelf?",
  figurines: "Which figure took you the longest to find?",
  plushies: "Which plushie has been with you the longest?",
  "funko pops": "Which Pop is the rarest one you own?",
  pins: "Which pin on your bag or jacket means the most?",
  stickers: "What's the best sticker on your laptop?",
  keychains: "How many keychains are on your bag right now?",
  stamps: "What's the oldest stamp you own?",
  coins: "What's the most unusual coin in your collection?",
  postcards: "Where's the farthest place you've gotten a postcard from?",
  "rocks and minerals": "What's your favourite rock, and where did you find it?",
  fossils: "What's the oldest fossil you own?",
  seashells: "Where did you find your best shell?",
  "pressed flowers": "Which flower did you press most recently?",
  "model kits": "Which kit are you building right now?",
  gundam: "Which Gundam is your favourite?",
  lego: "What's the biggest LEGO set you've built?",
  "die-cast cars": "Which car in your collection is your favourite?",
  "vintage tech": "What's the oldest gadget you still use?",
  cameras: "What camera do you shoot with?",
  watches: "What watch are you wearing today?",
  "fountain pens": "What pen and ink are you using right now?",
  stationery: "What's in your dream stationery haul?",
  "sneaker collecting": "What's your grail pair?",
  hats: "What's the story behind your favourite hat?",
  patches: "Which patch on your jacket has the best story?",
  magnets: "Which fridge magnet is from the farthest away?",
  "shot glasses": "Where's your favourite shot glass from?",
  "snow globes": "Which snow globe is your favourite?",
  "action figures": "Which figure would you never sell?",
  "board game collecting": "Which board game on your shelf never gets played?",
  "art books": "Which art book do you flip through the most?",
  zines: "What's the best zine you've picked up?",
  "concert tickets": "Which concert ticket stub means the most to you?",
  "movie props": "Which movie prop would you most want to own?",
  thrifting: "What's your best thrift find?",
};

// When nothing more specific fits, the kind of topic still shapes the question.
const KINDS: [RegExp, (topic: string) => string][] = [
  [
    /collect|cards|figure|vinyl|stamp|coin|plush|funko/i,
    (t) => `What's the best ${t} find you've ever had?`,
  ],
  [
    /anime|manga|comic|novel|webtoon|drama/i,
    (t) => `Where should someone new to ${t} start?`,
  ],
  [
    /game|gaming|esport/i,
    (t) => `What's your favourite memory of ${t}?`,
  ],
  [
    /music|pop|song|sing|instrument|band/i,
    (t) => `What got you into ${t}?`,
  ],
  [
    /design|art|draw|paint|photo|film/i,
    (t) => `What are you making with ${t} right now?`,
  ],
  [
    /cook|bak|food|coffee|tea|boba/i,
    (t) => `What's your favourite thing about ${t}?`,
  ],
  [
    /climb|hik|run|swim|sport|ball|fitness|yoga|dance|martial/i,
    (t) => `How did you get started with ${t}?`,
  ],
];

function topicQuestion(topic: string, skill: boolean) {
  const written = TOPIC_QUESTIONS[topic.toLowerCase()];
  if (written) return written;
  const kind = KINDS.find(([pattern]) => pattern.test(topic));
  if (kind) return kind[1](topic);
  return skill
    ? `What's the last thing you built with ${topic}?`
    : `What got you into ${topic}?`;
}

export function buildPrompts({
  askMeAbout,
  skills,
  hobbies,
  shared,
}: {
  askMeAbout: string | null;
  skills: string[];
  hobbies: string[];
  shared: string[];
}): ProfilePrompt[] {
  const topics = [
    ...skills.map((topic) => ({ topic, skill: true })),
    ...hobbies
      .filter((h) => !skills.some((s) => same(s, h)))
      .map((topic) => ({ topic, skill: false })),
  ].map(({ topic, skill }) => {
    const question = topicQuestion(topic, skill);
    return {
      topic,
      text: shared.some((s) => same(s, topic))
        ? `You both picked ${topic}. ${question}`
        : question,
    };
  });
  const isShared = (p: ProfilePrompt) =>
    shared.some((s) => same(s, p.topic ?? ""));
  return [
    ...(askMeAbout ? [{ topic: null, text: askMeAbout }] : []),
    ...topics.filter(isShared),
    ...topics.filter((p) => !isShared(p)),
    { topic: null, text: "What are you hoping to build this weekend?" },
  ];
}
