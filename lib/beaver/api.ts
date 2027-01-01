/** A refusal from one of our routes. A dropped connection throws something else. */
export class RequestError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** True when the server may have done the work even though we got no clear answer. */
export const isUncertain = (error: unknown) =>
  !(error instanceof RequestError) ||
  error.status < 400 ||
  error.status === 429 ||
  error.status >= 500;

/** Sends JSON to one of our routes and returns its reply, or throws the route's message. */
export async function postJson<T = unknown>(
  url: string,
  body: unknown,
  method: "POST" | "PATCH" | "DELETE" = "POST",
  headers: Record<string, string> = {},
) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) {
    throw new RequestError(
      json.message || "Something went wrong. Try again.",
      res.status,
    );
  }
  return json as { data: T; message: string };
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";
