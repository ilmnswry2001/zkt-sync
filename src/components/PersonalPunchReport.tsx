import reportLogo from "@/assets/attendance-karrar.png?inline";
import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { dateKeyInTimeZone, todayInBaghdad } from "@/lib/date-time";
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

const codes = {
  present: "v",
  absent: "AB",
  holiday: "H",
  rest: "R",
  leave: "L",
  incomplete: "!",
  pending: "P",
  rejected: "×",
};
const displayDate = (s: string) => s.split("-").reverse().join("/");
const sheetCss = `
#personal-paper{container-type:inline-size;color:#080808;background:white;font:normal 12px Calibri,Arial,sans-serif;direction:ltr;text-align:left;print-color-adjust:exact}
#personal-paper *{box-sizing:border-box}
#personal-paper header{display:flex;align-items:flex-start;gap:2.6cqw;padding:2cqw 1.5cqw 0 .3cqw;line-height:1.2;font-size:1.9cqw}
#personal-paper h2{font:bold 3cqw/1.2 Calibri,Arial;margin:0}
#personal-paper header img{width:7.2cqw;height:auto;margin:1.4cqw 0 0 auto}
#personal-paper header aside{text-align:center;font-size:1.2cqw}
#personal-paper header i{display:flex;justify-content:center;align-items:end;width:5.4cqw;height:5.4cqw;background:#808080;color:white;font-size:1.4cqw}
#personal-paper .legend{display:flex;gap:2.2cqw;align-items:center;padding:0 1cqw;font-size:1.04cqw;line-height:1.9}
#personal-paper .legend.end{justify-content:flex-end;padding-right:5cqw;gap:4cqw}
#personal-paper table{width:100%;table-layout:fixed;border-collapse:collapse;color:inherit;line-height:1.15;text-align:center;font-size:.9cqw}
#personal-paper th,#personal-paper td{padding:0;border:1px solid #333;font-weight:normal;vertical-align:middle}
#personal-paper th{height:3.6cqw;font-size:1.05cqw}
#personal-paper td{height:5.2cqw;border-inline:1px dashed #ccc;overflow-wrap:anywhere}
#personal-paper tr>*:first-child{width:17.2%;border-inline:1px solid #333;font-size:.87cqw;padding:.2cqw .45cqw}
#personal-paper td:last-child{border-right:1px solid #333}
#personal-paper .spread{display:flex;justify-content:space-between;gap:.4cqw;align-items:center}
#personal-paper .summary{display:grid;grid-template-columns:repeat(6,1fr);row-gap:.3cqw;margin-top:.25cqw}
#personal-paper .summary span{grid-column:span 2}
#personal-paper .summary span:nth-child(4){grid-column:2/span 2}
#personal-paper time{display:block;font:normal .56cqw/1.2 Arial;white-space:nowrap}
#personal-paper td strong{display:block;font-size:1cqw}
#personal-paper small{display:block;font-size:.68cqw}
#personal-paper footer{font-size:1cqw;line-height:2;text-align:right}
#personal-paper table+table{margin-top:2cqw}
#personal-paper.vertical time{font-size:.92cqw}
#personal-paper.vertical small{font-size:1cqw}
#personal-paper.vertical td{height:8cqw}
#personal-paper.vertical tr>*:first-child{font-size:1.12cqw;width:22%}
`;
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
  new Date(v).toLocaleTimeString("en-US", {
    timeZone: "Asia/Baghdad",
    hour12: true,
    hour: "2-digit",
    minute: "2-digit",
  });
async function loadMonth(selected: string, period: string, canPick: boolean) {
  let id = selected;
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
}

