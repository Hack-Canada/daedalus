import {
  HACKER_TEMPLATES,
  hackerTemplateValues,
  isHackerDesign,
} from "./hacker-design";
import { walletPass, type WalletDesign } from "./pass";

const apiBase = "https://api.walletwallet.dev/api/passes";
// WalletWallet caps template values at 64, but full passes allow longer barcodes.
const templateQrLimit = 64;
export class MissingWalletPass extends Error {}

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
  values?: Record<string, string>;
  body?: unknown;
};

export function walletClient(
  apiKey = process.env.WALLETWALLET_API_KEY,
  request: typeof fetch = fetch,
  deadline?: AbortSignal,
) {
  if (!apiKey) throw new Error("Missing WALLETWALLET_API_KEY");

  async function call(method: string, path = "", body?: unknown) {
    const response = await request(apiBase + path, {
      method,
      signal: deadline
        ? AbortSignal.any([deadline, AbortSignal.timeout(6000)])
        : AbortSignal.timeout(6000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      if (method === "GET" && response.status === 404) {
        const detail = await response
          .clone()
          .json()
          .catch(() => null);
        if (detail?.error === "Pass not found") throw new MissingWalletPass();
      }
      const detail = await response.text().catch(() => "");
      const error = new Error(
        detail
          ? `WalletWallet HTTP ${response.status}: ${detail.slice(0, 240)}`
          : `WalletWallet HTTP ${response.status}`,
      ) as Error & {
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

  async function update(serialNumber: string, mutate: (body: PassBody) => PassBody) {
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
      const payload =
        isHackerDesign(attendee.design) && attendee.qrValue.length <= templateQrLimit
          ? {
              template: HACKER_TEMPLATES[attendee.design].id,
              values: hackerTemplateValues(attendee.design, attendee),
            }
          : walletPass(attendee);
      const { serialNumber, shareUrl } = (await call("POST", "", payload)) as {
        serialNumber?: string;
        shareUrl?: string;
      };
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
      if (isHackerDesign(attendee.design) && attendee.qrValue.length <= templateQrLimit) {
        const template = HACKER_TEMPLATES[attendee.design].id;
        const values = hackerTemplateValues(attendee.design, attendee);
        const same =
          current.template === template &&
          current.values &&
          Object.entries(values).every(([key, value]) => current.values?.[key] === value) &&
          Object.keys(current.values).every((key) => key in values);
        if (same) return current;
        try {
          return await call(
            "PUT",
            url,
            current.template === template ? { values } : { template, values },
          );
        } catch (error) {
          if (current.template) throw error;
          return call("PUT", url, await renderHackerPass(attendee, deadline));
        }
      }
      if (current.template) {
        if (isHackerDesign(attendee.design)) {
          return call("PUT", url, walletPass(attendee));
        }
        throw new Error("Template pass: update its values instead");
      }
      if (!current.body || typeof current.body !== "object") {
        throw new Error("Missing pass body");
      }
      const body = current.body as PassBody;
      const status = body.backFields?.find((field) => field.label === "Check-in status")?.value;
      const next = walletPass({
        ...attendee,
        status: status && status !== "Demo only" ? status : "Ready for check-in",
      });
      const field = (fields: PassField[] | undefined, label: string) =>
        fields?.find((entry) => entry.label === label)?.value;
      if (
        body.barcodeValue === next.barcodeValue &&
        body.primaryFields?.[0]?.value === attendee.name &&
        field(body.headerFields, next.headerFields[0].label) === next.headerFields[0].value &&
        field(body.secondaryFields, "ROLE / ID") === next.secondaryFields[0]?.value &&
        field(body.secondaryFields, "VENUE") === next.secondaryFields[1]?.value &&
        body.footerFields?.[0]?.value === next.footerFields[0]?.value &&
        body.backFields?.length === next.backFields.length &&
        next.backFields.every((entry) => field(body.backFields, entry.label) === entry.value) &&
        body.featuredActions?.find((action) => action.identifier === "schedule")?.url ===
          next.featuredActions[0]?.url &&
        body.color === next.color
      ) {
        return body;
      }
      return call("PUT", url, next);
    },

    get(serialNumber: string) {
      return call("GET", passPath(serialNumber));
    },

    async setCheckInStatus(serialNumber: string, status: string) {
      if (typeof status !== "string" || !status.trim() || status.length > 100) {
        throw new Error("Invalid status");
      }
      const current = (await call("GET", `${passPath(serialNumber)}/body`)) as PassBody;
      // A full-body write would detach a template pass, and hacker templates
      // have no check-in field.
      if (current.template) return current;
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

export function fillTemplate(value: unknown, values: Record<string, string>): unknown {
  if (typeof value === "string") {
    return value.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      const next = fillTemplate(entry, values);
      // Drop a back field whose value rendered empty, such as Team.
      if (emptyField(next)) return [];
      return [next];
    });
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, entry]) => {
        const next = fillTemplate(entry, values);
        if (emptyField(next)) return [];
        return [[key, next]];
      }),
    );
  }
  return value;
}

async function renderHackerPass(
  attendee: {
    design: WalletDesign;
    name: string;
    email?: string;
    qrValue: string;
    school?: string;
    team?: string;
    points?: number;
  },
  deadline?: AbortSignal,
) {
  if (!isHackerDesign(attendee.design)) throw new Error("Unknown design");
  const template = HACKER_TEMPLATES[attendee.design];
  const response = await fetch(`https://api.walletwallet.dev/api/templates/${template.id}`, {
    signal: deadline ?? AbortSignal.timeout(6000),
    headers: {
      Authorization: `Bearer ${process.env.WALLETWALLET_API_KEY}`,
    },
  });
  if (!response.ok) throw new Error(`WalletWallet HTTP ${response.status}`);
  const saved = (await response.json()) as { body?: unknown };
  if (!saved.body || typeof saved.body !== "object") {
    throw new Error("Missing template body");
  }
  const values = hackerTemplateValues(attendee.design, attendee);
  return fillTemplate(saved.body, values);
}

function emptyField(value: unknown) {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    "value" in (value as object) &&
    (value as { value?: unknown }).value === ""
  );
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
