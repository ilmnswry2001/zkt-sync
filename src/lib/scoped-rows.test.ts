import { test } from "node:test";
import assert from "node:assert/strict";
import { readIdPages } from "./scoped-rows.ts";

test("bounded lists stop at their original query limit", async () => {
  const rows = await readIdPages(["department"], async (_, from, to) => {
    assert.ok(to < 1000);
    return { data: Array(to - from + 1).fill("note"), error: null };
  }, 1000);
  assert.equal(rows.length, 1000);
});

test("large team requests keep UUID filters bounded and preserve every scoped employee", async () => {
  const ids = Array.from(
    { length: 1659 },
    (_, i) => "11111111-1111-4111-8111-" + String(i).padStart(12, "0"),
  );
  const result = await readIdPages([...ids, ids[0]], async (batch) => {
    assert.ok(
      new URLSearchParams({ employee_id: "in.(" + batch.join(",") + ")" }).toString().length < 3500,
    );
    return { data: batch, error: null };
  });
  assert.deepEqual(result, ids);
});

test("one batch can have more than one page of punches", async () => {
  const logs = Array.from({ length: 2001 }, (_, i) => i);
  assert.deepEqual(
    await readIdPages(["employee"], async (_, from, to) => ({
      data: logs.slice(from, to + 1),
      error: null,
    })),
    logs,
  );
});

test("empty scope makes no request, and a later failure rejects partial data", async () => {
  assert.deepEqual(await readIdPages([], async () => assert.fail("unscoped request")), []);
  await assert.rejects(
    readIdPages(["id"], async (_, from) =>
      from
        ? { data: null, error: { message: "Bad Request" } }
        : { data: Array(1000).fill(1), error: null },
    ),
    /Bad Request/,
  );
});
