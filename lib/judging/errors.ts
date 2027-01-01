/** A refusal the person can act on. The message is shown to them as written. */
export class JudgingError extends Error {
  status: number;
  extra?: Record<string, unknown>;
  constructor(message: string, status = 400, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const forbidden = (message = "You don't have access to that.") =>
  new JudgingError(message, 403);
export const missing = (message = "That no longer exists.") =>
  new JudgingError(message, 404);
export const stale = (
  message = "The schedule changed. Check it and try again.",
  extra?: Record<string, unknown>,
) => new JudgingError(message, 409, extra);
