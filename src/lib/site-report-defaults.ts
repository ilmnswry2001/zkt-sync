import { extractPlanMeta } from "./plan-presentation.ts";

type Line = { id: string; kind: string; item_name: string };
type Source = { final_plan: unknown; specialties: unknown; request_notes: string | null };
const key = (kind: string, name: string) => kind + ":" + name.trim().replace(/\s+/g, " ").toLowerCase();

export function reportDefaults(rows: Line[], plan?: Source | null) {
  const counts = new Map<string, number>();
  const unmatched = new Set<string>();
  if (plan) {
    const final = (plan.final_plan as { specialties?: unknown } | null)?.specialties;
    const items = Array.isArray(final) ? final : Array.isArray(plan.specialties) ? plan.specialties : [];
    const add = (kind: string, name: unknown, qty: unknown) => {
      const label = typeof name === "string" ? name.trim() : "";
      const matches = label ? rows.filter(r => key(r.kind, r.item_name) === key(kind, label)) : [];
      const n = typeof qty === "number" || (typeof qty === "string" && /^\d+$/.test(qty)) ? Number(qty) : NaN;
      if (matches.length !== 1 || !Number.isInteger(n) || n < 0) {
        unmatched.add(label || "بند غير مسمى");
        return;
      }
      const id = matches[0].id;
      counts.set(id, (counts.get(id) ?? 0) + n);
    };
    const meta = extractPlanMeta(plan.request_notes).meta;
    const resources = [meta?.vehicles, meta?.equipment].flatMap(v => Array.isArray(v) ? v : [])
      .filter(v => v?.category === "المركبات" || v?.category === "المعدات");
    const linked = new Set<string>();
    for (const item of items) {
      add("worker_specialty", item?.specialty ?? item?.name, item?.quantity);
      if (item?.heavy_equipment && typeof item.equipment_name === "string") {
        linked.add(key("equipment_type", item.equipment_name));
        add("equipment_type", item.equipment_name, item.equipment_quantity);
      }
    }
    for (const resource of resources) {
      if (typeof resource.name === "string" && linked.has(key("equipment_type", resource.name))) continue;
      add("equipment_type", resource.name, resource.quantity);
    }
    for (const row of rows) {
      if ((counts.get(row.id) ?? 0) > 2147483647) {
        counts.delete(row.id);
        unmatched.add(row.item_name);
      }
    }
  }
  return { counts, unmatched: [...unmatched], hasPlan: !!plan };
}

export function seedReport<T extends Line>(rows: T[], plan: Source | null | undefined, saved: boolean) {
  const info = reportDefaults(rows, saved ? null : plan);
  return { ...info, rows: rows.map(row => {
    const n = info.counts.get(row.id);
    if (n === undefined) return row;
    return row.kind === "worker_specialty"
      ? { ...row, site_count: n, workshop_count: 0 }
      : { ...row, total_count: n };
  }) };
}
