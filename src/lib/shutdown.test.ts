import test from "node:test";
import assert from "node:assert/strict";
import { classify, shifts } from "./shutdown.ts";
const date = "2026-12-31";
function analyze(minutes: number[], allZero = false) {
  return classify(
    date,
    minutes
      .map((n, i) => ({
        id: String(i),
        device_id: "station",
        verify_time: new Date(Date.parse(date + "T00:00:00+03:00") + n * 60000).toISOString(),
        status: allZero ? 0 : i % 2,
        is_suspicious: false,
      }))
      .reverse(),
  );
}
for (const [kind, hours, times] of [
  ["regular", 0, [300, 810]],
  ["day", 10, [300, 1020]],
  ["night", 10, [1020, 1410, 1470, 1740]],
  ["night", 10, [1020, 1740]],
  ["double", 20, [300, 1410, 1470, 1740]],
  ["extended", 25, [300, 1410, 1470, 2250]],
] as const)
  test(kind + " " + times.length, () => {
    const r = analyze([...times]);
    assert.equal(r.kind, kind);
    assert.equal(analyze([...times], true).kind, kind);
    assert.equal(shifts[kind].hours, hours);
    assert.equal(r.minutes, times[times.length - 1] - times[0]);
  });
test("incomplete and ambiguous", () => {
  for (const times of [[300], [300, 1410, 1470], [300, 1740], [300, 1410, 1740], [300, 810, 1020]])
    assert.equal(analyze(times).kind, null);
});
test("do not reuse explicit checkout", () =>
  assert.equal(analyze([300, 1410, 1470, 1740, 2250]).punches.length, 4));
test("05:00 ends the double even with all-zero status and another 13:30 scan", () => {
  const result = analyze([300, 1410, 1470, 1740, 2250], true);
  assert.equal(result.kind, "double");
  assert.equal(result.minutes, 1440);
  assert.equal(result.punches.length, 4);
});
test("repeat scans retained without obscuring extended shift", () => {
  const result = analyze([299, 300, 1409, 1410, 1472, 2249], true);
  assert.equal(result.kind, "extended");
  assert.equal(result.punches.length, 6);
});
test("midnight pair alone never grants overtime", () => {
  assert.equal(analyze([300, 1410, 1470], true).kind, null);
  assert.equal(analyze([300, 1470, 2250], true).kind, null);
});
