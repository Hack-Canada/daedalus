// Operator-supplied limits, not measurements or a throughput guarantee.
export type CapacityPlan = {
  workloads: { maxProcesses: number; poolMax: number }[];
  otherPooledClients: number;
  poolerClientLimit: number;
  maxConnections: number;
  poolerBackendBudget: number;
  directConnectionBudget: number;
  reservedConnections: number;
  headroomPercent: number;
};

export function assessCapacity(plan: CapacityPlan) {
  const nonnegative = (value: number) =>
    Number.isSafeInteger(value) && value >= 0;
  if (
    !plan ||
    !Array.isArray(plan.workloads) ||
    plan.workloads.length === 0 ||
    !plan.workloads.every(
      (w) =>
        w &&
        nonnegative(w.maxProcesses) &&
        w.maxProcesses > 0 &&
        nonnegative(w.poolMax) &&
        w.poolMax > 0,
    ) ||
    ![
      plan.otherPooledClients,
      plan.poolerClientLimit,
      plan.maxConnections,
      plan.poolerBackendBudget,
      plan.directConnectionBudget,
      plan.reservedConnections,
      plan.headroomPercent,
    ].every(nonnegative) ||
    plan.poolerClientLimit === 0 ||
    plan.maxConnections === 0 ||
    plan.poolerBackendBudget === 0 ||
    plan.headroomPercent < 1 ||
    plan.headroomPercent > 99
  ) {
    throw new Error(
      "Capacity plan requires positive workload/limit integers, nonnegative budgets, and headroomPercent from 1 to 99",
    );
  }
  const pooledClients = plan.workloads.reduce(
    (total, w) => total + w.maxProcesses * w.poolMax,
    plan.otherPooledClients,
  );
  const clientBudgetNumerator =
    plan.poolerClientLimit * (100 - plan.headroomPercent);
  const clientBudget = Math.floor(clientBudgetNumerator / 100);
  const backendCommitment =
    plan.poolerBackendBudget +
    plan.directConnectionBudget +
    plan.reservedConnections;
  if (
    ![pooledClients, backendCommitment, clientBudgetNumerator].every(
      Number.isSafeInteger,
    )
  ) {
    throw new Error("Capacity plan totals exceed safe integer limits");
  }
  const issues: string[] = [];
  if (pooledClients > clientBudget)
    issues.push(
      "Worst-case pooled clients exceed the client limit after headroom",
    );
  if (backendCommitment > plan.maxConnections)
    issues.push(
      "Pooler, direct and reserved backend budgets exceed max_connections",
    );
  return { pooledClients, clientBudget, backendCommitment, issues };
}
