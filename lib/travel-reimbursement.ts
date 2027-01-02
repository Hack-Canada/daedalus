export const GAS_CAP = { canada: 50, us: 150, other: 0 } as const;

export type GasOrigin = keyof typeof GAS_CAP;
export type TravelDecision = "pending" | "approved" | "rejected";

export function decisionOf(value: string | null | undefined): TravelDecision {
  if (value === "approved" || value === "rejected") return value;
  return "pending";
}

export function originOf(value: string | null | undefined): GasOrigin | null {
  if (value === "canada" || value === "us" || value === "other") return value;
  return null;
}

export function cad(amount: number) {
  return `$${amount.toLocaleString("en-CA")} CAD`;
}

export const DECISION_LABEL: Record<TravelDecision, string> = {
  pending: "Not decided yet",
  approved: "Approved",
  rejected: "Not approved",
};

export const CLAIM_DEADLINE_DAYS = 14;

export const TRAVEL_RULES: { title: string; clauses: string[] }[] = [
  {
    title: "Amount",
    clauses: [
      "Your approved amount is the most Hack Canada will reimburse. Costs above it are your responsibility.",
      "The approved amount covers all eligible expenses combined, including gas.",
    ],
  },
  {
    title: "Eligibility",
    clauses: [
      "You must check in at the event, be present at the venue on the final day, and submit a project.",
      "Demoing your project is strongly encouraged. Reimbursement for a project that was not demoed is at Hack Canada's discretion.",
      "Approval is personal. It cannot be transferred to another person or used for another event.",
    ],
  },
  {
    title: "Covered expenses",
    clauses: [
      "Flights, trains, buses, public transit, and rideshare are covered.",
      "Gas for a personal vehicle is covered up to $50 CAD for trips from within Canada and up to $150 CAD for trips from the United States.",
      "Lodging, food, and entertainment are not covered. Any other expense is reimbursed at Hack Canada's discretion.",
    ],
  },
  {
    title: "Receipts and claims",
    clauses: [
      "You pay for your travel up front. Hack Canada does not book travel or pay advances.",
      `Submit your claim on this page within ${CLAIM_DEADLINE_DAYS} days after the event ends. Late claims are not accepted.`,
      "Every expense needs an itemized receipt that clearly shows the date, vendor, amount, what was purchased, and proof of payment. A bank or card statement alone is not accepted.",
      "Keep your original receipts until you are paid. Hack Canada may ask for them at any time.",
      "Expenses paid in another currency are reimbursed at the Canadian dollar amount you were charged.",
    ],
  },
  {
    title: "Payment",
    clauses: [
      "Reimbursement is paid in Canadian dollars, to you only, by a method Hack Canada chooses. Processing can take several weeks after your claim is approved.",
    ],
  },
  {
    title: "Cancellations and changes",
    clauses: [
      "If you cancel your RSVP, do not attend, or leave before the final day, you will not be reimbursed.",
      "Hack Canada is not responsible for non-refundable bookings, change fees, delays, or cancellations. Refundable fares and travel insurance are at your own cost.",
      "Hack Canada may change or withdraw this program if required by funding, sponsors, or law.",
    ],
  },
  {
    title: "Conduct and fraud",
    clauses: [
      "Participants removed from the event for breaking the Code of Conduct forfeit reimbursement.",
      "False, altered, or duplicate claims are refused. Hack Canada may recover any amount already paid.",
    ],
  },
  {
    title: "Liability",
    clauses: [
      "You travel at your own risk. Hack Canada is not liable for any loss, injury, damage, or cost arising from your travel.",
      "You are responsible for your own travel documents, including passports, visas, and entry requirements.",
      "All decisions by Hack Canada on eligibility and amounts are final.",
    ],
  },
];

export function claimError(input: {
  decision: TravelDecision;
  approvedAmount: number | null;
  spent: number;
  gas: number;
  origin: GasOrigin;
}): string | null {
  if (input.decision !== "approved") return "Only an approved reimbursement can be claimed.";
  if (input.approvedAmount == null) return "Your approval does not have an amount yet.";
  if (!Number.isInteger(input.spent) || input.spent < 0) return "Enter the travel amount in whole dollars.";
  if (!Number.isInteger(input.gas) || input.gas < 0) return "Enter the gas amount in whole dollars.";
  const gasCap = GAS_CAP[input.origin];
  if (input.gas > gasCap) {
    return gasCap === 0
      ? "Gas is only covered for trips that start in Canada or the United States."
      : `Gas from ${input.origin === "canada" ? "Canada" : "the United States"} is capped at ${cad(gasCap)}.`;
  }
  const total = input.spent + input.gas;
  if (total < 1) return "Enter the amount you spent.";
  if (total > input.approvedAmount) {
    return `The claim is ${cad(total)}. We can reimburse at most ${cad(input.approvedAmount)}.`;
  }
  return null;
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(`travel reimbursement: ${message}`);
}

function selfCheck() {
  assert(decisionOf(null) === "pending", "null pending");
  assert(decisionOf("approved") === "approved", "approved");
  assert(decisionOf("nope") === "pending", "unknown pending");
  assert(originOf("us") === "us", "us origin");
  assert(originOf("mexico") === null, "bad origin");
  const base = { decision: "approved" as const, approvedAmount: 200, spent: 100, gas: 50, origin: "canada" as const };
  assert(claimError(base) === null, "canada gas ok");
  assert(claimError({ ...base, gas: 51 }) !== null, "canada gas cap");
  assert(claimError({ ...base, origin: "us", spent: 40, gas: 150 }) === null, "us gas ok");
  assert(claimError({ ...base, origin: "us", gas: 151 }) !== null, "us gas cap");
  assert(claimError({ ...base, origin: "other", gas: 1 }) !== null, "other gas");
  assert(claimError({ ...base, spent: 160, gas: 50 }) !== null, "over approval");
  assert(claimError({ ...base, spent: 150, gas: 50 }) === null, "at ceiling");
  assert(claimError({ ...base, spent: 0, gas: 0 }) !== null, "empty claim");
  assert(claimError({ ...base, decision: "rejected" }) !== null, "rejected");
  assert(claimError({ ...base, approvedAmount: null }) !== null, "missing amount");
}

selfCheck();
