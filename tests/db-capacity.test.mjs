import assert from "node:assert/strict";
import test from "node:test";

import { assessCapacity } from "../lib/db/capacity.ts";

const example = {
  workloads: [
    { maxProcesses: 4, poolMax: 10 },
    { maxProcesses: 4, poolMax: 10 },
  ],
  otherPooledClients: 5,
  poolerClientLimit: 200,
  maxConnections: 100,
  poolerBackendBudget: 80,
  directConnectionBudget: 10,
  reservedConnections: 10,
  headroomPercent: 20,
};

test("capacity sums overlapping workloads and other clients separately from backend commitments", () => {
  assert.deepEqual(assessCapacity(example), {
    pooledClients: 85,
    clientBudget: 160,
    backendCommitment: 100,
    issues: [],
  });
});

test("capacity detects client headroom exhaustion even below the hard client limit", () => {
  const result = assessCapacity({
    ...example,
    workloads: [{ maxProcesses: 16, poolMax: 10 }],
  });
  assert.equal(result.pooledClients, 165);
  assert.equal(result.issues.length, 1);
  assert.match(result.issues[0], /pooled clients/);
});

test("whole-percent headroom avoids floating point rounding at the boundary", () => {
  const result = assessCapacity({
    ...example,
    poolerClientLimit: 1000,
    headroomPercent: 80,
    otherPooledClients: 0,
    workloads: [{ maxProcesses: 20, poolMax: 10 }],
  });
  assert.equal(result.clientBudget, 200);
  assert.deepEqual(result.issues, []);
});

test("pooled client room does not hide backend overcommitment", () => {
  const result = assessCapacity({ ...example, directConnectionBudget: 11 });
  assert.equal(result.issues.length, 1);
  assert.match(result.issues[0], /backend budgets/);
});

test("capacity validates all required inputs rather than treating unknown limits as zero", () => {
  for (const plan of [
    null,
    {},
    { ...example, workloads: [] },
    { ...example, workloads: [null] },
    { ...example, workloads: [{ maxProcesses: 0, poolMax: 10 }] },
    { ...example, poolerClientLimit: undefined },
    { ...example, reservedConnections: -1 },
    { ...example, maxConnections: "100" },
    { ...example, headroomPercent: 0 },
    { ...example, headroomPercent: 100 },
    { ...example, otherPooledClients: 0.5 },
  ]) {
    assert.throws(() => assessCapacity(plan), /Capacity plan requires/);
  }
  assert.throws(
    () =>
      assessCapacity({
        ...example,
        workloads: [{ maxProcesses: Number.MAX_SAFE_INTEGER, poolMax: 10 }],
      }),
    /safe integer/,
  );
});