export function PersonalPunchReport({ month, employeeId }: { month: string; employeeId: string }) {
  const { user, isHR, roles, permissionsLoading } = useAuth();
  const [system, setSystem] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(month);
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [landscape, setLandscape] = useState(true);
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
    enabled: open && !system && !permissionsLoading && !!period,
    refetchInterval: 30000,
    retry: false,
    queryFn: async () => {
      return loadMonth(canPick ? selected : "", period, canPick);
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
  const css = `@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:7mm}body{margin:0}${sheetCss}`;
  async function print() {
    const page = window.open("", "_blank");
    if (!page) return window.alert("اسمح بالنوافذ المنبثقة للطباعة");
    page.opener = null;
    const style = page.document.createElement("style");
    style.textContent = css;
    page.document.head.append(style);
    page.document.body.append(document.getElementById("personal-paper")!.cloneNode(true));
    page.document.title = "الحضور " + period;
    await page.document.images[0]?.decode().catch(() => undefined);
    if (!page.closed) page.print();
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        onClick={() => {
          setSystem(false);
          setIds(canPick && employeeId ? [employeeId] : []);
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
        <div className="flex gap-2">
          {[false, true].map((mode) => (
            <Button
              key={String(mode)}
              aria-pressed={mode === system}
              variant={mode === system ? "default" : "outline"}
              onClick={() => {
                setSystem(mode);
                setSearch("");
              }}
            >
              {mode ? "تقرير النظام" : "تقرير البصمة"}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label>
            الشهر
            <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </label>
          {canPick && (
            <label>
              {system ? "إضافة موظف" : "الموظف"}
              <Input
                placeholder="الاسم أو الرقم الوظيفي"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (!system) setSelected("");
                }}
              />
            </label>
          )}
          {!system && (
            <>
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
            </>
          )}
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
                            if (system)
                              setIds((prev) => (prev.includes(e.id) ? prev : [...prev, e.id]));
                            else setSelected(e.id);
                            setSearch("");
                          }}
                        >
                          {e.full_name} · {e.employee_no}
                        </Button>
                      ))
                    : "لا توجد نتائج"}
          </div>
        )}
        {system && open && user && !permissionsLoading && period && (
          <SystemPreview
            period={period}
            uid={user.id}
            canPick={canPick}
            ids={canPick ? ids : []}
            remove={(id) => setIds((prev) => prev.filter((x) => x !== id))}
          />
        )}
        {!system &&
          !search &&
          (report.isError ? (
            <p role="alert">{report.error.message}</p>
          ) : report.isLoading ? (
            "جارٍ التحميل…"
          ) : (
            data && (
              <div dir="ltr" className="overflow-auto rounded border bg-white p-4">
                <style>{sheetCss}</style>
                <div style={{ minWidth: landscape ? 1050 : 720 }}>
                  <article id="personal-paper" className={landscape ? "" : "vertical"} lang="ar">
                    <header>
                      <div>
                        <h2>Attendance Sheet</h2>
                        {displayDate(days[0].date)} - {displayDate(days[days.length - 1].date)}
                      </div>
                      <img src={reportLogo} alt="AL-KARRAR" />
                      <aside>
                        <i>A4</i>Page 1/1
                      </aside>
                    </header>
                    <div className="legend end">
                      <span>R = Restday</span>
                      <span>O = Offday</span>
                      <span>H = Holiday</span>
                    </div>
                    <div className="legend">
                      <span>v = Present</span>
                      <span>L = إجازة</span>
                      <span>! = غير مكتمل</span>
                      <span>P = معلّق</span>
                      <span>× = غير معتمد</span>
                    </div>
                    <div className="legend">
                      <span>AB = Absent</span>
                      <span dir="rtl">الأوقات بتوقيت بغداد · (+١) اليوم التالي</span>
                    </div>
                    {(landscape ? [days] : [days.slice(0, 16), days.slice(16)]).map((group) => (
                      <table key={group[0].date}>
                        <thead>
                          <tr>
                            <th>
                              <div className="spread">
                                <span>User ID</span>
                                <span>Name</span>
                              </div>
                              <div className="summary">
                                <span>Work</span>
                                <span>Overtime</span>
                                <span>Diff OT</span>
                                <span>Leave</span>
                                <span>Short</span>
                              </div>
                            </th>
                            {group.map((d) => (
                              <th key={d.date}>{Number(d.date.slice(-2))}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>
                              <div className="spread">
                                <bdi>{data.number}</bdi>
                                <bdi dir="rtl">{data.name}</bdi>
                              </div>
                              <div className="summary">
                                <span>{totals.totalHours.toFixed(2)}</span>
                                <span>—</span>
                                <span>—</span>
                                <span>{totals.leaveDays}</span>
                                <span>—</span>
                              </div>
                            </td>
                            {group.map((d) => (
                              <td key={d.date} title={d.status ? labels[d.status] : d.date}>
                                <strong>{d.status ? codes[d.status] : ""}</strong>
                                {d.check_in && <time>{clock(d.check_in)}</time>}
                                {d.check_out ? (
                                  <time>
                                    {clock(d.check_out)}
                                    {dateKeyInTimeZone(d.check_out) > d.date ? "⁺¹" : ""}
                                  </time>
                                ) : d.check_in ? (
                                  <small dir="rtl">خروج غير مسجّل</small>
                                ) : null}
                                {d.hours > 0 && <small>{d.hours.toFixed(2)}</small>}
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    ))}
                    <footer dir="rtl">
                      كشف الحضور الشهري · ساعات العمل {totals.totalHours.toFixed(2)} · حضور{" "}
                      {totals.presentDays} · غياب {totals.absentDays} · إجازة {totals.leaveDays} ·
                      غير مكتمل {totals.incompleteDays} · معلّق {days.filter(d => d.status === "pending").length} · (—) غير متاح
                    </footer>
                  </article>
                </div>
              </div>
            )
          ))}
      </DialogContent>
    </Dialog>
  );
}
const systemCss = `
@page{size:A4 landscape;margin:8mm}
#system-paper{background:white;color:#102d43;direction:rtl;font:10pt Arial,sans-serif;print-color-adjust:exact}
#system-paper article{break-inside:avoid;padding:5mm 0;border-bottom:1px dashed #7591a2}
#system-paper header{background:#123752;color:white;border-right:2mm solid #0aa196;display:flex;align-items:center;justify-content:space-between;gap:4mm;padding:3mm;font-weight:bold;overflow-wrap:anywhere}
#system-paper table{table-layout:fixed;border-collapse:collapse;width:100%;margin:3mm 0;font:8pt Arial,sans-serif}
#system-paper th,#system-paper td{border:1px solid #91aab6;padding:1mm 0;text-align:center;color:#102d43;white-space:normal;font:inherit;line-height:1.35;height:8mm;box-sizing:border-box}
#system-paper tr>*:first-child{width:15mm;background:#d8e9ef;font-weight:bold}
#system-paper thead th{background:#166476;color:white;font-weight:bold}
#system-paper thead th:first-child{color:#102d43}
#system-paper tbody tr:first-child td{background:#edf5f8}
#system-paper td[data-alert]{color:#912b24;background:#fff0e9!important;font-weight:bold}
#system-paper footer{font-size:9pt}
@media screen{#system-paper{width:281mm;padding:0 3mm}#system-paper .new-sheet{border-top:4mm solid #ccd8dd}}
@media print{body{margin:0}#system-paper .new-sheet{break-before:page}}
`;
const baghdadTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Baghdad",
  hourCycle: "h23",
});

function SystemPreview({
  period,
  uid,
  canPick,
  ids,
  remove,
}: {
  period: string;
  uid: string;
  canPick: boolean;
  ids: string[];
  remove: (id: string) => void;
}) {
  const [separate, setSeparate] = useState(false);
  const selectedIds = canPick && ids.length ? ids : [""];
  const reports = useQueries({
    queries: selectedIds.map((id) => ({
      queryKey: ["monthly", "personal", uid, period, id, canPick],
      queryFn: () => loadMonth(id, period, canPick),
      retry: false,
    })),
  });
  const ready = reports.every((r) => r.isSuccess && !r.isFetching && r.data);
  function printSystem() {
    const paper = document.getElementById("system-paper");
    if (!ready || !paper) return;
    const page = window.open("", "_blank");
    if (!page) return window.alert("اسمح بالنوافذ المنبثقة للطباعة");
    page.opener = null;
    const style = page.document.createElement("style");
    style.textContent = systemCss;
    page.document.head.append(style);
    page.document.title = "تقرير النظام " + period;
    page.document.body.append(paper.cloneNode(true));
    page.print();
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {reports.map((r, i) => (
          <div key={selectedIds[i]} className="rounded-lg border bg-muted px-2 text-sm">
            {r.isError ? (
              <span role="alert">{r.error.message}</span>
            ) : (
              (r.data?.name ?? "جارٍ التحميل…")
            )}
            {selectedIds[i] && (
              <Button variant="ghost" size="sm" onClick={() => remove(selectedIds[i])}>
                إزالة
              </Button>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {canPick && (
          <label>
            توزيع الكشوف
            <select
              className="mx-2 rounded-lg border bg-background p-2"
              value={Number(separate)}
              onChange={(e) => setSeparate(e.target.value === "1")}
            >
              <option value="0">معًا في الورقة</option>
              <option value="1">كل موظف بورقة</option>
            </select>
          </label>
        )}
        <Button disabled={!ready} onClick={printSystem}>
          طباعة A4 أفقي
        </Button>
      </div>
      {ready && (
        <div className="min-w-0 overflow-auto rounded-xl border">
          <style>{systemCss}</style>
          <div id="system-paper" lang="ar">
            {reports.map(({ data }, i) => {
              if (!data) return null;
              const days = buildAttendanceDays(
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
              );
              return (
                <article
                  key={selectedIds[i]}
                  className={i && (separate || i % 2 === 0) ? "new-sheet" : ""}
                >
                  <header>
                    <span>كشف الحضور الشهري · تقرير النظام</span>
                    <bdi>{data.name}</bdi>
                    <span>
                      الرقم الوظيفي <bdi>{data.number}</bdi>
                    </span>
                    <bdi>{period}</bdi>
                  </header>
                  <table>
                    <thead>
                      <tr>
                        <th>اليوم</th>
                        {days.map((d) => (
                          <th key={d.date}>{d.date.slice(-2)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th>الحالة</th>
                        {days.map((d) => (
                          <td
                            key={d.date}
                            data-alert={
                              ["absent", "incomplete", "rejected"].includes(d.status ?? "") ||
                              undefined
                            }
                          >
                            {d.status ? labels[d.status] : "—"}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th>الدخول</th>
                        {days.map((d) => (
                          <td key={d.date} dir="ltr">
                            {d.check_in ? baghdadTime.format(new Date(d.check_in)) : "—"}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th>الخروج</th>
                        {days.map((d) => (
                          <td key={d.date} dir="ltr">
                            {d.check_out ? (
                              <>
                                {baghdadTime.format(new Date(d.check_out))}
                                {dateKeyInTimeZone(d.check_out) > d.date && <div>+1</div>}
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                  <footer>
                    توقيت بغداد · <bdi dir="ltr">+1</bdi> خروج في اليوم التالي · (—) غير مسجّل
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
