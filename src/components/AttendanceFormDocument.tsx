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
      ["موافقة مدير القسم", row.manager_approved_at],
      ["موافقة مدير الشركة", row.ceo_approved_at],
      ["التنفيذ", row.executed_at],
      ["الرفض", row.rejected_at],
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
const styles = `
.form-paper{--ink:#161d24;--accent:#0f766e;--tint:#effbf8;box-sizing:border-box;background:#fff;color:#17202a;font:14px/1.7 "Segoe UI",Tahoma,Arial,sans-serif;overflow-wrap:anywhere;border:1px solid #cbd5e1;border-radius:14px;direction:rtl;text-align:right;print-color-adjust:exact}
.form-paper *{box-sizing:border-box}
.form-paper header{background:var(--ink);color:white;border-bottom:5px solid var(--accent);border-radius:13px 13px 0 0;padding:1.4em;display:flex;align-items:center;gap:1em;justify-content:space-between;flex-wrap:wrap}
.form-paper header small{color:#d5e2ec;font-weight:600}
.form-paper h2{font-size:1.5em;line-height:1.5;font-weight:800;margin:.25em 0 0;color:inherit}
.form-paper header aside{font-weight:700;padding:.45em 1em;border-radius:10px;text-align:center;border:1px solid currentColor}
.form-paper .ref{background:#f1f5f9;display:flex;justify-content:space-between;flex-wrap:wrap;padding:.7em 1.5em;border-bottom:1px solid #cbd5e1;font-size:.9em;font-weight:600}
.form-paper section{padding:1.4em}
.form-paper dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:0;gap:.7em}
.form-paper dl div{border:1px solid #dce4eb;border-radius:8px;padding:.6em .9em}
.form-paper dl div:first-child{grid-column:1/-1;background:var(--tint);border-inline-start:4px solid var(--accent)}
.form-paper dt{font-size:.88em;color:#465a6b;font-weight:600}.form-paper dd{margin:0;font-weight:bold}
.form-paper p{white-space:pre-wrap;padding:1em;border-inline-start:3px solid var(--accent);background:var(--tint);margin:1em 0;orphans:3;widows:3}
.form-paper .declined{background:#fff1f2;color:#9f1239;border-color:#be123c}
.form-paper h3{font-weight:700;margin:1.2em 0 .5em;color:var(--accent)}
.form-paper .events{display:flex;flex-wrap:wrap;gap:.6em}
.form-paper .events div{flex:1 1 9em;padding:.6em;background:#f5f8fb;border-top:2px solid var(--accent);font-size:.86em}
.form-paper .events bdi{display:block;color:#475569;font-variant-numeric:tabular-nums}
.form-paper footer{display:flex;justify-content:space-around;gap:1em;margin-top:3em;font-size:.9em}
.form-paper footer span{border-top:1px solid #8395a1;flex:1;text-align:center;padding-top:.5em}
.form-paper.ledger{--accent:#2563a8;--tint:#eff6ff}
.form-paper.ledger dl,.form-paper.letter dl{display:block}
.form-paper.ledger dl div{display:grid;grid-template-columns:32% 1fr;padding:0;border-radius:0}
.form-paper.ledger dt{background:var(--tint)}.form-paper.ledger dt,.form-paper.ledger dd{padding:.45em .8em}
.form-paper.letter{--accent:#b45309;--tint:#fffbeb}
.form-paper.letter dl div{border:none;border-radius:0;border-bottom:1px dashed #cbd5e1;padding:.45em}
.form-paper.letter dt,.form-paper.letter dd{display:inline;margin-left:1em}
@media screen and (max-width:520px){.form-paper dl{display:block}.form-paper section,.form-paper header{padding:.85em}.form-paper dl div{margin-bottom:.4em}}
@media print{.form-paper{font-size:11pt}.form-paper header,.form-paper footer,.form-paper .events,.form-paper dl div{break-inside:avoid}.form-paper h3{break-after:avoid}}`;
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
  const [, , ink, tint] = stateStyle(row.status);
  const items = [
    ["الموظف", [row.employees?.employee_no, row.employees?.full_name].filter(Boolean).join(" · ")],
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
            ? "خروج " + (row.check_out ?? "—")
            : [row.check_in ?? "—", row.check_out ?? "—"].join(" → "),
    ],
  ];
  return (
    <article className={"form-paper " + layout}>
      <style>{styles}</style>
      <header>
        <div>
          <small>الموارد البشرية · {layouts[layout]}</small>
          <h2>
            {layout === "letter" ? "مذكرة بشأن " : "استمارة "}
            {kind}
          </h2>
        </div>
        <aside style={{ color: ink, backgroundColor: tint }}>{status}</aside>
      </header>
      <div className="ref">
        <span>
          رقم المستند <bdi dir="ltr">#{row.form_no}</bdi>
        </span>
        <span>
          تاريخ التقديم <bdi>{milestones(row)[0]?.time ?? "—"}</bdi>
        </span>
      </div>
      <section>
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
        {row.rejection_reason && <p className="declined">سبب الرفض · {row.rejection_reason}</p>}
        <h3>سجل الإجراءات</h3>
        <div className="events">
          {milestones(row).map((m) => (
            <div key={m.label}>
              <strong>{m.label}</strong>
              <bdi>{m.time}</bdi>
            </div>
          ))}
        </div>
        <footer>
          <span>مقدم الطلب</span>
          <span>الاعتماد</span>
          <span>التنفيذ</span>
        </footer>
      </section>
    </article>
  );
}
export async function printAttendance(row: DocumentRow, kind: string, status: string) {
  const win = window.open("", "_blank");
  if (!win) return toast.error("اسمح بالنوافذ المنبثقة للطباعة");
  try {
    const { renderToStaticMarkup } = await import("react-dom/server");
    win.document.write(
      '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:12mm}body{margin:0}</style></head><body>' +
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
    <fieldset className="col-span-full grid min-w-0 gap-3 rounded-xl border bg-muted/20 p-3">
      <legend className="font-semibold">معاينة القالب واختياره</legend>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(layouts) as Layout[]).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={preview === l}
            className={
              "rounded-lg border p-2 text-sm " + (preview === l ? "border-primary bg-primary/10" : "")
            }
            onClick={() => setPreview(l)}
          >
            <span
              aria-hidden
              className={
                "mb-2 block bg-white p-2 shadow-sm " + (l === "letter" ? "border-r-4 border-amber-700" : "")
              }
            >
              <span
                className={
                  "block h-4 rounded-t bg-slate-900 border-b-2 " +
                  (l === "letter"
                    ? "border-amber-600"
                    : l === "ledger"
                      ? "border-blue-500"
                      : "border-teal-600")
                }
              />
              <span className="my-1 block h-1 bg-slate-100" />
              <span className={l === "classic" ? "grid grid-cols-2 gap-1" : "grid gap-1"}>
                {Array.from({ length: 6 }, (_, i) => (
                  <span
                    key={i}
                    className={
                      l === "letter" ? "h-1 bg-stone-200 " + (i % 2 ? "w-2/3" : "") : "h-2 bg-slate-200"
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
      <Button type="button" variant="outline" disabled={preview === value} onClick={() => change(preview)}>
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
