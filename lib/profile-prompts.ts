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
  const forTopic = (topic: string, question: string, together: string) => ({
    topic,
    text: shared.includes(topic)
      ? `You both picked ${topic}. ${together}`
      : question,
  });
  const topics = [
    ...skills.map((s) =>
      forTopic(
        s,
        `What are you using ${s} for lately?`,
        "What are you each building with it?",
      ),
    ),
    ...hobbies
      .filter((h) => !skills.some((s) => same(s, h)))
      .map((h) =>
        forTopic(
          h,
          `How did you get into ${h}?`,
          "What got each of you started?",
        ),
      ),
  ];
  const isShared = (p: ProfilePrompt) => shared.includes(p.topic ?? "");
  return [
    ...(askMeAbout ? [{ topic: null, text: askMeAbout }] : []),
    ...topics.filter(isShared),
    ...topics.filter((p) => !isShared(p)),
    { topic: null, text: "What are you hoping to build this weekend?" },
  ];
}
