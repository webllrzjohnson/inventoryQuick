const BASE_MS = 2_000;
const MAX_MS = 5 * 60_000;

/** Exponential backoff with deterministic cap: 2s, 4s, 8s ... capped at 5m. */
export function backoffMs(attempts: number): number {
  if (attempts <= 0) return 0;
  const ms = BASE_MS * 2 ** (attempts - 1);
  return Math.min(ms, MAX_MS);
}

/** Rejections that will never succeed on retry and need user attention. */
export const TERMINAL_ERROR_CODES: ReadonlySet<string> = new Set([
  "insufficient_stock",
  "item_not_found",
  "not_a_member",
  "forbidden",
  "invalid_payload",
]);
