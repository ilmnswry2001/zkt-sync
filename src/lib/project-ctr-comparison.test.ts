import assert from "node:assert/strict";
import { test } from "node:test";
import { ctrComparisonStatus, sumAvailableQuantities, sumComparableDifference, type ProjectCtrRow } from "./project-ctr-comparison.ts";

const row: ProjectCtrRow = {
  specialty_id: "trade", specialty: "فني", ctr_qty: 4, engineer_qty: 5, actual_qty: 6,
  has_request: true, has_report: true, active_specialty: true,
};

test("lists both overruns and preserves a zero CTR limit", () => {
  assert.deepEqual(ctrComparisonStatus({ ...row, ctr_qty: 0 }), {
    statuses: ["أعلى من خطة CTR", "أعلى من خطة المهندس"],
    exceedsCtr: true,
    exceedsEngineer: true,
  });
});

test("differences aggregate only rows with both measurements", () => {
  const missingCtr = { ...row, ctr_qty: null };
  const zeroActual = { ...row, actual_qty: 0 };
  assert.equal(sumComparableDifference([missingCtr], "ctr_qty"), null);
  assert.equal(sumComparableDifference([missingCtr, zeroActual, row], "ctr_qty"), -2);
});

test("distinguishes an absent report, an absent line, and an explicit zero", () => {
  assert.deepEqual(ctrComparisonStatus({ ...row, actual_qty: null, has_report: false }).statuses, ["لا يوجد تقرير يومي"]);
  assert.deepEqual(ctrComparisonStatus({ ...row, actual_qty: null }).statuses, ["لا يوجد عدد مسجّل للتخصص"]);
  assert.deepEqual(ctrComparisonStatus({ ...row, actual_qty: 0, ctr_qty: null }).statuses, ["ضمن خطة المهندس - لا يوجد CTR"]);
  assert.deepEqual(ctrComparisonStatus({ ...row, actual_qty: 0, ctr_qty: 0 }).statuses, ["ضمن خطة المهندس وCTR"]);
});

test("totals sum recorded values and preserve wholly missing data", () => {
  const missing = { ...row, actual_qty: null };
  assert.equal(sumAvailableQuantities([missing], "actual_qty"), null);
  assert.equal(sumAvailableQuantities([missing, { ...row, actual_qty: 0 }], "actual_qty"), 0);
  assert.equal(sumAvailableQuantities([missing, row], "actual_qty"), 6);
});
