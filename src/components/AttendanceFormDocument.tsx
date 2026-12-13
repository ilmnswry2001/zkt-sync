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
  leave_end_date: string | null;
};
type DocumentRow = RevisionFields & {
  id: string;
  form_no: number;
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
const styles = `
.form-paper{font:14px/1.8 Arial,sans-serif;background:white;color:#192838;overflow-wrap:anywhere;padding:5%;border:1px solid #9ba7b2;direction:rtl}
.form-paper h2{font-size:1.35em;font-weight:bold;margin:0 0 1em;border-bottom:3px solid #146664;padding-bottom:.6em}
.form-paper dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:0}
.form-paper dl div{border:1px solid #c7cfd7;padding:.5em}
.form-paper dt{font-weight:bold;color:#365062}.form-paper dd{margin:0}
.form-paper p{white-space:pre-wrap;min-height:4em;margin:1em 0}
.form-paper footer{display:flex;justify-content:space-between;margin-top:4em;border-top:1px solid #8395a1;padding-top:.7em}
.form-paper.ledger h2{background:#1e3854;color:white;padding:.6em}
.form-paper.ledger dl,.form-paper.letter dl{display:block}
.form-paper.ledger dl div{display:grid;grid-template-columns:35% 1fr;padding:0}
.form-paper.ledger dt{background:#e7edf3}.form-paper.ledger dt,.form-paper.ledger dd{padding:.4em}
.form-paper.letter{border:0;border-right:5px solid #935b29}
.form-paper.letter h2{color:#824612;border-color:#bc955c}
.form-paper.letter dl div{border:none;border-bottom:1px dashed #ccc}.form-paper.letter dt,.form-paper.letter dd{display:inline;margin-left:1em}
@media print{.form-paper{font-size:12pt;print-color-adjust:exact}.form-paper footer,.form-paper dl div{break-inside:avoid}}`;
function Paper({
  row,
  layout,
  kind,
  status,
}: {
  row: DocumentRow;
  layout: Layout;
  kind: string;
  status: string;
}) {
  const items = [
    ["الموظف", [row.employees?.employee_no, row.employees?.full_name].join(" · ")],
    ["تاريخ الاستحقاق", row.work_date],
    ["القسم", row.department?.name],
    ["مرسلة إلى", row.target?.name],
    [
      "التفاصيل",
      row.kind === "leave"
        ? "لغاية " + (row.leave_end_date ?? row.work_date)
        : row.kind === "overtime"
          ? row.overtime_hours + " ساعة"
          : row.kind === "early_exit"
            ? "خروج " + row.check_out
            : [row.check_in ?? "—", row.check_out ?? "—"].join(" → "),
    ],
    ["الحالة", status],
  ];
  return (
    <article className={"form-paper " + layout}>
      <style>{styles}</style>
      <h2>
        {layout === "letter" ? "مذكرة بشأن " : "استمارة "}
        {kind} · <bdi>#{row.form_no}</bdi>
      </h2>
      {layout === "letter" && (
        <p>
          إلى {row.target?.name ?? "الجهة المختصة"}
          <br />
          {row.reason}
        </p>
      )}
      <dl>
        {items.map(([key, value]) => (
          <div key={key}>
            <dt>{ui(key!)}</dt>
            <dd>
              <bdi>{value || "—"}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      {layout !== "letter" && (
        <p>
          <strong>السبب والتفاصيل</strong>
          <br />
          {row.reason}
        </p>
      )}
      {row.rejection_reason && <p>سبب الرفض · {row.rejection_reason}</p>}
      <footer>
        <span>مقدم الطلب</span>
        <span>الاعتماد</span>
        <span>التنفيذ</span>
      </footer>
    </article>
  );
}
export async function printAttendance(row: DocumentRow, kind: string, status: string) {
  const win = window.open("", "_blank");
  if (!win) return toast.error("اسمح بالنوافذ المنبثقة للطباعة");
  try {
    const { renderToStaticMarkup } = await import("react-dom/server");
    win.document.write(
      '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>@page{size:A4;margin:16mm}</style></head><body>' +
        renderToStaticMarkup(
          <Paper row={row} layout={row.print_layout ?? "classic"} kind={kind} status={status} />,
        ) +
        "</body></html>",
    );
    win.document.close();
    win.document.title = "استمارة " + row.form_no;
    win.print();
  } catch {
    win.close();
    toast.error("تعذر تجهيز الطباعة");
  }
}
export function LayoutPicker({ value, change }: { value: Layout; change: (v: Layout) => void }) {
  const [preview, setPreview] = useState(value);
  return (
    <fieldset className="col-span-full grid gap-3">
      <legend className="font-semibold">معاينة القالب واختياره</legend>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(layouts) as Layout[]).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={preview === l}
            className={
              "rounded-lg border p-2 text-sm " +
              (preview === l ? "border-primary bg-primary/10" : "")
            }
            onClick={() => setPreview(l)}
          >
            <span
              aria-hidden
              className={
                "mb-2 block bg-white p-2 shadow-sm " +
                (l === "letter" ? "border-r-4 border-amber-700" : "")
              }
            >
              <span
                className={
                  "block mb-2 " +
                  (l === "ledger"
                    ? "h-4 bg-slate-700"
                    : l === "letter"
                      ? "h-1 w-1/2 bg-amber-700"
                      : "h-1 bg-teal-700")
                }
              />
              <span className={l === "classic" ? "grid grid-cols-2 gap-1" : "grid gap-1"}>
                {Array.from({ length: 6 }, (_, i) => (
                  <span
                    key={i}
                    className={
                      l === "letter"
                        ? "h-1 bg-stone-200 " + (i % 2 ? "w-2/3" : "")
                        : "h-2 bg-slate-200"
                    }
                  />
                ))}
              </span>
            </span>
            {layouts[l]}
            {l === value ? " ✓" : ""}
          </button>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={preview === value}
        onClick={() => change(preview)}
      >
        {preview === value ? "القالب المختار · " : "استخدام قالب "}
        {layouts[preview]}
      </Button>
    </fieldset>
  );
}
export function AttendanceReview({
  row,
  kind,
  status,
  close,
}: {
  row: DocumentRow;
  kind: string;
  status: string;
  close: () => void;
}) {
  const { user, isHR } = useAuth();
  const cache = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [layout, setLayout] = useState(row.print_layout ?? "classic");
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
          print_layout: layout,
          check_in: form.has("check_in") ? changes.check_in || null : row.check_in,
          check_out: form.has("check_out") ? changes.check_out || null : row.check_out,
        },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["forms"] });
      void cache.invalidateQueries({ queryKey: ["form-history"] });
      toast.success("تم حفظ التعديل");
      close();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="min-w-0 space-y-4">
      <Paper row={row} layout={layout} kind={kind} status={status} />
      {editing && editable ? (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(new FormData(e.currentTarget));
          }}
        >
          <LayoutPicker value={layout} change={setLayout} />
          {row.status === "pending_execution" && ["attendance", "overtime"].includes(row.kind) && (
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
          {row.kind === "overtime" && row.status === "pending_execution" && (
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
          onClick={() => printAttendance(row, kind, status)}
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
