import { supabase } from "@/integrations/supabase/client";

export type ReviewState = "missing" | "incomplete" | "pending" | "returned" | "approved";
export type Filter = ReviewState | "all" | "uploaded";
export interface InventoryRow {
  site_id: string;
  site_name: string;
  ctr_code: string;
  location: string | null;
  report_id: string | null;
  uploaded_at: string | null;
  actual_qty: number | null;
  state: ReviewState;
  amount: number | null;
  overrun: boolean | null;
}
export interface InventoryLine {
  cid?:string;
  specialty: string;
  on_site: number | null;
  workshop: number | null;
  actual: number | null;
  note: string | null;
  requested?: number | null;
  planned?: number | null;
  ctr?: number | null;
  rate?: number | null;
  line_cost?: number | null;
  reference_cost?: number | null;
  request_delta?: number | null;
  actual_delta?: number | null;
  wage_updated_at?: string | null;
  reference?: { is_override: boolean; starts_on: string; ends_on: string } | null;
  issue?: "identity" | "missing_count" | "missing_split" | "missing_ctr" | "missing_rate" | null;
}
export interface InventoryDetail {
  site_name: string;
  ctr_code: string;
  day: string;
  state: ReviewState;
  report: { id: string | null; updated_at: string | null; notes: string | null };
  items: InventoryLine[];
  equipment: { name: string; total: number; working: number; idle: number }[];
  token?: string;
  version?: string;
  report_version?: string;
  amount?: number | null;
  reference_amount?: number | null;
  overrun?: boolean;
  start_date?: string | null;
  end_date?: string | null;
  request_status?: string | null;
  return_reason?: string | null;
  request_reason?: string | null;
  planning_notes?: string | null;
  approval_time?: string | null;
  final_date?: string | null;
  history?: {
    id: number;
    outcome: "approved" | "returned";
    reason: string | null;
    amount: number | null;
    at: string;
    actor: string;
    version: string;
  }[];
}
type Results = {
  inventory_cost_context: {
    start: string; finish: string | null; remaining: number | null; approved: number | null;
    missing_days: number; missing_prices: number;
  };
  daily_inventory_board: { counts: Record<Filter, number>; total: number; rows: InventoryRow[] };
  daily_inventory_detail: InventoryDetail;
  decide_rostered_inventory: number;
  inventory_candidate_numbers: {specialty:string|null;number:string}[];
  approved_project_labor:{site:string;decision:string;final:string|null;verified:boolean;amount:number;items:{name:string;count:number;dailyRate:number;planned:number|null;cost:number}[]}[];
  daily_inventory_materials: {
    item_id: string;
    item_name: string;
    unit: string;
    issued: number | null;
    returned: number | null;
  }[];
};

// The review migration is not in the generated Supabase types yet.
export async function inventoryRpc<K extends keyof Results>(
  name: K,
  args: Record<string, unknown>,
): Promise<Results[K]> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw new Error(error.message);
  if (data == null) throw new Error("لم تصل نتيجة من الخادم");
  return data as unknown as Results[K];
}
