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
  present: "",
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
#personal-paper tr{break-inside:avoid}
#personal-paper tbody td{border-block:1px dashed #999}
#personal-paper tbody tr:last-child td{border-bottom:1px solid #333}
#personal-paper .identity{display:grid;grid-template-columns:30% 1fr;align-items:center;gap:.4cqw;font-size:1cqw}
#personal-paper td:not(:first-child){padding:.22cqw .12cqw}
#personal-paper time{display:block;font:normal .52cqw/1.65 Arial;white-space:nowrap;text-align:center;font-variant-numeric:tabular-nums}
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
  device_id: string | null;
  position: string | null;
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
  const [search, setSearch] = useState("");
  const [landscape, setLandscape] = useState(true);
  const canPick = isHR || roles.includes("accountant");
  const lookup = useDirectorySearch(search);
  const options = useQuery({
    queryKey: ["personal-picker", user?.id, lookup.term],
    enabled: open && canPick && lookup.valid && !lookup.waiting,
    queryFn: async () => {
      let q = supabase.from("employees").select("id,full_name,attendance_device_id");
      for (const part of lookup.term.split(" "))
        q = q.or(`full_name.ilike.%${part}%,attendance_device_id.ilike.%${part}%`);
      const { data, error } = await q.order("full_name").limit(20);
      if (error) throw error;
      return data;
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        onClick={() => {
          setSystem(false);
          setIds(canPick && employeeId ? [employeeId] : []);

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
              إضافة موظف
              <Input
                placeholder="الاسم أو معرّف البصمة"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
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
                            setIds((prev) => (prev.includes(e.id) ? prev : [...prev, e.id]));
                            setSearch("");
                          }}
                        >
                          {e.full_name} · {e.attendance_device_id ?? "—"}
                        </Button>
                      ))
                    : "لا توجد نتائج"}
          </div>
        )}
        {open && user && !permissionsLoading && period && (
          <ReportPreview
            system={system}
            landscape={landscape}
            period={period}
            uid={user.id}
            canPick={canPick}
            ids={canPick ? ids : []}
            remove={(id) => setIds((prev) => prev.filter((x) => x !== id))}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
const systemCss = `
@page{size:A4 landscape;margin:8mm}
#system-paper{background:white;color:#102d43;direction:rtl;font:10pt Arial,sans-serif;print-color-adjust:exact}
#system-paper article{break-inside:avoid;padding:5mm 0;border-bottom:1px dashed #7591a2}
#system-paper header{background:#123752;color:white;border-right:2mm solid #0aa196;display:flex;align-items:center;justify-content:space-between;gap:4mm;padding:3mm;font-weight:bold;overflow-wrap:anywhere}
#system-paper table{table-layout:fixed;border-collapse:collapse;width:100%;margin:3mm 0;font:7.5pt Arial,sans-serif}
#system-paper th,#system-paper td{border:1px solid #91aab6;padding:1mm 0;text-align:center;color:#102d43;white-space:normal;font:inherit;line-height:1.35;height:8mm;box-sizing:border-box}
#system-paper tr>*:first-child{width:15mm;background:#d8e9ef;font-weight:bold}
#system-paper thead th{background:#166476;color:white;font-weight:bold}
#system-paper thead th:first-child{color:#102d43}
#system-paper tbody tr:first-child td{background:#edf5f8}
#system-paper tbody tr:first-child td{font-size:7pt;letter-spacing:-.1pt}
#system-paper footer{font-size:9pt}
@media screen{#system-paper{width:281mm;padding:0 3mm}#system-paper .new-sheet{border-top:4mm solid #ccd8dd}}
@media print{body{margin:0}#system-paper .new-sheet{break-before:page}}
`;
const weekday = new Intl.DateTimeFormat("ar-IQ", { weekday: "long", timeZone: "Asia/Baghdad" });
function time12(value: string) {
  const [time, part] = clock(value).split(/\s+/);
  return (
    <>
      {time}
      <br />
      {part === "AM" ? "ص" : "م"}
    </>
  );
}
function monthDays(period: string, data: Report) {
  return buildAttendanceDays(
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
}
function PunchSheet({
  records,
  period,
  landscape,
}: {
  records: Report[];
  period: string;
  landscape: boolean;
}) {
  const dates = monthDates(period);
  const rows = records.map((data) => ({ data, days: monthDays(period, data) }));
  return (
    <div dir="ltr" className="bg-white p-4" style={{ minWidth: landscape ? 1050 : 720 }}>
      <article id="personal-paper" className={landscape ? "" : "vertical"} lang="ar">
        <header>
          <div>
            <h2>Attendance Sheet</h2>
            {displayDate(dates[0])} - {displayDate(dates[dates.length - 1])}
          </div>
          <img src={reportLogo} alt="AL-KARRAR" />
          <aside>
            <i>A4</i>
          </aside>
        </header>
        <div className="legend end">
          <span>R = Restday</span>
          <span>O = Offday</span>
          <span>H = Holiday</span>
        </div>
        <div className="legend">
          <span>L = إجازة</span>
          <span>! = غير مكتمل</span>
          <span>P = معلّق</span>
          <span>× = غير معتمد</span>
        </div>
        <div className="legend">
          <span>AB = Absent</span>
        </div>

        {(landscape ? [0] : [0, 16]).map((start) => (
          <table key={start}>
            <thead>
              <tr>
                <th>
                  <div className="identity">
                    <span>User ID</span>
                    <span>Name</span>
                  </div>
                </th>
                {dates.slice(start, landscape ? undefined : start + 16).map((date) => (
                  <th key={date}>{Number(date.slice(-2))}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ data, days }, i) => (
                <tr key={i}>
                  <td>
                    <div className="identity">
                      <bdi>{data.device_id || "—"}</bdi>
                      <bdi>{data.name}</bdi>
                    </div>
                  </td>
                  {days.slice(start, landscape ? undefined : start + 16).map((d) => (
                    <td key={d.date} title={d.status ? labels[d.status] : d.date}>
                      {d.status && codes[d.status] && <strong>{codes[d.status]}</strong>}
                      {d.check_in && <time>{clock(d.check_in)}</time>}
                      {d.check_out ? (
                        <>
                          <time>{clock(d.check_out)}</time>
                          {dateKeyInTimeZone(d.check_out) > d.date && <small>+1</small>}
                        </>
                      ) : d.check_in ? (
                        <small dir="rtl">خروج غير مسجّل</small>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </article>
    </div>
  );
}

function ReportPreview({
  system,
  landscape,
  period,
  uid,
  canPick,
  ids,
  remove,
}: {
  system: boolean;
  landscape: boolean;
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
      queryKey: ["monthly", "personal-print", uid, period, id, canPick],
      queryFn: () => loadMonth(id, period, canPick),
      retry: false,
    })),
  });
  const ready = reports.every((r) => r.isSuccess && !r.isFetching && r.data);
  const css = system
    ? systemCss
    : `@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:7mm}body{margin:0}${sheetCss}`;
  async function printPreview() {
    const paper = document.getElementById(system ? "system-paper" : "personal-paper");
    if (!ready || !paper) return;
    const page = window.open("", "_blank");
    if (!page) return window.alert("اسمح بالنوافذ المنبثقة للطباعة");
    page.opener = null;
    const style = page.document.createElement("style");
    style.textContent = css;
    page.document.head.append(style);
    page.document.title = (system ? "تقرير النظام " : "تقرير البصمة ") + period;
    page.document.body.append(paper.cloneNode(true));
    await page.document.images[0]?.decode().catch(() => undefined);
    if (!page.closed) page.print();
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
        {system && canPick && (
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
        <Button disabled={!ready} onClick={printPreview}>
          طباعة A4 {system || landscape ? "أفقي" : "عمودي"}
        </Button>
      </div>
      {ready && (
        <div className="min-w-0 overflow-auto rounded-xl border">
          <style>{css}</style>
          {!system ? (
            <PunchSheet
              records={reports.map((r) => r.data!)}
              period={period}
              landscape={landscape}
            />
          ) : (
            <div id="system-paper" lang="ar">
              {reports.map(({ data }, i) => {
                if (!data) return null;
                const days = monthDays(period, data);
                const totals = summarizeDays(days);
                return (
                  <article
                    key={selectedIds[i]}
                    className={i && (separate || i % 2 === 0) ? "new-sheet" : ""}
                  >
                    <header>
                      <bdi>{data.name}</bdi>
                      <bdi>{data.position || "—"}</bdi>
                      <span>
                        معرّف البصمة <bdi>{data.device_id || "—"}</bdi>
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
                          <th>الأسبوع</th>
                          {days.map((d) => (
                            <td key={d.date}>{weekday.format(new Date(d.date + "T12:00:00Z"))}</td>
                          ))}
                        </tr>
                        <tr>
                          <th>الدخول</th>
                          {days.map((d) => (
                            <td key={d.date} dir="ltr">
                              {d.check_in ? time12(d.check_in) : "—"}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th>الخروج</th>
                          {days.map((d) => (
                            <td key={d.date} dir="ltr">
                              {d.check_out ? (
                                <>
                                  {time12(d.check_out)}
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
                      الحضور {totals.presentDays} · الغياب {totals.absentDays} ·{" "}
                      <bdi dir="ltr">+1</bdi> خروج في اليوم التالي · (—) غير مسجّل
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
