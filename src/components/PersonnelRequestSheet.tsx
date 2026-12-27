import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import { DocumentPrintPreview } from "./DocumentPrintPreview";
import { readWorkspaceName } from "@/lib/workspace-name";
import css from "./personnel-request.css?inline";

export type RequestRecord = {
  id: string;
  created_by?: string | null;
  manager_approved_by?: string | null;
  ceo_approved_by?: string | null;
  executed_by?: string | null;
  actors?: Map<string,string>;
  form_no: number;
  kind?: string;
  status: string;
  created_at: string;
  work_date: string;
  leave_end_date: string | null;
  leave_days?: number | null;
  leave_types?: { name: string; is_paid: boolean | null } | null;
  employees: { employee_no: string; full_name: string } | null;
  department: { name: string } | null;
  target?: { name: string } | null;
  manager_approved_at: string | null;
  ceo_approved_at: string | null;
  executed_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  reason: string;
  check_in?: string | null;
  check_out?: string | null;
  overtime_hours?: number | null;
};

const titles: Record<string, string> = {
  attendance: "استمارة تأييد حضور",
  leave: "طلب إجازة",
  overtime: "طلب ساعات إضافية",
  early_exit: "طلب خروج مبكر",
};
export const withdrawn = (row: RequestRecord) =>
  row.status === "rejected" && row.rejection_reason === "تم سحب الطلب من مقدم الطلب";
export const paidLabel = (type: RequestRecord["leave_types"]) =>
  type?.is_paid == null ? "حالة الأجر غير محددة" : type.is_paid ? "مدفوعة" : "غير مدفوعة";
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Baghdad",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const stamp = (v: string | null) => (v ? date.format(new Date(v)) : "—");
function clock(v?: string | null) {
  if (!v) return "غير مسجل";
  const match = /^(\d{1,2}):(\d\d)/.exec(v);
  if (!match) return v;
  const n = Number(match[1]);
  return (n % 12 || 12) + ":" + match[2] + " " + (n < 12 ? "ص" : "م");
}

