export function sanitizeSpreadsheetValue<T>(value: T): T | string {
  if (typeof value !== "string") return value;
  return /^[\t\r\n]|^[=+\-@]/u.test(value) || /^[=+\-@]/u.test(value.trimStart())
    ? "'" + value
    : value;
}

export function sanitizeSpreadsheetRows(rows: Record<string, unknown>[]) {
  return rows.map((row) => Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, sanitizeSpreadsheetValue(value)]),
  ));
}
