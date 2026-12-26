import { RequestPreview, RequestSheet, requestStyles, withdrawn } from "./PersonnelRequestSheet";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, CircleX, Clock3, Building2, ListChecks } from "lucide-react";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { ui } from "@/lib/ui-language";

const db: SupabaseClient = supabase;
const layouts = { classic: "اعتماد رسمي", ledger: "جدول إداري", letter: "مذكرة داخلية" };
type Layout = keyof typeof layouts;
export type RevisionFields = {
  print_layout: Layout;
  created_by: string | null;
  employee_id: string;
  updated_at: string;
  manager_approved_at: string | null;
  ceo_approved_at: string | null;
  executed_at: string | null;
  leave_types?: {name:string;is_paid:boolean|null}|null;
  leave_days?:number|null;
  leave_end_date: string | null;
};
type DocumentRow = RevisionFields & {
  id: string;
  form_no: number;
  created_at: string;
  rejected_at: string | null;
  kind: string;
  status: string;
  work_date: string;
  check_in: string | null;
  check_out: string | null;
  overtime_hours: number;
  reason: string;
  rejection_reason: string | null;
  employees: { full_name: string; employee_no: string } | null;
  department: { name: string } | null;
  target: { name: string } | null;
};
const fieldLabels: Record<string, string> = {
  print_layout: "القالب",
  reason: "السبب",
  work_date: "التاريخ",
  check_in: "الدخول",
  check_out: "الخروج",
  overtime_hours: "الساعات الإضافية",
};
const states = {
  pending_manager: [
    Clock3,
    "border-amber-400/50 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    "#92400e",
    "#fff7df",
  ],
  pending_ceo: [
    Building2,
    "border-indigo-400/50 bg-indigo-500/10 text-indigo-800 dark:text-indigo-300",
    "#4338ca",
    "#eef2ff",
  ],
  pending_execution: [
    ListChecks,
    "border-sky-400/50 bg-sky-500/10 text-sky-800 dark:text-sky-300",
    "#075985",
    "#e0f2fe",
  ],
  executed: [
    CheckCircle2,
    "border-emerald-400/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    "#065f46",
    "#d1fae5",
  ],
  rejected: [
    CircleX,
    "border-rose-400/50 bg-rose-500/10 text-rose-800 dark:text-rose-300",
    "#9f1239",
    "#ffe4e6",
  ],
} as const;
function stateStyle(state: string) {
  return (
    states[state as keyof typeof states] ??
    ([Clock3, "border-border text-foreground", "#334155", "#f1f5f9"] as const)
  );
}
export function FormState({ state, label }: { state: string; label: string }) {
  const [Icon, style] = stateStyle(state);
  return (
    <Badge variant="outline" className={"gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold " + style}>
      <Icon className="size-3.5" aria-hidden />
      {ui(label)}
    </Badge>
  );
}
const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Baghdad",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
function milestones(row: DocumentRow) {
  return (
    [
      ["تقديم الطلب", row.created_at],
      ["موافقة رئيس القسم", row.manager_approved_at],
      ["موافقة مدير الشركة", row.ceo_approved_at],
      ["التنفيذ", row.executed_at],
      [withdrawn(row) ? "السحب" : "الرفض", row.rejected_at],
    ] as const
  ).flatMap(([label, at]) => (at ? [{ label, time: dateFormatter.format(new Date(at)) }] : []));
}
export function FormTrail({ row, label }: { row: DocumentRow; label: string }) {
  return (
    <section className="space-y-3 rounded-2xl border bg-muted/25 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">
          {ui("مسار الاستمارة")} <bdi>#{row.form_no}</bdi>
        </h3>
        <FormState state={row.status} label={label} />
      </div>
      {row.status.startsWith("pending_") && (
        <ol aria-label="مراحل المعالجة" className="grid grid-cols-3 gap-1 text-center text-xs">
          {([
            ["pending_manager", "رئيس القسم", row.manager_approved_at],
            ["pending_ceo", "مدير الشركة", row.ceo_approved_at],
            ["pending_execution", "إدخال البيانات", row.executed_at],
          ] as const).map(([stage, name, done], index) => {
            const current = stage === row.status;
            const blocked = current && index > 0 && (!row.manager_approved_at || (index === 2 && !row.ceo_approved_at));
            return (
              <li key={stage} aria-current={current ? "step" : undefined}
                className={"rounded-lg border px-1 py-2 " + (blocked ? "border-destructive text-destructive" : current ? "border-primary/50 bg-primary/10 text-primary" : done ? "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>
                <strong className="mb-1 block">{ui(name)}</strong>
                {ui(blocked ? "موافقة ناقصة" : done ? "تمت" : current ? "الدور الآن" : "بانتظار الدور")}
              </li>
            );
          })}
        </ol>
      )}
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {milestones(row).map((m) => (
          <li key={m.label} className="rounded-xl border bg-card p-2.5 text-xs">
            <span className="flex items-center gap-1.5 font-semibold">
              {m.label === "الرفض" ? (
                <CircleX className="size-4 text-destructive" />
              ) : (
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
              )}
              {ui(m.label)}
            </span>
            <bdi className="mt-1 block tabular-nums text-muted-foreground">{m.time}</bdi>
          </li>
        ))}
      </ol>
    </section>
  );
}
export function AttendanceReview({
  row,
  status,
  close,
}: {
  row: DocumentRow;
  status: string;
  close: () => void;
}) {
  const { user, isHR } = useAuth();
  const cache = useQueryClient();
  const [preview,setPreview]=useState(false);
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState(0);
  const editable =
    (isHR || row.created_by === user?.id) &&
    !row.manager_approved_at &&
    !row.ceo_approved_at &&
    !row.executed_at &&
    ["pending_manager", "pending_execution"].includes(row.status);
  const history = useQuery({
    queryKey: ["form-history", user?.id, row.id, page],
    queryFn: async () => {
      const { data, error } = await db
        .from("form_field_history")
        .select("id,actor_name,changed_at,field_name,old_value,new_value")
        .eq("form_id", row.id)
        .order("id", { ascending: false })
        .range(page * 10, page * 10 + 10);
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const changes = Object.fromEntries(form);
      const { error } = await db.rpc("revise_employee_form", {
        p_id: row.id,
        p_updated: row.updated_at,
        p_changes: {
          ...changes,
          check_in: form.has("check_in") ? changes.check_in || null : row.check_in,
          check_out: form.has("check_out") ? changes.check_out || null : row.check_out,
        },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["forms"] });
      if (row.kind === "leave") void cache.invalidateQueries({ queryKey: ["leaves", "forms"] });
      void cache.invalidateQueries({ queryKey: ["form-history"] });
      toast.success("تم حفظ التعديل");
      close();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="min-w-0 space-y-4">
      <style>{requestStyles}</style><RequestSheet row={row} status={status} />
      {preview && <RequestPreview rows={[row]} label={()=>status} close={()=>setPreview(false)}/> }
      {editing && editable ? (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(new FormData(e.currentTarget));
          }}
        >
          {["attendance", "overtime"].includes(row.kind) && (
            <label>
              التاريخ
              <Input name="work_date" type="date" required defaultValue={row.work_date} />
            </label>
          )}
          {row.kind === "attendance" && (
            <div className="grid grid-cols-2 gap-3">
              <label>
                الدخول
                <Input name="check_in" type="time" step="1" defaultValue={row.check_in ?? ""} />
              </label>
              <label>
                الخروج
                <Input name="check_out" type="time" step="1" defaultValue={row.check_out ?? ""} />
              </label>
            </div>
          )}
          {row.kind === "overtime" && (
            <label>
              ساعات الإضافي
              <Input
                type="number"
                name="overtime_hours"
                defaultValue={row.overtime_hours}
                step="0.5"
                min="0.5"
                max="24"
                required
              />
            </label>
          )}
          <label>
            السبب
            <Textarea
              name="reason"
              defaultValue={row.reason}
              required
              minLength={3}
              maxLength={1000}
            />
          </label>
          <Button disabled={save.isPending}>حفظ التعديل</Button>
        </form>
      ) : editable ? (
        <Button onClick={() => setEditing(true)}>تعديل الاستمارة</Button>
      ) : (
        <p className="text-sm">
          للقراءة فقط حسب صلاحية الحساب ومرحلة الاعتماد. للتصحيح قدّم طلباً جديداً.
        </p>
      )}
      <h3 className="font-semibold">سجل التعديلات</h3>
      {history.isError
        ? "تعذر تحميل السجل"
        : history.isPending
          ? "جارٍ التحميل…"
          : !history.data.length
            ? "لا توجد تعديلات"
            : history.data.slice(0, 10).map((h) => (
                <div key={h.id} className="rounded-lg border p-3 text-sm break-words">
                  <strong>
                    {fieldLabels[h.field_name]} · {h.actor_name}
                  </strong>{" "}
                  · {new Date(h.changed_at).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" })}
                  <p>
                    قبل ·{" "}
                    {h.field_name === "print_layout"
                      ? layouts[h.old_value as Layout]
                      : (h.old_value ?? "—")}
                  </p>
                  <p>
                    بعد ·{" "}
                    {h.field_name === "print_layout"
                      ? layouts[h.new_value as Layout]
                      : (h.new_value ?? "—")}
                  </p>
                </div>
              ))}
      {(page > 0 || history.data?.length === 11) && (
        <div>
          <Button disabled={!page} onClick={() => setPage(page - 1)}>
            السابق
          </Button>
          <Button disabled={history.data?.length !== 11} onClick={() => setPage(page + 1)}>
            التالي
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          variant="outline"
          disabled={editing}
          onClick={() => setPreview(true)}
        >
          طباعة / حفظ PDF
        </Button>
        <Button variant="outline" onClick={close}>
          إغلاق
        </Button>
      </div>
    </div>
  );
}
