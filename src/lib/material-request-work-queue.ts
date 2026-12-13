import type {
  MaterialRequest,
  MaterialRequestBatch,
  MaterialRequestItem,
} from "./material-requests.functions";

export type WorkAction = "review" | "receive" | "buy" | "send";
export type WorkStage = "warehouse" | "procurement";
type QueueRequest = Pick<MaterialRequest, "status" | "items" | "batches" | "receipts">;

export type ReceiptBatch = {
  batch: MaterialRequestBatch;
  lines: Array<{
    item: MaterialRequestBatch["items"][number];
    received: number;
    remaining: number;
  }>;
};

const purchaseStatuses = new Set(["pending_procurement", "purchasing", "partially_received"]);
const receiptStatuses = new Set(["purchasing", "pending_receipt", "partially_received"]);

export function getMaterialRequestWork(request: QueueRequest) {
  const review = request.status === "pending_warehouse";
  const buying = purchaseStatuses.has(request.status);
  const buyLines = buying ? request.items.filter((item) =>
    item.status !== "excluded" &&
    Number(item.purchase_qty) > Number(item.purchased_qty) && !item.not_purchased_reason,
  ) : [];
  const sendBatches = buying ? request.batches.filter((batch) => batch.status === "draft") : [];
  const receiveBatches: ReceiptBatch[] = [];

  if (receiptStatuses.has(request.status)) {
    const eligible = new Set(request.items.filter((item) => item.status !== "excluded").map((item) => item.id));
    const receivedByLine = new Map<string, number>();
    for (const { items } of request.receipts) {
      for (const line of items) {
        receivedByLine.set(line.batch_item_id,
          (receivedByLine.get(line.batch_item_id) ?? 0) + Number(line.received_qty));
      }
    }
    for (const batch of request.batches) {
      if (batch.status !== "sent_to_warehouse") continue;
      const lines = batch.items.flatMap((item) => {
        if (!eligible.has(item.request_item_id)) return [];
        const received = receivedByLine.get(item.id) ?? 0;
        const remaining = Math.round((Number(item.purchased_qty) - received) * 1000) / 1000;
        return remaining > 0 ? [{ item, received, remaining }] : [];
      });
      if (lines.length) receiveBatches.push({ batch, lines });
    }
  }

  return { review, buyLines, sendBatches, receiveBatches };
}

export type RequestWork = ReturnType<typeof getMaterialRequestWork>;

export function stageWorkActions(work: RequestWork, stage: WorkStage): WorkAction[] {
  const actions: WorkAction[] = [];
  if (stage === "warehouse") {
    if (work.review) actions.push("review");
    if (work.receiveBatches.length) actions.push("receive");
  } else {
    if (work.sendBatches.length) actions.push("send");
    if (work.buyLines.length) actions.push("buy");
  }
  return actions;
}

export function quantitiesByUnit(
  items: readonly Pick<MaterialRequestItem, "unit" | "original_qty" | "issue_qty" | "received_qty">[],
  field: "original_qty" | "issue_qty" | "received_qty",
) {
  const totals = new Map<string, number>();
  for (const item of items) {
    const quantity = Number(item[field]);
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    const unit = item.unit.trim();
    totals.set(unit, (totals.get(unit) ?? 0) + quantity);
  }
  return [...totals].map(([unit, quantity]) => ({ unit, quantity }));
}
