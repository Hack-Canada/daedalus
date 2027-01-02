import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import { hasBearer, isDiscordRole, signDiscordToken } from "./discord";

const token = signDiscordToken("user-1", "mentor", "secret");
const [body, signature] = token.split(".");
assert.equal(
  signature,
  createHmac("sha256", "secret").update(body).digest("base64url"),
);
const claims = JSON.parse(Buffer.from(body, "base64url").toString());
assert.deepEqual(Object.keys(claims), ["v", "sub", "role", "exp", "jti"]);
assert.deepEqual([claims.v, claims.sub, claims.role], [1, "user-1", "mentor"]);
assert.ok(Math.abs(claims.exp - Date.now() / 1000 - 300) < 5);
assert.notEqual(token, signDiscordToken("user-1", "mentor", "secret"));

assert.equal(hasBearer("Bearer secret", "secret"), true);
for (const header of [null, "", "secret", "Bearer ", "Bearer secret2"]) {
  assert.equal(hasBearer(header, "secret"), false);
}

assert.equal(isDiscordRole("sponsor"), true);
for (const role of ["organizer", "admin", "unassigned", "", null]) {
  assert.equal(isDiscordRole(role), false);
}
