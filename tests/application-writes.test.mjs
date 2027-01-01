// bun test --no-env-file tests/application-writes.test.mjs
import { NextResponse } from "next/server";
import { expect, mock, test } from "bun:test";
import { encode } from "next-auth/jwt";

import { DEFAULT_APPLY_VALUES } from "../config/apply";

process.env.AUTH_SECRET = crypto.randomUUID();
const session = (sub) =>
  encode({
    token: { sub },
    salt: "authjs.session-token",
    secret: process.env.AUTH_SECRET,
  });
const cookies = Object.fromEntries(
  await Promise.all(
    [
      "burst",
      "other-applicant",
      "bad",
      "large",
      "edit",
      "other",
      "slow",
      "control",
    ].map(async (id) => [id, await session(id)]),
  ),
);
const quota = mock(async () => ({
  rows: [{ id: "applicant", role: "unassigned", status: "not_applied" }],
}));
mock.module("next/server", () => ({
  NextResponse,
  after: (callback) => void callback(),
}));
const write = mock(async () => ({ success: true, job: "application:test", receipt: "test" }));
const confirm = mock(async () => ({ success: true }));
mock.module("@/lib/db", () => ({ db: { execute: quota } }));
mock.module("@/lib/db/queries/application", () => ({
  checkTeamSubmission: mock(),
  submittedReceipt: mock(),
  writeApplication: write,
}));
mock.module("@/lib/phase", () => ({
  getPhaseState: async () => ({
    features: { applicationSaving: true, applicationSubmission: true },
  }),
}));
mock.module("@/lib/storage/resume", () => ({
  finalizeResume: mock(),
  deletePendingResume: mock(),
}));
mock.module("@/lib/emails/delivery", () => ({
  wakeDelivery: confirm,
}));

const { POST: submit } = await import("../app/api/application/submit/route");
const { POST: save } = await import("../app/api/application/save/route");

const valid = JSON.stringify({
  ...DEFAULT_APPLY_VALUES,
  firstName: "Test",
  lastName: "Applicant",
  age: "19",
  country: "Canada",
  school: { value: "Waterloo" },
  levelOfStudy: "Undergrad",
  mlhCheckbox1: true,
  mlhCheckbox2: true,
});
function request(session, body = valid) {
  return new Request("https://example.org/api/application/submit", {
    method: "POST",
    headers: session
      ? { cookie: "authjs.session-token=" + (cookies[session] ?? session) }
      : {},
    body,
  });
}

test("5,000 repeated submits reach database admission and wake delivery only once", async () => {
  const responses = await Promise.all(Array.from({ length: 5000 }, () => submit(request("burst"))));
  expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
  expect(
    responses.filter((r) => r.status === 429 && r.headers.get("retry-after") === "2"),
  ).toHaveLength(4999);
  for (const operation of [quota, write, confirm]) expect(operation).toHaveBeenCalledTimes(1);
  expect((await submit(request("other-applicant"))).status).toBe(200);
});

test("missing cookies, malformed JSON and oversized streams do not reach writes", async () => {
  const count = write.mock.calls.length;
  expect((await save(request(null))).status).toBe(401);
  expect((await save(request("bad", "{"))).status).toBe(400);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(32768));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  expect((await save(request("large", stream))).status).toBe(413);
  expect(write.mock.calls.length).toBe(count);
});

test("one busy session leaves capacity for another applicant and can still submit", async () => {
  const edits = Array.from({ length: 50 }, () => save(request("edit")));
  const responses = await Promise.all([
    ...edits,
    submit(request("edit")),
    save(request("other")),
  ]);
  expect(responses.slice(-2).map((r) => r.status)).toEqual([200, 200]);
  expect(responses.filter((r) => r.status === 429)).toHaveLength(48);
});

test("invalid cookies cannot spend the database budget", async () => {
  const before = quota.mock.calls.length;
  const results = await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      save(
        request(cookies.control.slice(0, -16) + i.toString().padStart(16, "0")),
      ),
    ),
  );
  expect(results.every((r) => r.status === 401 || r.status === 429)).toBe(true);
  expect(results.some((r) => r.status === 401)).toBe(true);
  expect(quota.mock.calls.length).toBe(before);
  expect((await save(request("control"))).status).toBe(200);
});

test("stalled edits across sessions share the same account cap without holding database slots", async () => {
  const streams = [];
  const before = quota.mock.calls.length;
  const tokens = await Promise.all(
    Array.from({ length: 6 }, () => session("slow")),
  );
  const edits = tokens.map((token) =>
    save(
      request(
        token,
        new ReadableStream({
          start(c) {
            streams.push(c);
          },
        }),
      ),
    ),
  );
  await Bun.sleep(20);
  expect(quota.mock.calls.length).toBe(before);
  expect((await submit(request("control"))).status).toBe(200);
  for (const c of streams) c.close();
  expect(
    (await Promise.all(edits)).filter((r) => r.status === 429),
  ).toHaveLength(4);
});

test("small network chunks do not reduce the allowed resume size", async () => {
  const { withApplicationWrite } = await import("../lib/apply/write");
  const upload = withApplicationWrite("resume", async (_, req) =>
    NextResponse.json({ size: (await req.arrayBuffer()).byteLength }),
  );
  let remaining = 5 * 1024 * 1024;
  const stream = new ReadableStream({
    pull(controller) {
      if (!remaining) return controller.close();
      const chunk = new Uint8Array(Math.min(1460, remaining));
      remaining -= chunk.length;
      controller.enqueue(chunk);
    },
  });
  const response = await upload(request(await session("fragmented"), stream));
  expect(await response.json()).toEqual({ size: 5 * 1024 * 1024 });
});
