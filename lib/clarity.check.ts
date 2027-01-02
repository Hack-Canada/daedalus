import assert from "node:assert/strict";

import { isJudgingPath, pageEventsForPath } from "./clarity";

assert.deepEqual(pageEventsForPath("/"), ["page_view"]);
assert.deepEqual(pageEventsForPath("/schedule"), [
  "page_view",
  "schedule_viewed",
]);
assert.deepEqual(pageEventsForPath("/qr-code"), ["page_view", "pass_viewed"]);
assert.deepEqual(pageEventsForPath("/apply/teams"), ["page_view"]);
assert.equal(isJudgingPath("/judging/judge"), true);
assert.equal(isJudgingPath("/judging"), true);
assert.equal(isJudgingPath("/"), false);
