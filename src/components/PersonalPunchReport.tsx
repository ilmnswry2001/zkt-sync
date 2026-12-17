import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { todayInBaghdad } from "@/lib/date-time";
import {
  buildAttendanceDays,
  monthDates,
  summarizeDays,
  type AttendancePunch,
  type DayStatus,
} from "@/lib/monthly-report";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const labels = {
  present: "حاضر",
  absent: "غائب",
  holiday: "عطلة",
  leave: "إجازة",
  rest: "استراحة",
  incomplete: "غير مكتمل",
  pending: "معلّق",
  rejected: "غير معتمد",
};
type Report = {
  name: string;
  number: string;
  logs: AttendancePunch[];
  days: { work_date: string; status: DayStatus; notes: null }[];
};
const clock = (v: string) =>
  new Date(v).toLocaleTimeString("en-GB", { timeZone: "Asia/Baghdad", hour12: false });
export function PersonalPunchReport({ month, employeeId }: { month: string; employeeId: string }) {
  const { user, isHR, roles, permissionsLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(month);
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [landscape, setLandscape] = useState(false);
  const canPick = isHR || roles.includes("accountant");
  const lookup = useDirectorySearch(search);
  const options = useQuery({
    queryKey: ["personal-picker", user?.id, lookup.term],
    enabled: open && canPick && lookup.valid && !lookup.waiting,
    queryFn: async () => {
      let q = supabase.from("employees").select("id,full_name,employee_no");
      for (const part of lookup.term.split(" "))
        q = q.or(`full_name.ilike.%${part}%,employee_no.ilike.%${part}%`);
      const { data, error } = await q.order("full_name").limit(20);
      if (error) throw error;
      return data;
    },
  });
  const report = useQuery({
    queryKey: ["monthly", "personal", user?.id, period, selected, canPick],
    enabled: open && !permissionsLoading && !!period,
    refetchInterval: 30000,
    retry: false,
    queryFn: async () => {
      let id = canPick ? selected : "";
      if (!id) {
        const own = await supabase.rpc("current_employee_id");
        if (own.error) throw own.error;
        id = own.data;
      }
      if (!id) throw Error(canPick ? "اختر موظفاً لعرض التقرير" : "الحساب غير مرتبط بموظف");
      const { data, error } = await (supabase as SupabaseClient).rpc("personal_punch_month", {
        p_employee: id,
        p_month: period + "-01",
      });
      if (error) throw error;
      return data as Report;
    },
  });
  const data = report.data;
  const days = data
    ? buildAttendanceDays(
        monthDates(period),
        data.logs,
        data.days,
        null,
        todayInBaghdad(),
        "monthly",
        0,
        [],
        [],
        true,
      )
    : [];
  const totals = summarizeDays(days);
  const css = `@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:10mm}body{margin:0}article{font:10pt Tahoma,Arial;color:#123643;direction:rtl}h2{margin:0 0 6px}p{margin:6px 0}table{width:100%;border-collapse:collapse;text-align:center}th,td{border:1px solid #bbcaca;padding:3px}th{background:#e0f2ef}tr{break-inside:avoid}thead{display:table-header-group}tr:nth-child(even){background:#f6f9fa}`;
  function print() {
    const page = window.open("", "_blank");
    if (!page) return window.alert("اسمح بالنوافذ المنبثقة للطباعة");
    page.opener = null;
    const style = page.document.createElement("style");
    style.textContent = css;
    page.document.head.append(style);
    page.document.body.append(document.getElementById("personal-paper")!.cloneNode(true));
    page.document.title = "الحضور " + period;
    page.print();
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        onClick={() => {
          setSelected(canPick ? employeeId : "");
          setPeriod(month);
          setSearch("");
          setOpen(true);
        }}
        disabled={permissionsLoading}
      >
        تقرير الحضور الشخصي
      </Button>
      <DialogContent dir="rtl" className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>معاينة تقرير الحضور الشخصي</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap items-end gap-3">
          <label>
            الشهر
            <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </label>
          {canPick && (
            <label>
              الموظف
              <Input
                placeholder="الاسم أو الرقم الوظيفي"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSelected("");
                }}
              />
            </label>
          )}
          <label>
            اتجاه الورقة
            <select
              className="block h-10 rounded border bg-background"
              value={Number(landscape)}
              onChange={(e) => setLandscape(e.target.value === "1")}
            >
              <option value="0">عمودي</option>
              <option value="1">أفقي</option>
            </select>
          </label>
          <Button disabled={!data || report.isError || !!search} onClick={print}>
            طباعة A4
          </Button>
        </div>
        {canPick && search && (
          <div className="max-h-36 overflow-auto">
            {!lookup.valid
              ? "اكتب حرفين للبحث"
              : options.isError
                ? "تعذر البحث"
                : lookup.waiting || options.isLoading
                  ? "جارٍ البحث"
                  : options.data?.length
                    ? options.data.map((e) => (
                        <Button
                          variant="ghost"
                          key={e.id}
                          onClick={() => {
                            setSelected(e.id);
                            setSearch("");
                          }}
                        >
                          {e.full_name} · {e.employee_no}
                        </Button>
                      ))
                    : "لا توجد نتائج"}
          </div>
        )}
        {!search &&
          (report.isError ? (
            <p role="alert">{report.error.message}</p>
          ) : report.isLoading ? (
            "جارٍ التحميل…"
          ) : (
            data && (
              <div className="overflow-auto rounded border bg-white p-4 text-slate-900">
                <article
                  dir="rtl"
                  id="personal-paper"
                  className="min-w-[600px] text-center text-sm [&_td]:border [&_td]:p-1 [&_th]:bg-teal-50"
                >
                  <h2 className="text-xl font-bold">تقرير الحضور الشخصي · {period}</h2>
                  <p>
                    {data.name} · {data.number} · توقيت بغداد
                  </p>
                  <p>
                    حضور {totals.presentDays} · غياب {totals.absentDays} · معلّق{" "}
                    {days.filter((d) => d.status === "pending").length} · غير مكتمل{" "}
                    {totals.incompleteDays} · ساعات العمل {totals.totalHours}
                  </p>
                  <table className="w-full">
                    <thead>
                      <tr>
                        {["التاريخ", "اليوم", "الدخول", "الخروج", "الساعات", "الحالة"].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {days.map((d) => (
                        <tr key={d.date}>
                          <td>{d.date}</td>
                          <td>
                            {new Date(d.date + "T12:00Z").toLocaleDateString("ar-IQ", {
                              weekday: "long",
                              timeZone: "Asia/Baghdad",
                            })}
                          </td>
                          <td>{d.check_in ? clock(d.check_in) : "—"}</td>
                          <td>
                            {d.check_out
                              ? clock(d.check_out) +
                                (data.logs.some(
                                  (l) =>
                                    l.verify_time === d.check_out &&
                                    l.work_day === d.date &&
                                    new Date(Date.parse(l.verify_time) + 10800000)
                                      .toISOString()
                                      .slice(0, 10) > d.date,
                                )
                                  ? " (+١)"
                                  : "")
                              : d.check_in
                                ? "خروج غير مسجّل"
                                : "—"}
                          </td>
                          <td>
                            {d.check_in && d.check_out && d.hours > 0 ? d.hours.toFixed(2) : "—"}
                          </td>
                          <td>{d.status ? labels[d.status] : "—"}
                            {data.logs.some(l => l.work_day === d.date && l.review_state === "unavailable")
                              && <small> · الخطة غير متاحة للتحقق</small>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p>الأوقات من البصمات الأصلية · (+١) خروج في اليوم التالي</p>
                </article>
              </div>
            )
          ))}
      </DialogContent>
    </Dialog>
  );
}
