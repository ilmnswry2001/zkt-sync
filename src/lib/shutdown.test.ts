import test from "node:test";
import assert from "node:assert/strict";
import { classify, shifts } from "./shutdown.ts";
const date = "2026-12-31";
function analyze(minutes: number[]) {
  return classify(
    date,
    minutes
      .map((n, i) => ({
        id: String(i),
        device_id: "station",
        verify_time: new Date(Date.parse(date + "T00:00:00+03:00") + n * 60000).toISOString(),
        status: i % 2,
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
    assert.equal(shifts[kind].hours, hours);
    assert.equal(r.minutes, times[times.length - 1] - times[0]);
  });
test("incomplete and ambiguous", () => {
  for (const times of [
    [300],
    [300, 1410, 1470],
    [300, 1740],
    [300, 1410, 1470, 1740, 2250].slice(0, 3),
  ])
    assert.equal(analyze(times).kind, null);
});
test("do not reuse explicit checkout", () =>
  assert.equal(analyze([300, 1410, 1470, 1740, 2250]).punches.length, 4));
