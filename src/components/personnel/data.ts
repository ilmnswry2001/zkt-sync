import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeSearch, type Person } from "@/lib/personnel-register";
type Entry = {
  id: string;
  kind: string;
  employee_id: string | null;
  folder_id: string | null;
  title: string;
  number: string | null;
  issued: string;
  category: string | null;
  notes: string | null;
  path: string | null;
  created_at: string;
  created_by: string;
};
type Book = {
  id: string;
  ref: string;
  employee_no: string;
  full_name: string;
  number: string;
  issued: string;
  position: string;
  category: string;
  notes: string;
};
type Expiry = {
  id: string;
  employee_no: string;
  full_name: string;
  department_name: string;
  expires: string;
  remaining: number;
  item: string;
};
type Relation<T> = { Row: T; Insert: Partial<T>; Update: never; Relationships: [] };
type Schema = {
  public: {
    Tables: {
      personnel_file_events: Relation<{ employee_id: string; medium: string; confirmed: boolean }>;
      personnel_archive: Relation<Entry>;
      personnel_register: Relation<Person>;
      personnel_books: Relation<Book>;
      personnel_expiries: Relation<Expiry>;
    };
    Views: Record<never, never>;
    Functions: { personnel_week: { Args: { p_begin: string }; Returns: Record<string, number> } };
  };
};
export const db = supabase as unknown as SupabaseClient<Schema>;
export const search = (fields: string[], s: string) =>
  fields.map((k) => k + '.ilike."%' + escapeSearch(s) + '%"').join(",");
export async function allRows<T>(load: (offset: number) => Promise<T[]>) {
  const rows: T[] = [];
  for (;;) {
    const page = await load(rows.length);
    rows.push(...page);
    if (page.length < 250) return rows;
  }
}
export async function excel(rows: (string | number | null)[][], name: string) {
  if (rows.length < 2) throw Error("لا توجد نتائج للتصدير");
  const x = await import("xlsx");
  const book = x.utils.book_new();
  x.utils.book_append_sheet(book, x.utils.aoa_to_sheet(rows), "البيانات");
  x.writeFile(book, name + ".xlsx");
}
export async function update(
  person: Person,
  changes: Database["public"]["Tables"]["employees"]["Update"],
) {
  const { data, error } = await supabase
    .from("employees")
    .update(changes)
    .eq("id", person.id)
    .eq("updated_at", person.updated_at)
    .select("updated_at")
    .single();
  if (error) throw Error("تعذر الحفظ. تحقق من الصلاحية وحدّث القائمة قبل إعادة المحاولة.");
  return data.updated_at;
}
