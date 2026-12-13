import assert from "node:assert/strict";
import test from "node:test";
import {
  getMaterialRequestWork,
  quantitiesByUnit,
  stageWorkActions,
} from "./material-request-work-queue.ts";
import type { MaterialRequestBatch, MaterialRequestItem, MaterialRequestReceipt } from "./material-requests.functions";
import {
  canTransitionMaterialRequest,
  defaultStockAllocation,
  receiptStatus,
  requestReceiptStatus,
  validatePurchaseQuantity,
  validateStockAllocation,
} from "./material-requests-domain.ts";

test("stock review allocates available stock before procurement", () => {
  assert.deepEqual(defaultStockAllocation(10, 4), { issue: 4, purchase: 6 });
  assert.deepEqual(defaultStockAllocation(3, 9), { issue: 3, purchase: 0 });
});

test("stock allocation enforces approved quantity and a reason for shortages", () => {
  assert.throws(() => validateStockAllocation(10, 7, 4, ""), /يتجاوز/);
  assert.throws(() => validateStockAllocation(10, 4, 4, " "), /سبب إلزامي/);
  assert.doesNotThrow(() => validateStockAllocation(10, 4, 4, "غير متوفر"));
});

test("procurement cannot exceed the outstanding approved quantity", () => {
  assert.doesNotThrow(() => validatePurchaseQuantity(5, 2, 3));
  assert.throws(() => validatePurchaseQuantity(5, 2, 4), /تتجاوز/);
});

test("receipts add only actual quantities and support repeated partial deliveries", () => {
  assert.equal(receiptStatus(5, 0, 0, 2), "received_partial");
  assert.equal(receiptStatus(5, 0, 2, 3), "received_full");
  assert.equal(receiptStatus(5, 0, 0, 0), "not_arrived");
  assert.throws(() => receiptStatus(5, 0, 3, 3), /تتجاوز/);
});

test("request status reflects all lines without losing shortage history", () => {
  assert.equal(
    requestReceiptStatus([
      { approved: 2, issue: 0, received: 2, excluded: false },
      { approved: 3, issue: 0, received: 0, excluded: false },
    ]),
    "partially_received",
  );
  assert.equal(
    requestReceiptStatus([{ approved: 2, issue: 2, received: 0, excluded: false }]),
    "received",
  );
});

test("only documented request transitions are accepted", () => {
  assert.equal(canTransitionMaterialRequest("pending_planning", "pending_warehouse"), true);
  assert.equal(canTransitionMaterialRequest("pending_warehouse", "purchasing"), false);
  assert.equal(canTransitionMaterialRequest("closed", "pending_receipt"), false);
});
test("sent partial purchases require warehouse action before the parent is awaiting receipt", () => {
  const request = workRequest("purchasing");
  const work = getMaterialRequestWork(request);
  assert.deepEqual(stageWorkActions(work, "warehouse"), ["receive"]);
  assert.deepEqual(stageWorkActions(work, "procurement"), ["send", "buy"]);
  assert.equal(work.receiveBatches.length, 1);
  assert.deepEqual(work.receiveBatches[0].lines.map(({ remaining }) => remaining), [2.75]);
  assert.deepEqual(work.sendBatches.map(({ id }) => id), ["unsent"]);
});

test("remaining purchase and dispatch remain actionable after a partial receipt", () => {
  const work = getMaterialRequestWork(workRequest("partially_received"));
  assert.deepEqual(stageWorkActions(work, "procurement"), ["send", "buy"]);
  assert.equal(work.buyLines.length, 1);
});

test("fully received batches and historical requests do not enter the work queues", () => {
  const request = workRequest("pending_receipt");
  request.receipts[0].items[0].received_qty = 4;
  assert.deepEqual(stageWorkActions(getMaterialRequestWork(request), "warehouse"), []);
  for (const status of ["received", "closed", "rejected", "cancelled"]) {
    const work = getMaterialRequestWork(workRequest(status));
    assert.deepEqual(stageWorkActions(work, "procurement"), []);
    assert.deepEqual(stageWorkActions(work, "warehouse"), []);
  }
});

test("initial warehouse review and physical receipt are distinct actions", () => {
  const work = getMaterialRequestWork(workRequest("pending_warehouse"));
  assert.deepEqual(stageWorkActions(work, "warehouse"), ["review"]);
  assert.deepEqual(stageWorkActions(work, "procurement"), []);
});

test("reported shortage is still actionable; approved exclusion and unsent drafts are not", () => {
  const request = workRequest("purchasing");
  request.receipts[0].items[0].did_not_arrive = true;
  request.receipts[0].items[0].received_qty = 0;
  assert.equal(getMaterialRequestWork(request).receiveBatches[0].lines[0].remaining, 4);
  request.items[0].status = "excluded";
  assert.deepEqual(getMaterialRequestWork(request).receiveBatches, []);
});

test("request totals group compatible units, never summing meters with pieces", () => {
  const items = [
    { unit: "متر", original_qty: 20, issue_qty: 10, received_qty: 4 },
    { unit: "قطعة", original_qty: 3, issue_qty: 1, received_qty: 0 },
  ];
  assert.deepEqual(quantitiesByUnit(items, "original_qty"), [
    { unit: "متر", quantity: 20 }, { unit: "قطعة", quantity: 3 },
  ]);
  assert.deepEqual(quantitiesByUnit(items, "issue_qty"), [
    { unit: "متر", quantity: 10 }, { unit: "قطعة", quantity: 1 },
  ]);
  assert.deepEqual(quantitiesByUnit(items, "received_qty"), [{ unit: "متر", quantity: 4 }]);
  assert.deepEqual(quantitiesByUnit([...items, { ...items[0], original_qty: 2.5 }], "original_qty"), [
    { unit: "متر", quantity: 22.5 }, { unit: "قطعة", quantity: 3 },
  ]);
});

function workRequest(status: string) {
  const item: MaterialRequestItem = {
    id: "line", request_id: "request", original_qty: 20, requested_qty: 20,
    item_name: "Cable", unit: "متر", specifications: null, planning_approved_qty: 20,
    planning_note: null, warehouse_item_id: null, source_warehouse_id: null, is_new_item: false,
    warehouse_available_qty: 0, issue_qty: 0, purchase_qty: 20, purchased_qty: 7, received_qty: 1.25,
    allocation_reason: null, not_purchased_reason: null, status: "purchased",
  };
  const sent: MaterialRequestBatch = {
    id: "sent", supplier: "Supplier", document_number: null, purchase_date: "2026-12-13",
    notes: null, status: "sent_to_warehouse", sent_at: "2026-12-13",
    items: [{ id: "sent-line", request_item_id: item.id, purchased_qty: 4, not_purchased_reason: null }],
  };
  const receipt: MaterialRequestReceipt = {
    id: "receipt", batch_id: sent.id, warehouse_id: "warehouse", received_by: "user",
    received_at: "2026-12-13", notes: null, items: [{
      id: "receipt-line", request_item_id: item.id, batch_item_id: "sent-line", received_qty: 1.25,
      serial_notes: null, did_not_arrive: false, exclusion_reason: null,
    }],
  };
  return {
    status, items: [item], receipts: [receipt],
    batches: [sent, {
      ...sent, id: "unsent", status: "draft", sent_at: null,
      items: [{ ...sent.items[0], id: "unsent-line", purchased_qty: 3 }],
    } satisfies MaterialRequestBatch],
  };
}
