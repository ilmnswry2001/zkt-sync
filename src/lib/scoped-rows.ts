import { loadAllRows } from "./monthly-report.ts";

// Keep PostgREST in.(...) URLs small even with encoded UUID separators.
// A failed page must reject the whole result, never imply missing attendance.
export async function readIdPages<T>(
  ids: readonly string[],
  read: (
    batch: string[],
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
  perBatchLimit = Infinity,
) {
  const unique = [...new Set(ids)];
  const rows: T[] = [];
  for (let start = 0; start < unique.length; start += 80) {
    const batch = unique.slice(start, start + 80);
    const page = await loadAllRows<T>((from, to) =>
      from >= perBatchLimit
        ? Promise.resolve({ data: [], error: null })
        : read(batch, from, Math.min(to, perBatchLimit - 1)),
    );
    rows.push(...page);
  }
  return rows;
}
