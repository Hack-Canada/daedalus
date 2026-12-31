import { busy } from "./admission";
import { admitDatabase } from "./apply/write-limit";

// Bound pressure on the shared pool before a public handler does any work.
// Do not queue extra requests behind an unavailable database or slow provider.
export function withPortalCapacity<Args extends unknown[], T extends Response>(
  handler: (...args: Args) => Promise<T>,
) {
  return async (...args: Args) => {
    const release = admitDatabase(false);
    if (!release) return busy(3, 503);
    try {
      return await handler(...args);
    } catch (error) {
      console.error(
        "Portal request failed",
        error instanceof Error ? error.name : "unknown",
      );
      return busy(3, 503);
    } finally {
      release();
    }
  };
}
