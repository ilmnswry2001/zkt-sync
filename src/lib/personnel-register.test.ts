import test from "node:test";
import assert from "node:assert/strict";
import {
  keys,
  defaults,
  checks,
  matchPerson,
  escapeSearch,
  type Person,
} from "./personnel-register.ts";
test("reference columns and default order", () => {
  assert.equal(keys.length, 78);
  assert.equal(defaults.length, 58);
  assert.equal(checks.length, 11);
  assert.deepEqual(defaults.slice(0, 3), ["employee_no", "full_name", "files"]);
});
test("ambiguous ERP identifiers never match automatically", () => {
  const a = { erp_no: "A", id_no: "1" } as Person;
  const b = { erp_no: "B", id_no: "2" } as Person;
  assert.equal(matchPerson([a, b], "A", "1"), a);
  assert.equal(matchPerson([a, b], "A", "2"), "review");
  assert.equal(matchPerson([a], "A", "3"), "review");
  assert.equal(matchPerson([a, a], "A", "1"), "review");
  assert.equal(matchPerson([a], "", ""), null);
});
test("escape wildcard searches", () => assert.equal(escapeSearch(" a%_ "), "a\\%\\_"));
