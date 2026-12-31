import test from "node:test";
import assert from "node:assert/strict";
import { monthlySheetScope } from "./monthly-sheet-access.ts";
test("ordinary accounts cannot read the full monthly roster", () => {
  assert.deepEqual(monthlySheetScope(["engineer"], "self", []), { unrestricted: false, employeeId: "self", departmentIds: [] });
});
test("unlinked accounts without departments have no monthly scope", () => {
  assert.deepEqual(monthlySheetScope([], null, []), { unrestricted: false, employeeId: null, departmentIds: [] });
});
test("department access is limited to current assignments", () => {
  assert.deepEqual(monthlySheetScope(["department_manager"], "self", ["a", "a"]), { unrestricted: false, employeeId: "self", departmentIds: ["a"] });
});
test("finance and HR roles retain the full monthly scope", () => {
  for (const role of ["admin", "hr", "accountant"]) assert.equal(monthlySheetScope([role], "self", []).unrestricted, true);
});
