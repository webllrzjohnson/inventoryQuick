export const TRANSACTION_TYPES = [
  "initial",
  "received",
  "used",
  "returned",
  "transfer",
  "damaged",
  "disposed",
  "count_adjustment",
  "correction",
] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/** Types where the user enters a positive quantity and the sign is implied. */
const ADDITIVE: ReadonlySet<TransactionType> = new Set([
  "initial",
  "received",
  "returned",
]);
const SUBTRACTIVE: ReadonlySet<TransactionType> = new Set([
  "used",
  "damaged",
  "disposed",
]);

/**
 * Convert a user-entered quantity into a signed balance delta.
 * `count_adjustment` and `correction` accept a signed delta directly.
 * `transfer` is net-zero on the item total (source loses, destination gains).
 */
export function deltaFor(type: TransactionType, quantity: number): number {
  if (!Number.isFinite(quantity)) {
    throw new Error("Quantity must be a finite number");
  }
  if (ADDITIVE.has(type)) return Math.abs(quantity);
  if (SUBTRACTIVE.has(type)) return -Math.abs(quantity);
  if (type === "transfer") return 0;
  return quantity;
}

export function isLowStock(quantity: number, minStock: number | null): boolean {
  if (minStock === null || minStock <= 0) return false;
  return quantity <= minStock;
}
