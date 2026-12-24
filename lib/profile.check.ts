import assert from "node:assert/strict";

import { profilePrefill } from "./profile-prefill";
import { isProfileComplete, missingSteps } from "./profile-reward";
import { buildPrompts, sharedTopics, splitHobbies } from "./profile-prompts";

const filled = profilePrefill({
  github: "github.com/beaver",
  linkedin: "http://www.linkedin.com/in/beaver-dam",
  personalWebsite: "not a url",
  school: "University of Toronto",
});
assert.deepEqual(filled.integrations, [
  { platform: "github", url: "https://github.com/beaver" },
  { platform: "linkedin", url: "https://www.linkedin.com/in/beaver-dam" },
]);
assert.equal(filled.bio, "I go to University of Toronto.");
assert.deepEqual(profilePrefill(null), { bio: "", integrations: [] });
// Messy application links still land on the profile.
assert.deepEqual(
  profilePrefill({
    github: "https://github.com/beaver/dam-project",
    linkedin: "linkedin.com/beaver-dam/",
    personalWebsite: "https://www.youtube.com/@beaver, https://beaver.dev",
    school: null,
  }).integrations,
  [
    { platform: "github", url: "https://github.com/beaver" },
    { platform: "linkedin", url: "https://www.linkedin.com/in/beaver-dam" },
    { platform: "portfolio", url: "https://www.youtube.com/@beaver" },
  ],
);
assert.deepEqual(
  profilePrefill({
    github: null,
    linkedin: "https://www.linkedin.com/feed/",
    personalWebsite: "N/A",
    school: null,
  }).integrations,
  [],
);

const hobbies = splitHobbies("Music, Travel,,Music");
assert.deepEqual(hobbies, ["Music", "Travel"]);
const shared = sharedTopics(["React", ...hobbies], ["react", "Travel"]);
assert.deepEqual(shared, ["React", "Travel"]);
const prompts = buildPrompts({
  askMeAbout: null,
  skills: ["Go", "React"],
  hobbies,
  shared,
});
assert.deepEqual(
  prompts.map((p) => p.topic),
  ["React", "Travel", "Go", "Music", null],
);
assert.equal(
  prompts[0].text,
  "You both picked React. What's a React pattern you use in every project?",
);
assert.equal(prompts[2].text, "What made you pick Go over everything else?");
assert.equal(
  buildPrompts({
    askMeAbout: null,
    skills: [],
    hobbies: ["Pokemon", "My own hobby"],
    shared: [],
  })[0].text,
  "Who's your starter, and why?",
);

const full = {
  bio: "Hi",
  skills: ["Go"],
  hobbies: "Music",
  askMeAbout: "Bread",
  integrations: [{ url: "https://github.com/beaver" }],
};
assert.equal(isProfileComplete(full), true);
assert.equal(isProfileComplete(null), false);
assert.equal(
  missingSteps({ ...full, bio: " ", integrations: [{ url: "" }] }),
  "a bio and a link",
);
console.log("profile checks passed");
