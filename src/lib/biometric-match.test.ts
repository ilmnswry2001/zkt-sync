import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePlanSite, summarizeBiometricMatch } from "./biometric-match.ts";

test("counts one person once and uses the final assigned specialty", () => {
  const result = summarizeBiometricMatch([
    { id: "a", specialty: "old" }, { id: "a", specialty: " new " },
    { id: "b", specialty: "new" }, { id: "c", specialty: "other" },
  ], new Set(["a", "b", "outsider"]));
  assert.equal(result.totalPresent, 2);
  assert.equal(result.totalPlanned, 3);
  assert.deepEqual([...result.presentBySpecialty], [["new", 2]]);
  assert.deepEqual([...result.presentIds], ["a", "b"]);
});

test("a completed match with no punches reports zero attendance", () => {
  const result = summarizeBiometricMatch([{ id: "a", specialty: "worker" }], new Set());
  assert.equal(result.totalPresent, 0);
  assert.equal(result.totalPlanned, 1);
  assert.equal(result.presentBySpecialty.size, 0);
});

test("an empty plan cannot acquire attendance from unrelated punches", () => {
  const result = summarizeBiometricMatch([], new Set(["unassigned"]));
  assert.equal(result.totalPresent, 0);
  assert.equal(result.totalPlanned, 0);
});

const links = new Map([['local', ['site-a']], ['remote', ['site-b']], ['shared', ['site-a', 'site-b']]]);
const punch = (employee_id: string | null, device_id: string | null, is_suspicious = false) => ({ employee_id, device_id, is_suspicious });

test("assigned site attendance is matched even when another site was punched first", () => {
  const result = reconcilePlanSite(['a'], [punch('a', 'remote'), punch('a', 'local')], links, 'site-a');
  assert.equal(result.states.get('a'), 'matched');
});
test("a punch only at another linked site is not reported as compliance", () => {
  assert.equal(reconcilePlanSite(['a'], [punch('a', 'remote')], links, 'site-a').states.get('a'), 'other_site');
});
test("unmapped and shared devices have unknown site rather than false compliance", () => {
  const result = reconcilePlanSite(['a', 'b'], [punch('a', null), punch('b', 'shared')], links, 'site-a');
  assert.deepEqual([...result.states.values()], ['unknown_site', 'unknown_site']);
});
test("missing or suspicious-only attendance is not considered a valid punch", () => {
  const result = reconcilePlanSite(['a', 'b'], [punch('a', 'local', true), punch(null, 'local')], links, 'site-a');
  assert.deepEqual([...result.states.values()], ['no_punch', 'no_punch']);
});
test("outside-plan people are deduplicated and restricted to known target site", () => {
  const result = reconcilePlanSite(['a'], [punch('a', 'local'), punch('b', 'local'), punch('b', 'local'), punch('c', 'remote'), punch('d', 'shared')], links, 'site-a');
  assert.deepEqual(result.outsidePlanIds, ['b']);
});
