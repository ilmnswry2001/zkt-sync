import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeSpreadsheetValue } from "./spreadsheet-export.ts";

test("spreadsheet export preserves numbers and neutralizes formula-like text", () => {
  for (const text of ["=formula", " +formula", "-123", "@account", "\taccount", "\raccount", "\naccount"]) {
    assert.equal(sanitizeSpreadsheetValue(text), "'" + text);
  }
  assert.equal(sanitizeSpreadsheetValue("001234"), "001234");
  assert.equal(sanitizeSpreadsheetValue(1234), 1234);
  assert.equal(sanitizeSpreadsheetValue(null), null);
});
