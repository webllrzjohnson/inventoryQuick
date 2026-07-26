/** Suggested purchase quantity for a low-stock (or near-min) item. */
export function suggestedReorderQty(
  onHand: number,
  minStock: number,
  reorderQty: number | null | undefined,
): number {
  if (reorderQty != null && reorderQty > 0) return Math.trunc(reorderQty);
  if (minStock <= 0) return 0;
  const shortage = Math.ceil(minStock - onHand);
  if (shortage > 0) return shortage;
  if (onHand <= minStock) return 1;
  return 0;
}

export interface CsvColumn<T> {
  key: keyof T & string;
  header: string;
}

/** RFC-style CSV (quoted fields when needed). */
export function rowsToCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns: CsvColumn<T>[],
): string {
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    const text = String(value);
    if (/[",\n\r]/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  };

  const header = columns.map((c) => escape(c.header)).join(",");
  const body = rows.map((row) =>
    columns.map((c) => escape(row[c.key])).join(","),
  );
  return [header, ...body].join("\n");
}
