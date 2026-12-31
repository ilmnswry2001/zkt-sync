import assert from "node:assert/strict";
import test from "node:test";
import { eligiblePage, includesPage, matchesPage, pageScope } from "./account-pages.ts";

test("a custom list replaces automatic pages even for specialist roles", () => {
  for (const role of ["site_admin", "engineer", "security_guard", "planning_officer", "warehouse_keeper"]) {
    const scope = pageScope([role], ["/tasks"]);
    assert.deepEqual(scope, ["/tasks"]);
    for (const path of ["/system-map", "/planning", "/project-plans", "/staff-dispatch", "/vehicle-tracking"])
      assert.equal(includesPage(scope, path), false);
  }
});

test("page-only accounts keep distinct sections and nested links", () => {
  assert.deepEqual(pageScope([], ["/forms"]), ["/forms"]);
  assert.ok(matchesPage("/employees", "/employees/123"));
  assert.ok(!matchesPage("/employees", "/employees-other"));
  assert.ok(!matchesPage("/forms", "/attendance-forms"));
  assert.ok(!matchesPage("/certifications", "/form-center"));
  assert.ok(matchesPage("/planning", "/project-plans"));
});

test("site admin preview and protected role checks", () => {
  const context = { roles: ["site_admin"] };
  assert.ok(eligiblePage({ to: "/staff-dispatch" }, context));
  assert.ok(eligiblePage({ to: "/mobile-sync", access: "mobileSync" }, context));
  assert.ok(!eligiblePage({ to: "/accounts", access: "admin" }, context));
  assert.ok(!eligiblePage({ to: "/payroll", access: "finance" }, { roles: [] }));
  assert.ok(eligiblePage({ to: "/tasks" }, { roles: [] }));
  assert.deepEqual(pageScope(["security_guard"], null), ["/vehicle-tracking","/official-letters"]);
});
