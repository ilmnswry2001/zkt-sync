import assert from "node:assert/strict";
import test from "node:test";
import {
  addCalendarMonths,
  defaultClearanceExpiry,
  getClearanceHealth,
} from "./credentials-domain.ts";

test("addCalendarMonths clamps month-end dates accurately across leap years", () => {
  assert.equal(addCalendarMonths("2026-08-31", 6), "2027-02-28");
  assert.equal(addCalendarMonths("2023-08-31", 6), "2024-02-29");
  assert.equal(addCalendarMonths("2026-12-18", 6), "2027-06-18");
});

test("defaultClearanceExpiry computes 30 days for temporary and 6 months for full clearance", () => {
  assert.equal(defaultClearanceExpiry("2026-12-18", "temporary"), "2027-01-17");
  assert.equal(defaultClearanceExpiry("2026-12-18", "six_months"), "2027-06-18");
});

test("getClearanceHealth distinguishes active, expiring_soon, expired, superseded, and revoked", () => {
  assert.deepEqual(getClearanceHealth("2027-06-18", "active", "2026-12-18"), {
    health: "active",
    daysRemaining: 182,
  });
  assert.deepEqual(getClearanceHealth("2027-01-10", "active", "2026-12-18"), {
    health: "expiring_soon",
    daysRemaining: 23,
  });
  assert.deepEqual(getClearanceHealth("2026-12-18", "active", "2026-12-18"), {
    health: "expiring_soon",
    daysRemaining: 0,
  });
  assert.deepEqual(getClearanceHealth("2026-12-17", "active", "2026-12-18"), {
    health: "expired",
    daysRemaining: -1,
  });
  assert.deepEqual(getClearanceHealth("2027-06-18", "superseded", "2026-12-18"), {
    health: "superseded",
    daysRemaining: 182,
  });
  assert.deepEqual(getClearanceHealth("2027-06-18", "revoked", "2026-12-18"), {
    health: "revoked",
    daysRemaining: 182,
  });
});
