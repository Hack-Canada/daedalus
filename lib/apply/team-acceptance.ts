export type MemberDecision = "accepted" | "pending" | "other";

export function memberDecision(
  status: string | null | undefined,
): MemberDecision {
  if (status === "accepted") return "accepted";
  if (status === "pending") return "pending";
  return "other";
}

// Inclusive half. 1 of 2 counts; 1 of 3 does not.
export function teamAcceptance(counts: {
  members: number;
  accepted: number;
  pending: number;
}) {
  const { members, accepted, pending } = counts;
  const mostlyAccepted = members > 0 && accepted * 2 >= members;
  // Pending apps can still push the team over half. Rejected, waitlisted,
  // cancelled, and not-applied members cannot.
  const awaitingGrade =
    !mostlyAccepted && members > 0 && (accepted + pending) * 2 >= members;
  return { mostlyAccepted, awaitingGrade };
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(`team acceptance: ${message}`);
}

function selfCheck() {
  assert(memberDecision("accepted") === "accepted", "accepted");
  assert(memberDecision("pending") === "pending", "pending");
  assert(memberDecision("rejected") === "other", "rejected");
  assert(memberDecision("waitlisted") === "other", "waitlisted");
  assert(memberDecision("cancelled") === "other", "cancelled");
  assert(memberDecision("not_applied") === "other", "not applied");
  assert(memberDecision(null) === "other", "missing");

  const gate = teamAcceptance;
  assert(
    gate({ members: 1, accepted: 1, pending: 0 }).mostlyAccepted,
    "solo accepted",
  );
  assert(
    !gate({ members: 1, accepted: 0, pending: 1 }).mostlyAccepted,
    "solo pending",
  );
  assert(
    gate({ members: 1, accepted: 0, pending: 1 }).awaitingGrade,
    "solo waits",
  );
  assert(
    gate({ members: 2, accepted: 1, pending: 0 }).mostlyAccepted,
    "half of two",
  );
  assert(
    !gate({ members: 3, accepted: 1, pending: 0 }).mostlyAccepted,
    "one of three",
  );
  assert(
    !gate({ members: 3, accepted: 1, pending: 0 }).awaitingGrade,
    "one of three is decided",
  );
  assert(
    gate({ members: 3, accepted: 1, pending: 1 }).awaitingGrade,
    "one pending can finish a trio",
  );
  assert(
    gate({ members: 3, accepted: 2, pending: 0 }).mostlyAccepted,
    "two of three",
  );
  assert(
    gate({ members: 4, accepted: 2, pending: 0 }).mostlyAccepted,
    "half of four",
  );
  assert(
    !gate({ members: 4, accepted: 0, pending: 1 }).awaitingGrade,
    "one pending cannot save four",
  );
  assert(
    !gate({ members: 0, accepted: 0, pending: 0 }).mostlyAccepted,
    "empty",
  );
}

selfCheck();
