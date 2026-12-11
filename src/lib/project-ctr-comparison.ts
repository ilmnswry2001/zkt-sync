export type ProjectCtrRow = {
  specialty_id: string | null;
  specialty: string;
  ctr_qty: number | null;
  engineer_qty: number | null;
  actual_qty: number | null;
  has_request: boolean;
  has_report: boolean;
  active_specialty: boolean;
};

export function ctrComparisonStatus(row: ProjectCtrRow) {
  const { actual_qty: actual, engineer_qty: engineer, ctr_qty: ctr } = row;
  const exceedsCtr = actual !== null && ctr !== null && actual > ctr;
  const exceedsEngineer = actual !== null && engineer !== null && actual > engineer;
  const statuses: string[] = [];
  if (actual === null) statuses.push(row.has_report ? "لا يوجد عدد مسجّل للتخصص" : "لا يوجد تقرير يومي");
  if (exceedsCtr) statuses.push("أعلى من خطة CTR");
  if (exceedsEngineer) statuses.push("أعلى من خطة المهندس");
  if (engineer === null) statuses.push(row.has_request ? "التخصص غير مدرج في الطلب" : "لا توجد خطة مهندس");
  if (ctr === null) statuses.push(
    actual !== null && engineer !== null && actual <= engineer
      ? "ضمن خطة المهندس - لا يوجد CTR"
      : "لا يوجد CTR",
  );
  if (!statuses.length) statuses.push("ضمن خطة المهندس وCTR");
  return { statuses, exceedsCtr, exceedsEngineer };
}

export function sumAvailableQuantities(rows: ProjectCtrRow[], field: "ctr_qty" | "engineer_qty" | "actual_qty") {
  const recorded = rows.filter(row => row[field] !== null);
  if (!recorded.length) return null;
  return recorded.reduce((sum, row) => sum + (row[field] ?? 0), 0);
}

export function sumComparableDifference(rows: ProjectCtrRow[], field: "ctr_qty" | "engineer_qty") {
  const comparable = rows.filter(row => row.actual_qty !== null && row[field] !== null);
  if (!comparable.length) return null;
  return comparable.reduce((sum, row) => sum + (row.actual_qty ?? 0) - (row[field] ?? 0), 0);
}
