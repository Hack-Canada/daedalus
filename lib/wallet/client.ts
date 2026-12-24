import { walletPass, type WalletDesign } from "./pass";

const apiBase = "https://api.walletwallet.dev/api/passes";

type PassField = { label?: string; value?: string; changeMessage?: string };

type PassBody = Record<string, unknown> & {
  backFields?: PassField[];
  headerFields?: PassField[];
  primaryFields?: PassField[];
  secondaryFields?: PassField[];
  footerFields?: PassField[];
  color?: string;
  featuredActions?: { identifier?: string; url?: string }[];
  template?: unknown;
  body?: unknown;
};

export function walletClient(
  apiKey = process.env.WALLETWALLET_API_KEY,
  request: typeof fetch = fetch,
) {
  if (!apiKey) throw new Error("Missing WALLETWALLET_API_KEY");

  async function call(method: string, path = "", body?: unknown) {
    const response = await request(apiBase + path, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const error = new Error(`WalletWallet HTTP ${response.status}`) as Error & {
        status?: number;
        retryAfter?: string | null;
      };
      error.status = response.status;
      error.retryAfter = response.headers.get("Retry-After");
      throw error;
    }
    return response.json();
  }

  function passPath(serialNumber: string) {
    if (typeof serialNumber !== "string" || !serialNumber.trim()) {
      throw new Error("Serial number required");
    }
    return `/${encodeURIComponent(serialNumber)}`;
  }

  async function update(
    serialNumber: string,
    mutate: (body: PassBody) => PassBody,
  ) {
    const url = passPath(serialNumber);
    const current = (await call("GET", `${url}/body`)) as PassBody;
    if (current.template) throw new Error("Template pass: update its values instead");
    if (!current.body || typeof current.body !== "object") {
      throw new Error("Missing pass body");
    }
    return call("PUT", url, mutate(current.body as PassBody));
  }

  return {
    async issue(attendee: {
      design: WalletDesign;
      name: string;
      email?: string;
      qrValue: string;
      badgeId?: string;
      school?: string;
      team?: string;
      points?: number;
    }) {
      const { serialNumber, shareUrl } = (await call(
        "POST",
        "",
        walletPass(attendee),
      )) as { serialNumber?: string; shareUrl?: string };
      if (!serialNumber || !shareUrl) {
        throw new Error("Incomplete issuance response; reconcile before retrying");
      }
      return { serialNumber, shareUrl };
    },

    async syncPass(
      serialNumber: string,
      attendee: {
        design: WalletDesign;
        name: string;
        email?: string;
        qrValue: string;
        badgeId?: string;
        school?: string;
        team?: string;
        points?: number;
      },
    ) {
      const url = passPath(serialNumber);
      const current = (await call("GET", `${url}/body`)) as PassBody;
      if (current.template) {
        throw new Error("Template pass: update its values instead");
      }
      if (!current.body || typeof current.body !== "object") {
        throw new Error("Missing pass body");
      }
      const body = current.body as PassBody;
      const status = body.backFields?.find(
        (field) => field.label === "Check-in status",
      )?.value;
      const next = walletPass({
        ...attendee,
        status: status && status !== "Demo only" ? status : "Ready for check-in",
      });
      const field = (
        fields: PassField[] | undefined,
        label: string,
      ) => fields?.find((entry) => entry.label === label)?.value;
      if (
        body.primaryFields?.[0]?.value === attendee.name &&
        field(body.headerFields, next.headerFields[0].label) ===
          next.headerFields[0].value &&
        field(body.secondaryFields, "ROLE / ID") ===
          next.secondaryFields[0]?.value &&
        field(body.secondaryFields, "VENUE") === next.secondaryFields[1]?.value &&
        body.footerFields?.[0]?.value === next.footerFields[0]?.value &&
        body.backFields?.length === next.backFields.length &&
        next.backFields.every(
          (entry) => field(body.backFields, entry.label) === entry.value,
        ) &&
        body.featuredActions?.find((action) => action.identifier === "schedule")
          ?.url === next.featuredActions[0]?.url &&
        body.color === next.color
      ) {
        return body;
      }
      return call("PUT", url, next);
    },

    get(serialNumber: string) {
      return call("GET", passPath(serialNumber));
    },

    setCheckInStatus(serialNumber: string, status: string) {
      if (typeof status !== "string" || !status.trim() || status.length > 100) {
        throw new Error("Invalid status");
      }
      return update(serialNumber, (body) => {
        const field = {
          label: "Check-in status",
          value: status.trim(),
          changeMessage: "Check-in status: %@",
        };
        return { ...body, backFields: replaceBackField(body.backFields, field) };
      });
    },

    revoke(serialNumber: string) {
      return call("DELETE", passPath(serialNumber));
    },
  };
}

function replaceBackField(
  fields: PassField[] | undefined,
  field: { label: string; value: string; changeMessage?: string },
) {
  const current = (fields ?? []).flatMap((existing) =>
    existing.label && existing.value
      ? [
          {
            label: existing.label,
            value: existing.value,
            changeMessage: existing.changeMessage,
          },
        ]
      : [],
  );
  if (current.some((existing) => existing.label === field.label)) {
    return current.map((existing) =>
      existing.label === field.label ? field : existing,
    );
  }
  if (current.length >= 10) throw new Error("Pass has no free back field");
  return [...current, field];
}