export const balanceImpact=(status:string)=>status==="executed"?"مستخدم":status==="rejected"?"لا يُحتسب":["pending_manager","pending_ceo","pending_execution"].includes(status)?"محجوز بانتظار التنفيذ":"يتطلب مراجعة";
export function RequestSheet({ row, status }: { row: RequestRecord; status: string }) {
  const kind = row.kind ?? "leave";
  const closed = row.status === "rejected";
  const fields: [string, string | number | null | undefined][] =
    kind === "leave"
      ? [
          ["نوع الإجازة", row.leave_types?.name ?? "غير محدد"],
          ["الأجر", paidLabel(row.leave_types)],
          ["من تاريخ", row.work_date],
          ["إلى تاريخ", row.leave_end_date ?? row.work_date],
          ["أيام الرصيد", row.leave_days ?? "غير مسجلة"],
          ["أثر أيام الإجازة",balanceImpact(row.status)],
        ]
      : kind === "attendance"
        ? [
            ["تاريخ الحضور", row.work_date],
            ["الدخول", clock(row.check_in)],
            ["الخروج", clock(row.check_out)],
          ]
        : kind === "early_exit"
          ? [
              ["يوم العمل", row.work_date],
              ["الخروج المطلوب", clock(row.check_out)],
            ]
          : [
              ["يوم العمل", row.work_date],
              ["الساعات المطلوبة", row.overtime_hours],
            ];
  if (kind !== "leave" && row.target?.name) fields.push(["الجهة المستلمة", row.target.name]);
  const stages = [
    ["مقدم الطلب", row.created_at, ""],
    ["رئيس القسم", row.manager_approved_at, "pending_manager"],
    ["مدير الشركة", row.ceo_approved_at, "pending_ceo"],
    ["إدخال البيانات", row.executed_at, "pending_execution"],
  ];
  return (
    <div className="request-frame" dir="rtl" lang="ar">
      <div className="request-head">
        <div>
          <strong>{readWorkspaceName()}</strong>
          <small>إدارة الموارد البشرية</small>
        </div>
        <img src="/icons/icon-192.png" alt="" width="56" height="56" />
        <div>
          <strong>
            رقم الطلب　<bdi>#{row.form_no}</bdi>
          </strong>
          <small>
            <bdi>{stamp(row.created_at)}</bdi>
          </small>
        </div>
      </div>
      <div className="request-title">
        <strong>{titles[kind] ?? "استمارة إلكترونية"}</strong>
        <span data-tone={closed ? "closed" : row.status === "executed" ? "done" : "waiting"}>
          {withdrawn(row) ? "مسحوب من الموظف" : status}
        </span>
      </div>
      <table aria-label="بيانات الطلب">
        <colgroup>
          <col style={{ width: "22%" }} />
          <col style={{ width: "28%" }} />
          <col style={{ width: "21%" }} />
          <col style={{ width: "29%" }} />
        </colgroup>
        <tbody>
          <tr>
            <th scope="row">اسم الموظف</th>
            <td colSpan={3}>
              <bdi>{row.employees?.full_name || "—"}</bdi>
            </td>
          </tr>
          <tr>
            <th scope="row">الرقم الوظيفي</th>
            <td>
              <bdi>{row.employees?.employee_no || "—"}</bdi>
            </td>
            <th scope="row">القسم</th>
            <td>
              <bdi>{row.department?.name || "—"}</bdi>
            </td>
          </tr>
          {fields.map(
            ([label, value], i) =>
              i % 2 === 0 && (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td colSpan={fields[i + 1] ? 1 : 3}>
                    <bdi>{value ?? "—"}</bdi>
                  </td>
                  {fields[i + 1] && (
                    <>
                      <th scope="row">{fields[i + 1][0]}</th>
                      <td>
                        <bdi>{fields[i + 1][1] ?? "—"}</bdi>
                      </td>
                    </>
                  )}
                </tr>
              ),
          )}
          <tr className="request-reason">
            <th scope="row">السبب والتفاصيل</th>
            <td colSpan={3}>{row.reason || "—"}</td>
          </tr>
          {closed && (
            <tr>
              <th scope="row">{withdrawn(row) ? "السحب" : "سبب الرفض"}</th>
              <td colSpan={3}>
                {row.rejection_reason || "—"}
                <br />
                <bdi>{stamp(row.rejected_at)}</bdi>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="request-end">
        <div className="request-rule">مسار الطلب والتواقيع</div>
        <div className="request-sign">
          {stages.map(([role, time, stage],i) => (
            <div key={role}>
              <strong>{role}</strong>
              {time && <small>{row.actors?.get([row.created_by,row.manager_approved_by,row.ceo_approved_by,row.executed_by][i] ?? "") || "الاسم غير متاح"}</small>}
              <small>
                {time ? <bdi>{stamp(time)}</bdi> : stage === row.status ? "بانتظار الإجراء" : "—"}
              </small>
              <div>التوقيع</div>
              <div>التاريخ　　 /　　 /</div>
            </div>
          ))}
        </div>
        <small>يعكس هذا الكشف حالة الطلب وقت المعاينة. التواقيع الورقية لا تغيّر حالة الطلب. تنفيذ الاستمارة لا يثبت صرف الراتب.</small>
      </div>
    </div>
  );
}

export function RequestPreview({
  rows,
  label,
  close,
}: {
  rows: RequestRecord[];
  label: (row: RequestRecord) => string;
  close: () => void;
}) {
  const ids=[...new Set(rows.flatMap(r=>[r.created_by,r.manager_approved_by,r.ceo_approved_by,r.executed_by]).filter((v):v is string=>!!v))];
  const names=useQuery({queryKey:["request-print-signers",ids],retry:false,gcTime:0,queryFn:async()=>{
    const result=new Map<string,string>();
    for(let i=0;i<ids.length;i+=50){
      const {data,error}=await supabase.from("profiles").select("id,full_name").in("id",ids.slice(i,i+50));
      if(error) throw error;
      for(const p of data) if(p.full_name) result.set(p.id,p.full_name);
    }
    return result;
  }});
  if(names.isPending) return <div role="status">جارٍ تجهيز أسماء أصحاب القرارات… <button onClick={close}>إلغاء</button></div>;
  return (
    <DocumentPrintPreview title="معاينة الاستمارات" count={rows.length} onClose={close}>
      <style>{css}</style>
      {rows.map((row) => (
        <article key={row.id}>
          <RequestSheet row={{...row,actors:names.data}} status={label(row)} />
        </article>
      ))}
    </DocumentPrintPreview>
  );
}
export { css as requestStyles };
