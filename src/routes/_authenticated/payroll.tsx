import {OfficialLetters} from "@/components/OfficialLetters";
import { sanitizeSpreadsheetRows } from "@/lib/spreadsheet-export";
import { direction, displayLocale, language, ui } from "@/lib/ui-language";
import { payrollSlipReportsDb, type PayrollSlipRow } from "@/lib/payroll-slip-reports-client";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { formatErrorMessage } from "@/lib/error-message";
import { requireFinanceRouteAccess } from "@/lib/finance-route-access";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from "@/components/ui/pagination";
import { AlertTriangle, Banknote, ClipboardCheck, Download, Eye, Printer, RefreshCw, Search, Truck } from "lucide-react";
import { toast } from "sonner";
import { printReport, escapeHtml } from "@/lib/report-print";
import { amountInArabicIqd } from "@/lib/arabic-currency";
import { COMPANY_TIME_ZONE, currentMonthInBaghdad, monthInstantRangeInBaghdad, todayInBaghdad } from "@/lib/date-time";
import { resolvePayrollWage, allocateAdvanceInstallments } from "@/lib/payroll-wage-resolution";
import {
  type AttendanceDailyOvertime,
  buildAttendanceDays,
  calculatePayroll,
  loadAllRows,
  monthDates,
  payrollAttendancePenalties,
  roundMoney,
  summarizeDays,
  type WeeklyShiftSchedule,
} from "@/lib/monthly-report";

export const Route = createFileRoute("/_authenticated/payroll")({
  head: () => ({ meta: [{ title: ui("الرواتب") }] }),
  beforeLoad: requireFinanceRouteAccess,
  component: PayrollPage,
});

type Employee = {
  id: string;
  employee_no: string;
  full_name: string;
  base_salary: number | null;
  pay_type: string | null;
  position: string | null;
  salary_type: string | null;
  contract_type: string | null;
  bank_name: string | null;
  bank_account: string | null;
  iban: string | null;
  sites: { name: string } | null;
  departments: { name: string } | null;
  wage_rates: {
    title: string | null;
    monthly_rate: number | null;
    daily_rate: number | null;
    overtime_hour_rate: number | null;
    currency: string;
  } | null;
  shifts: { end_time: string | null; grace_minutes: number | null } | null;
};
type Addition = { letter_id?: string; employee_id: string; amount: number; kind: string };
type Penalty = {
  id: string;
  employee_id: string | null;
  deduction_amount: number;
  penalty_date: string;
  penalty_type: string;
  notes: string | null;
};
type AttendanceLog = { employee_no: string; verify_time: string; status: number | null; source: string | null; self_event_type: string | null };
type ApprovedLeaveCalendarDay = { employee_id: string; work_date: string; leave_end_date: string | null; is_paid: boolean; count_non_working_days: boolean | null; status: string };
type AttendanceOverride = {
  employee_id: string;
  work_date: string;
  status: "present" | "absent" | "leave" | "holiday" | "rest";
  notes: string | null;
  overtime_hours: number | null;
  is_paid?: boolean;
};
type Vehicle = {
  id: string;
  vehicle_no: string;
  name: string;
  vehicle_class: "light" | "heavy";
  daily_rate: number;
  currency: string;
  is_active: boolean;
};
type VehicleOperation = { vehicle_id: string; operating_days: number };
type Machinery = { id: string; code: string; asset_number: string | null; name: string; category: string | null; status: string; daily_rent: number | null };
type MachineryOperation = { machinery_id: string; operating_days: number; operating_dates: string[] };

type PayrollAuditFlag = {
  id: string;
  anomaly_type: string;
  severity: string;
  entity_name: string | null;
  details: { work_date?: string; overtime_hours?: number };
};

const money = (value: number) =>
  `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${ui("د.ع")}`;

function buildPayrollSlipHtml(row: PayrollSlipRow, month: string) {
  const deductionRows = row.penalties
    .filter((penalty) => Number(penalty.deduction_amount) > 0)
    .map((penalty) => `<tr><td>${escapeHtml(penalty.notes || "استقطاع")}</td><td class="amount">−${money(Number(penalty.deduction_amount))}</td></tr>`)
    .join("");
  return `<!doctype html><html lang="${language()}" dir="${direction()}"><head><meta charset="utf-8"><title>${ui("قصاصة راتب — ")}${escapeHtml(row.employee.full_name)}</title><style>
    @page{size:100mm 150mm;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;width:100mm;height:150mm;font-family:Arial,Tahoma,sans-serif;color:#17202a;background:#fff}body{direction:rtl;-webkit-print-color-adjust:exact;print-color-adjust:exact}.slip{width:100mm;height:150mm;padding:5mm;overflow:hidden;border:1px solid #dce5eb;display:flex;flex-direction:column}.hero{height:25mm;flex:none;border-radius:3mm;padding:3mm 4mm;background:linear-gradient(120deg,#07858a,#144b67);color:#fff;display:flex;align-items:center;justify-content:space-between}.hero-label{font-size:8pt}.hero-amount{font-size:18pt;font-weight:700;direction:ltr;text-align:start;margin-top:1mm}.hero-month{text-align:left;font-size:8pt;align-self:flex-end;padding-bottom:1mm}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:1.5mm;margin-top:2mm}.stat{height:16mm;background:#f0f6f6;border-radius:2mm;padding:2mm;text-align:start}.stat span{display:block;color:#718096;font-size:7pt}.stat b{display:block;font-size:9pt;margin-top:1mm;white-space:nowrap}.identity{height:28mm;flex:none;display:grid;grid-template-columns:1fr 1fr;gap:1.5mm;margin-top:3mm;padding:2.5mm;border:1px solid #e0e7ed;border-radius:2mm}.identity span{display:block;color:#718096;font-size:7pt}.identity b{display:block;font-size:8pt;margin-top:.5mm;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.heading{height:9mm;flex:none;display:flex;align-items:center;justify-content:space-between;margin-top:3mm;padding:0 2mm;background:#f0f2f4;font-weight:bold;font-size:8pt}.table-wrap{flex:1;min-height:0;overflow:hidden}.slip table{width:100%;border-collapse:collapse;font-size:7.5pt}.slip td{height:8mm;padding:1.5mm 2mm;border-bottom:1px solid #e6eaee}.amount{direction:ltr;text-align:left;font-weight:bold;white-space:nowrap}.net{height:13mm;flex:none;margin-top:2mm;background:#edf5f4;border-radius:2mm;padding:2mm 3mm;display:flex;align-items:center;justify-content:space-between;font-weight:bold;font-size:8pt}.net b{font-size:12pt;direction:ltr}.footer{height:7mm;flex:none;margin-top:2mm;padding-top:1.5mm;border-top:1px solid #e6eaee;color:#758195;display:flex;justify-content:space-between;font-size:6.5pt}.screen-print{display:none}@media screen{body{width:100mm;height:150mm;margin:0}.slip{box-shadow:0 2px 18px #2030402b}.screen-print{display:block;position:fixed;top:5px;right:calc(50% - 50mm);transform:translateY(-100%);background:#173d58;color:#fff;border:0;border-radius:5px;padding:7px 12px;cursor:pointer;font-size:13px}}@media print{.screen-print{display:none}}
    </style></head><body><main class="slip"><section class="hero"><div><div class="hero-label">${ui("صافي الراتب")}</div><div class="hero-amount">${money(row.total)}</div></div><div class="hero-month">${ui("د.ع")}<br>${escapeHtml(month)}</div></section><section class="stats"><div class="stat"><span>${ui("الأساسي")}</span><b>${money(row.payroll.basePay)}</b></div><div class="stat"><span>${ui("الإضافي")}</span><b>${money(row.payroll.overtimePay + row.additions)}</b></div><div class="stat"><span>${ui("الاستقطاع")}</span><b>${money(row.deductions)}</b></div></section><section class="identity"><div><span>${ui("الموظف")}</span><b>${escapeHtml(row.employee.full_name)}</b></div><div><span>${ui("الرقم")}</span><b>${escapeHtml(row.employee.employee_no)}</b></div><div><span>${ui("القسم")}</span><b>${escapeHtml(row.employee.departments?.name || "—")}</b></div><div><span>${ui("أيام العمل")}</span><b>${row.summary.presentDays} يوم</b></div></section><div class="heading"><span>${ui("تفاصيل الراتب")}</span><span>${ui("د.ع")}</span></div><div class="table-wrap"><table><tbody><tr><td>${ui("الراتب الأساسي")}</td><td class="amount">${money(row.payroll.basePay)}</td></tr><tr><td>${ui("بدل الساعات الإضافية (")}${roundMoney(row.payroll.overtimeHours)} ساعة)</td><td class="amount">${money(row.payroll.overtimePay)}</td></tr><tr><td>${ui("الإضافات والمكافآت")}</td><td class="amount">${money(row.additions)}</td></tr>${deductionRows}<tr><td>${ui("إجمالي الاستقطاعات")}</td><td class="amount">−${money(row.deductions)}</td></tr>${row.advanceDeduction!=null?"<tr><td>قسط السلفة</td><td>−"+money(row.advanceDeduction)+"</td></tr>":""}</tbody></table></div><section class="net"><span>${ui("صافي الراتب")}</span><b>${money(row.total)}</b></section><footer class="footer"><span>${ui("صادرة إلكترونيًا من نظام الموارد البشرية")}</span><span>${ui("١ من ١")}</span></footer></main></body></html>`;
}

function PayrollSlipPreview({ row, month }: { row: PayrollSlipRow; month: string }) {
  const deductions = row.penalties
    .filter((penalty) => Number(penalty.deduction_amount) > 0)
    .map((penalty) => ({ label: penalty.notes || "استقطاع", amount: Number(penalty.deduction_amount) }));
  return (
    <article className="mx-auto flex aspect-[2/3] w-full max-w-[100mm] flex-col overflow-hidden border border-slate-200 bg-white p-[5%] text-slate-900 shadow-md">
      <header className="flex h-[17%] shrink-0 items-center justify-between rounded-lg bg-gradient-to-l from-teal-700 to-cyan-700 px-[5%] text-white">
        <div><span className="block text-xs">{ui("صافي الراتب")}</span><b className="mt-1 block text-xl" dir="ltr">{money(row.total)}</b></div>
        <div className="text-left text-xs">{ui("د.ع")}<br />{month}</div>
      </header>
      <section className="mt-[3%] grid shrink-0 grid-cols-3 gap-2 text-right text-xs">
        <div className="rounded bg-slate-50 p-2"><span className="text-slate-500">{ui("الأساسي")}</span><b className="mt-1 block">{money(row.payroll.basePay)}</b></div>
        <div className="rounded bg-slate-50 p-2"><span className="text-slate-500">{ui("الإضافي")}</span><b className="mt-1 block">{money(row.payroll.overtimePay + row.additions)}</b></div>
        <div className="rounded bg-slate-50 p-2"><span className="text-slate-500">{ui("الاستقطاع")}</span><b className="mt-1 block">{money(row.deductions)}</b></div>
      </section>
      <section className="mt-[3%] grid shrink-0 grid-cols-2 gap-x-4 gap-y-2 rounded border border-slate-200 p-[4%] text-xs">
        <div><span className="text-slate-500">{ui("الموظف")}</span><b className="block">{row.employee.full_name}</b></div>
        <div><span className="text-slate-500">{ui("الرقم")}</span><b className="block">{row.employee.employee_no}</b></div>
        <div><span className="text-slate-500">{ui("القسم")}</span><b className="block">{row.employee.departments?.name || "—"}</b></div>
        <div><span className="text-slate-500">{ui("أيام العمل")}</span><b className="block">{row.summary.presentDays}{ui(" يوم")}</b></div>
      </section>
      <div className="mt-[3%] flex shrink-0 justify-between bg-slate-100 px-3 py-2 text-xs font-semibold"><span>{ui("تفاصيل الراتب")}</span><span>{ui("د.ع")}</span></div>
      <div className="min-h-0 flex-1 overflow-auto text-xs">
        <div className="flex justify-between border-b border-slate-100 py-2"><span>{ui("الراتب الأساسي")}</span><b>{money(row.payroll.basePay)}</b></div>
        <div className="flex justify-between border-b border-slate-100 py-2"><span>{ui("الساعات الإضافية (")}{roundMoney(row.payroll.overtimeHours)}{ui(" ساعة)")}</span><b>{money(row.payroll.overtimePay)}</b></div>
        <div className="flex justify-between border-b border-slate-100 py-2"><span>{ui("الإضافات والمكافآت")}</span><b>{money(row.additions)}</b></div>
        {row.letters?.map(a=><a key={a.letter_id} className="block text-xs underline text-primary" href={"/official-letters#"+a.letter_id}>{a.kind==="bonus"?"مكافأة معتمدة":a.kind==="difference"?"فرق راتب":"مستحق"} · {money(a.amount)} · عرض المستند</a>)}
        {row.advanceDeduction!=null&&<div className="flex justify-between py-2"><span>قسط السلفة</span><b>−{money(row.advanceDeduction)}</b></div>}
        {deductions.map((item, index) => <div key={`${item.label}-${index}`} className="flex justify-between border-b border-slate-100 py-2"><span>{ui(item.label)}</span><b>−{money(item.amount)}</b></div>)}
        <div className="flex justify-between border-b border-slate-100 py-2"><span>{ui("إجمالي الاستقطاعات")}</span><b>−{money(row.deductions)}</b></div>
      </div>
      <footer className="mt-[3%] flex shrink-0 justify-between rounded bg-teal-50 px-3 py-2 text-sm font-semibold"><span>{ui("صافي الراتب")}</span><b>{money(row.total)}</b></footer>
      <div className="mt-2 shrink-0 border-t pt-2 text-[10px] text-slate-500">{ui("صادرة إلكترونيًا من نظام الموارد البشرية")}</div>
    </article>
  );
}

async function readPayroll(month: string, includeAssets = true) {
  const next = new Date(`${month}-01T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const nextMonth = next.toISOString().slice(0, 10);
  const attendanceRange = monthInstantRangeInBaghdad(month);
  const payroll = supabase;
  const employeeQuery = payroll.rpc("payroll_employee_directory")
    .order("employee_no")
    .order("id");
  const employees = await loadAllRows((from, to) => employeeQuery.range(from, to)) as Employee[];
  const [additions, penalties, logs, overrides, weeklySchedules, storedOvertime, vehicles, vehicleOperations, leaveCalendar] =
    await Promise.all([
      loadAllRows(async(from,to)=>{
        const read=(cols:string)=>(supabase as any).from("salary_additions").select(cols).eq("month",month+"-01").order("id").range(from,to)
        const result=await read("employee_id,amount,kind,letter_id")
        return result.error?.code==="42703"?read("employee_id,amount,kind"):result
      }),
      loadAllRows((from, to) =>
        supabase
          .from("employee_penalties")
          .select("id, employee_id, deduction_amount, penalty_date, penalty_type, notes")
          .gte("penalty_date", `${month}-01`)
          .lt("penalty_date", nextMonth)
          .order("id")
          .range(from, to),
      ),
      loadAllRows<AttendanceLog>(async (from, to) => {
        const result = await (payroll as import("@supabase/supabase-js").SupabaseClient)
          .rpc("reviewed_payroll_logs", { p_start: attendanceRange.start, p_end: attendanceRange.end })
          .select("id, employee_no, verify_time, status, source, self_event_type, work_day, review_state")
          .order("verify_time").order("id").range(from, to);
        if (!result.error && !Array.isArray(result.data)) throw new Error("تعذر تحميل حركات المسير");
        return { data: result.data as AttendanceLog[] | null, error: result.error };
      }),
      loadAllRows((from, to) =>
        payroll.rpc("payroll_read_days", {p_start:`${month}-01`,p_end:nextMonth})
          .select("employee_id, work_date, status, notes, overtime_hours")
          .gte("work_date", `${month}-01`)
          .lt("work_date", nextMonth)
          .order("employee_id")
          .order("work_date")
          .range(from, to),
      ),
      loadAllRows((from, to) =>
        payroll.rpc("payroll_read_schedules", {p_start:`${month}-01`,p_end:nextMonth})
          .select("employee_id, weekday, start_time, end_time, grace_minutes, effective_from, effective_until")
          .lt("effective_from", nextMonth)
          .or(`effective_until.is.null,effective_until.gte.${month}-01`)
          .order("effective_from", { ascending: false })
          .range(from, to),
      ),
      loadAllRows((from, to) =>
        payroll.rpc("payroll_read_overtime", {p_start:`${month}-01`,p_end:nextMonth})
          .select("employee_id, work_date, overtime_hours")
          .gte("work_date", `${month}-01`)
          .lt("work_date", nextMonth)
          .order("employee_id")
          .order("work_date")
          .range(from, to),
      ),
      includeAssets ? loadAllRows((from, to) =>
        payroll.rpc("payroll_read_vehicles")
          .select("id, vehicle_no, name, vehicle_class, daily_rate, currency, is_active")
          .eq("is_active", true)
          .order("vehicle_no")
          .range(from, to),
      ) : [],
      includeAssets ? loadAllRows((from, to) =>
        payroll.rpc("payroll_read_vehicle_ops", {p_start:`${month}-01`})
          .select("vehicle_id, operating_days")
          .eq("month", `${month}-01`)
          .order("vehicle_id")
          .range(from, to),
      ) : [],
      loadAllRows((from, to) =>
        supabase
          .from("forms")
          .select("employee_id, work_date, leave_end_date, status, leave_type_id")
          .eq("kind", "leave")
          .in("status", ["pending_execution", "executed"])
          .lt("work_date", nextMonth)
          .gte("leave_end_date", `${month}-01`)
          .range(from, to),
      ),
    ]);
  const [machineryData, machineryOperationsData, wageRates, leaveTypes] = await Promise.all([
    includeAssets ? loadAllRows((from, to) => payroll.rpc("payroll_read_machinery")
      .select("id, code, asset_number, name, category, status, daily_rent")
      .eq("status", "active").order("code").range(from, to)) : [],
    includeAssets ? loadAllRows((from, to) => payroll.rpc("payroll_read_machinery_ops",{p_start:`${month}-01`})
      .select("machinery_id, operating_days, operating_dates")
      .eq("month", `${month}-01`).order("machinery_id").range(from, to)) : [],
    loadAllRows((from,to)=>supabase.from("wage_rates").select("id,title,monthly_rate,daily_rate,overtime_hour_rate,currency").order("id").range(from,to)),
    loadAllRows<{id:string;is_paid:boolean;count_non_working_days:boolean}>((from,to)=>payroll.rpc("payroll_read_leave_types").order("id").range(from,to)),
  ]);
  const [{ data: runData, error: runError }, { data: advanceData }] = await Promise.all([
    (supabase as any).from("payroll_runs").select("*").eq("month", `${month}-01`).maybeSingle(),
    loadAllRows((from,to)=>(supabase as any).from("employee_advance_installments").select("id,advance_id,amount,deducted_amount,employee_advances!inner(employee_id,status)").eq("month",`${month}-01`).eq("status","scheduled").eq("employee_advances.status","active").order("id").range(from,to)).then(data=>({data,error:null})),
  ]);
  if (runError) throw new Error(runError.message);

  const payrollLines = runData ? await loadAllRows((from,to)=>(supabase as any).from("payroll_run_lines").select("employee_id,base_amount,overtime_hours,overtime_amount,additions_amount,deductions_amount,advance_deduction,net_amount,calculation_snapshot").eq("payroll_run_id",runData.id).order("id").range(from,to)) : [];
  const approvedLeaveDays: AttendanceOverride[] = (leaveCalendar as any[]).flatMap((form) => {
    const leaveType = leaveTypes.find(type=>type.id===form.leave_type_id);
    const end = form.leave_end_date || form.work_date;
    const dates: AttendanceOverride[] = [];
    for (let date = new Date(`${form.work_date}T00:00:00Z`); date <= new Date(`${end}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 1)) {
      const workDate = date.toISOString().slice(0, 10);
      if (workDate < `${month}-01` || workDate >= nextMonth) continue;
      if (!leaveType?.count_non_working_days && [0, 5].includes(date.getUTCDay())) continue;
      dates.push({ employee_id: form.employee_id, work_date: workDate, status: "leave", notes: `إجازة ${leaveType?.is_paid ? "مدفوعة" : "بدون راتب"}`, overtime_hours: 0, is_paid: Boolean(leaveType?.is_paid) });
    }
    return dates;
  });
  return {
    employees,
    wageRates,
    employeeCount: employees.length,
    additions: additions as Addition[],
    penalties: penalties as Penalty[],
    logs: logs as AttendanceLog[],
    overrides: [...(overrides as AttendanceOverride[]), ...approvedLeaveDays],
    weeklySchedules: weeklySchedules as WeeklyShiftSchedule[],
    storedOvertime: storedOvertime as AttendanceDailyOvertime[],
    vehicles: vehicles as Vehicle[],
    vehicleOperations: vehicleOperations as VehicleOperation[],
    machinery: machineryData as Machinery[],
    machineryOperations: machineryOperationsData as MachineryOperation[],
    payrollRun: runData,
    payrollLines: payrollLines ?? [],
    advanceInstallments: (advanceData ?? []) as Array<{ id: string; amount: number; deducted_amount:number; employee_advances: { employee_id: string; status: string } | Array<{ employee_id: string; status: string }> }>,
  };
}

type PayrollData = Awaited<ReturnType<typeof readPayroll>>;

function groupPayrollInputs(data: PayrollData | undefined) {
  const groupBy = <T,>(items: T[], key: (item: T) => string) => {
    const groups = new Map<string, T[]>();
    for (const item of items) {
      const groupKey = key(item);
      const group = groups.get(groupKey);
      if (group) group.push(item);
      else groups.set(groupKey, [item]);
    }
    return groups;
  };
  return {
    logs: groupBy(data?.logs ?? [], (item) => item.employee_no),
    overrides: groupBy(data?.overrides ?? [], (item) => item.employee_id),
    schedules: groupBy(data?.weeklySchedules ?? [], (item) => item.employee_id),
    overtime: groupBy(data?.storedOvertime ?? [], (item) => item.employee_id),
    additions: groupBy(data?.additions ?? [], (item) => item.employee_id),
    penalties: groupBy(data?.penalties ?? [], (item) => item.employee_id ?? ""),
    advances: groupBy(data?.advanceInstallments ?? [], (item) => {
      const advance = Array.isArray(item.employee_advances) ? item.employee_advances[0] : item.employee_advances;
      return advance?.employee_id ?? "";
    }),
  };
}

function calculatePayrollRows(data: PayrollData | undefined, month: string) {
  const dataByEmployee = groupPayrollInputs(data);
  return (data?.employees ?? []).map((employee) => {
    const wage = resolvePayrollWage(employee,data?.wageRates ?? []);
    const payType = wage.payType;
    const days = buildAttendanceDays(
      monthDates(month),
      dataByEmployee.logs.get(employee.employee_no) ?? [],
      dataByEmployee.overrides.get(employee.id) ?? [],
      employee.shifts?.end_time,
      todayInBaghdad(),
      payType,
      employee.shifts?.grace_minutes ?? 0,
      dataByEmployee.schedules.get(employee.id) ?? [],
      dataByEmployee.overtime.get(employee.id) ?? [],
    );
    const summary = summarizeDays(days);
    const {monthlySalary,dailyRate,overtimeHourlyRate} = wage;
    const additions = (dataByEmployee.additions.get(employee.id) ?? [])
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const employeePenalties = payrollAttendancePenalties(
      dataByEmployee.penalties.get(employee.id) ?? [],
      payType,
      dataByEmployee.overrides.get(employee.id) ?? [],
    );
    const deductions = employeePenalties
      .reduce((sum, item) => sum + Number(item.deduction_amount || 0), 0);
    const payroll = calculatePayroll({
      payType,
      monthlySalary,
      dailyRate,
      daysInMonth: days.length,
      summary,
      holidayDays: days.filter((day) => day.status === "holiday").length,
      overtimeHourlyRate,
      additions,
      deductions,
    });
    const advanceInstallments = dataByEmployee.advances.get(employee.id) ?? [];
    const advanceAllocations=allocateAdvanceInstallments(payroll.netPay,advanceInstallments);
    const advanceDeduction=roundMoney(advanceAllocations.reduce((sum,item)=>sum+item.amount,0));
    const total=roundMoney(Math.max(0,payroll.netPay-advanceDeduction));
    return { letters:(dataByEmployee.additions.get(employee.id)??[]).filter(a=>a.letter_id),employee,payType,wage,payroll,summary,additions,deductions,penalties:employeePenalties,advanceDeduction,advanceInstallments,advanceAllocations,total };

  });
}

function resolvePayrollRows(data: PayrollData | undefined, recalculatedRows: ReturnType<typeof calculatePayrollRows>) {
  if (!["approved", "paid"].includes(data?.payrollRun?.status ?? ""))
    return recalculatedRows;
  const savedLines = new Map(
    (data?.payrollLines ?? []).map((line: any) => [line.employee_id, line]),
  );
  return recalculatedRows.map((row) => {
    const saved = savedLines.get(row.employee.id) as any;
    if (!saved)
      return {
        ...row,
        payroll: {
          ...row.payroll,
          basePay: 0,
          overtimePay: 0,
          overtimeHours: 0,
          grossPay: 0,
          netPay: 0,
        },
        additions: 0,
        deductions: 0,
        total: 0,
        advanceDeduction: 0,
      };
    return {
      ...row,
      payroll: {
        ...row.payroll,
        basePay: Number(saved.base_amount),
        overtimeHours: Number(saved.overtime_hours),
        overtimePay: Number(saved.overtime_amount),
        grossPay: roundMoney(Number(saved.base_amount) + Number(saved.overtime_amount)),
        netPay: Number(saved.net_amount) + Number(saved.advance_deduction),
      },
      summary: saved.calculation_snapshot?.summary ?? row.summary,
      additions: Number(saved.additions_amount),
      deductions: Number(saved.deductions_amount),
      advanceDeduction: Number(saved.advance_deduction),
      total: Number(saved.net_amount),
    };
  });
}

function PayrollPage() {
  const { financeUserId, canManageAdvances: canManageSlips } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const [previewRow, setPreviewRow] = useState<{ row: PayrollSlipRow; month: string } | null>(null);
  const [recalculationSearch,setRecalculationSearch] = useState("");
  const [recalculateOpen, setRecalculateOpen] = useState(false);
  const [month, setMonth] = useState(currentMonthInBaghdad);
  const [auditedMonth, setAuditedMonth] = useState<string | null>(null);
  const [auditFlags, setAuditFlags] = useState<PayrollAuditFlag[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [activeTab, setActiveTab] = useState("slips");
  const [slipPage, setSlipPage] = useState(0);
  const [slipSearch, setSlipSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ revision: string; month: string } | null>(null);
  const slipLookup = useDirectorySearch(slipSearch);
  const slipPageSize = 20;
  const slipQueryKey = ["payroll-slip-reports", financeUserId];
  const savedSlips = useQuery({
    queryKey: [...slipQueryKey, slipPage, slipLookup.term],
    enabled: activeTab === "slips" && !slipLookup.waiting,
    queryFn: async ({ signal }) => {
      const { data, error } = await payrollSlipReportsDb.rpc("read_latest_payroll_slips", {
        p_page: slipPage, p_search: slipLookup.term,
      }).abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const slipsSchemaUnavailable =
    !!savedSlips.error && "code" in savedSlips.error && savedSlips.error.code === "PGRST202";
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const pageSize = 20;
  const query = useQuery({
    queryKey: ["payroll", month],
    staleTime: 60_000,
    enabled: activeTab !== "slips" && activeTab !== "letters",
    queryFn: () => readPayroll(month),
  });
  const activePayroll = activeTab === "slips" ? undefined : query.data;
  const recalculatedRows = useMemo(() => calculatePayrollRows(activePayroll, month), [activePayroll, month]);
  const rows = useMemo(() => resolvePayrollRows(activePayroll, recalculatedRows), [activePayroll, recalculatedRows]);
  const filteredRows = search.trim()
    ? rows.filter(({ employee }) => `${employee.full_name} ${employee.employee_no}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    : rows;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const visibleRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);
  const bankRows = rows.filter(
    (row) => row.employee.bank_account?.trim() || row.employee.iban?.trim(),
  );
  const cashRows = rows.filter(({ employee, payType }) => {
    if (payType === "daily") return true;
    return [employee.salary_type, employee.contract_type].some((value) =>
      /نقد|cash/i.test(value ?? ""),
    );
  });
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const payrollRun = query.data?.payrollRun as { id: string; updated_at: string; status: string; approved_by: string | null; payment_method: string | null; payment_reference: string | null } | null | undefined;
  const actorQuery = useQuery({
    queryKey: ["payroll-actor"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return { hr: false, admin: false, accountant: false, ceo: false };
      const [{ data: roles }, { data: formRoles }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", auth.user.id),
        supabase.from("form_role_assignments").select("role").eq("user_id", auth.user.id).eq("role", "ceo"),
      ]);
      return { hr: !!roles?.some((item) => item.role === "hr"), admin: !!roles?.some((item) => item.role === "admin"), accountant: !!roles?.some((item) => item.role === "accountant"), ceo: !!formRoles?.length };
    },
  });
  const isHr = actorQuery.data?.hr || actorQuery.data?.admin;
  const isPayrollOperator = isHr || actorQuery.data?.accountant;
  const isCeo = actorQuery.data?.ceo;
  const auditMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("run_pre_payroll_audit", { p_month: `${month}-01` });
      if (error) throw error;
      return (data as { flags?: PayrollAuditFlag[] }).flags ?? [];
    },
    onSuccess: (flags) => {
      setAuditedMonth(month);
      setAuditFlags(flags);
      if (flags.length) toast.warning((ui("اكتمل التدقيق مع ") + (flags.length) + ui(" تنبيهًا يحتاج المراجعة")));
      else toast.success(ui("اكتمل التدقيق الذكي، ولا توجد مؤشرات معلقة"));
    },
    onError: (error) => toast.error((ui("تعذر تدقيق الرواتب: ") + (error.message))),
  });
  const generateSlips = useMutation({
    mutationFn: async (reportMonth: string) => {
      const source = await readPayroll(reportMonth, false);
      const calculated = resolvePayrollRows(source, calculatePayrollRows(source, reportMonth));
      if (!calculated.length) throw new Error("لا توجد رواتب لهذا الشهر لإنشاء القصاصات.");
      const { error: auditError } = await supabase.rpc("run_pre_payroll_audit", {
        p_month: `${reportMonth}-01`,
      });
      if (auditError) throw auditError;
      const snapshot: PayrollSlipRow[] = calculated.map((row) => ({
        employee: {
          employee_no: row.employee.employee_no,
          full_name: row.employee.full_name,
          departments: row.employee.departments,
        },
        payroll: {
          basePay: row.payroll.basePay,
          overtimeHours: row.payroll.overtimeHours,
          overtimePay: row.payroll.overtimePay,
        },
        additions: row.additions,
        letters:row.letters,advanceDeduction:row.advanceDeduction,
        deductions: row.deductions,
        total: row.total,
        summary: { presentDays: Number(row.summary.presentDays) },
        penalties: row.penalties.map(({ deduction_amount, notes }) => ({ deduction_amount, notes })),
      }));
      const { error } = await payrollSlipReportsDb.rpc("save_payroll_slips", {
        p_month: `${reportMonth}-01`, p_rows: snapshot,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setSlipPage(0);
      setSlipSearch("");
      await queryClient.invalidateQueries({ queryKey: slipQueryKey });
      toast.success(ui("تم إنشاء قصاصات الرواتب وحفظها"));
    },
    onError: (error) => toast.error(ui(formatErrorMessage(error, "تعذر إنشاء القصاصات"))),
  });
  const deleteSlips = useMutation({
    mutationFn: async (revision: string) => {
      const { error } = await payrollSlipReportsDb.rpc("delete_payroll_slips", { p_revision: revision });
      if (error) throw error;
    },
    onSuccess: async () => {
      setDeleteTarget(null);
      setSlipPage(0);
      setSlipSearch("");
      await queryClient.invalidateQueries({ queryKey: slipQueryKey });
      toast.success(ui("تم حذف تقرير القصاصات"));
    },
    onError: (error) => toast.error(ui(formatErrorMessage(error, "تعذر حذف القصاصات"))),
  });
  const isLocked = payrollRun?.status === "approved" || payrollRun?.status === "paid";
  const supplementLines = useMemo(()=>new Map((query.data?.payrollLines??[]).map((line:any)=>[line.employee_id,line])),[query.data?.payrollLines]);
  const supplementChanged = !isLocked && !!payrollRun && rows.some(row=>{
    const saved=supplementLines.get(row.employee.id)
    return row.letters.some(item=>!saved?.calculation_snapshot?.letterIds?.includes(item.letter_id))
  })
  const recalculatePayroll = useMutation({
    mutationFn: async () => {
      if (!payrollRun || payrollRun.status === "paid")
        throw new Error("لا يمكن إعادة احتساب مسير مصروف");
      const lines = recalculatedRows.map((row) => ({
        employee_id: row.employee.id,
        base_amount: row.payroll.basePay,
        overtime_hours: row.payroll.overtimeHours,
        overtime_amount: row.payroll.overtimePay,
        additions_amount: row.additions,
        deductions_amount: row.deductions,
        calculation_snapshot: {
          letterIds:row.letters.map(a=>a.letter_id!),
          summary: row.summary,
          payType: row.payType,
          wage: row.wage,
          advanceAllocations: row.advanceAllocations,
          penaltyIds: row.penalties.map((item) => item.id),
        },
      }));
      const { error } = await supabase.rpc("recalculate_payroll_from_specialties", {
        p_run: payrollRun.id,
        p_lines: lines,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setRecalculateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["payroll", month] });
      toast.success(
        ui("تم حفظ نسخة المسير السابق وإعادة الاحتساب وإرسال المسير للمراجعة. يلزم اعتماده مجدداً قبل الصرف."),
      );
    },
    onError: (error) => toast.error(ui(error.message)),
  });
  const savePayrollRun = useMutation({
    mutationFn: async (action: "draft" | "review" | "approve" | "pay") => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("انتهت جلسة الدخول");
      if (action === "pay") {
        const reference=window.prompt(ui("رقم مرجع التحويل أو سند الصرف (اختياري)"));
        if(reference===null) return;
        const {error}=await supabase.rpc("pay_payroll_with_advances",{p_run:payrollRun!.id,p_method:paymentMethod,p_reference:reference||undefined});
        if(error) throw error;
        return;
      }
      if (action === "approve") {
        const { error } = await (supabase as any).from("payroll_runs")
          .update({ status: "approved", approved_by: auth.user.id }).eq("id", payrollRun!.id)
          .eq("status", "review").eq("updated_at", payrollRun!.updated_at).select("id").single();
        if (error) throw error;
        return;
      }
          const lines = rows.map((row) => ({
            employee_id: row.employee.id,
            base_amount: row.payroll.basePay, overtime_hours: row.payroll.overtimeHours,
            overtime_amount: row.payroll.overtimePay, additions_amount: row.additions,
            deductions_amount: row.deductions, advance_deduction: row.advanceDeduction,
            net_amount: row.total,
            calculation_snapshot: { letterIds: row.letters.map(a=>a.letter_id!), summary: row.summary, payType: row.payType, penaltyIds: row.penalties.map((item) => item.id), wage:row.wage, advanceAllocations:row.advanceAllocations },
          }));
      const { error } = await (supabase as any).rpc("save_payroll_draft", {
        p_month: month + "-01", p_run: payrollRun?.id ?? null,
        p_version: payrollRun?.updated_at ?? null, p_review: action === "review", p_lines: lines,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["payroll", month] });
      await queryClient.invalidateQueries({queryKey:["letters"]});
      toast.success(ui("تم تحديث دورة الرواتب"));
    },
    onError: (error: Error) => toast.error(ui(error.message)),
  });
  const vehicleRows = (kind: Vehicle["vehicle_class"]) =>
    (query.data?.vehicles ?? [])
      .filter((vehicle) => vehicle.vehicle_class === kind)
      .map((vehicle) => {
        const operatingDays = Number(
          query.data?.vehicleOperations.find((op) => op.vehicle_id === vehicle.id)
            ?.operating_days ?? 0,
        );
        return { vehicle, operatingDays, total: operatingDays * Number(vehicle.daily_rate) };
      });
  const machineryRows = () => {
    const operations = new Map((query.data?.machineryOperations ?? []).map((row) => [row.machinery_id, row]));
    return (query.data?.machinery ?? []).map((machine) => {
      const operation = operations.get(machine.id);
      const operatingDays = operation?.operating_dates?.length ?? Number(operation?.operating_days ?? 0);
      return { machine, operatingDays, total: operatingDays * Number(machine.daily_rent ?? 0) };
    });
  };
  const exportExcel = (kind: "employees" | Vehicle["vehicle_class"] | "machinery" = "employees") => {
    const workbook = XLSX.utils.book_new();
    if (kind === "machinery") {
      const sheet = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(machineryRows().map(({ machine, operatingDays, total: net }) => ({
        "رمز الآلية": machine.code, "رقم الأصل": machine.asset_number ?? "", الآلية: machine.name,
        "أيام التشغيل": operatingDays, "الإيجار اليومي": Number(machine.daily_rent ?? 0), "إجمالي المستحق": net,
      }))));
      XLSX.utils.book_append_sheet(workbook, sheet, "رواتب الآليات");
      XLSX.writeFile(workbook, `رواتب_الآليات_${month}.xlsx`);
      return;
    }
    if (kind !== "employees") {
      const vehicleSheet = XLSX.utils.json_to_sheet(
        sanitizeSpreadsheetRows(vehicleRows(kind).map(({ vehicle, operatingDays, total: net }) => ({
          "رقم المركبة": vehicle.vehicle_no,
          "اسم / نوع المركبة": vehicle.name,
          "أيام التشغيل": operatingDays,
          "الأجر اليومي": Number(vehicle.daily_rate),
          "صافي المستحق": net,
          العملة: vehicle.currency,
        }))),
      );
      vehicleSheet["!cols"] = [
        { wch: 18 },
        { wch: 30 },
        { wch: 16 },
        { wch: 18 },
        { wch: 20 },
        { wch: 12 },
      ];
      XLSX.utils.book_append_sheet(
        workbook,
        vehicleSheet,
        kind === "light" ? "رواتب المركبات الخفيفة" : "رواتب المركبات الثقيلة",
      );
      XLSX.writeFile(
        workbook,
        `رواتب_المركبات_${kind === "light" ? "الخفيفة" : "الثقيلة"}_${month}.xlsx`,
      );
      return;
    }
    const sheetRows = filteredRows.map(
      ({ employee, payType, payroll, summary, additions, deductions, total: net }) => ({
        "رقم الموظف": employee.employee_no,
        "اسم الموظف": employee.full_name,
        "نوع الأجر": payType === "daily" ? "يومي" : "شهري",
        "أيام الحضور": summary.presentDays,
        "إجازة مدفوعة": payroll.leaveDays,
        "إجازة بدون راتب": payroll.unpaidLeaveDays,
        "أيام الراحة الأسبوعية": payroll.woDays,
        "أيام العطل المعتمدة": payroll.holidayDays,
        "ساعات إضافية": payroll.overtimeHours,
        "الأجر الأساسي": payroll.basePay,
        "بدل الإضافي": payroll.overtimePay,
        الإضافات: additions,
        الاستقطاعات: deductions,
        "صافي الراتب": net,
        العملة: "IQD",
      }),
    );
    const sheet = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(sheetRows));
    sheet["!cols"] = [
      { wch: 16 },
      { wch: 30 },
      { wch: 14 },
      ...Array(11).fill({ wch: 20 }),
      { wch: 12 },
    ];
    XLSX.utils.book_append_sheet(workbook, sheet, "رواتب الموظفين");
    XLSX.writeFile(workbook, `رواتب_الموظفين_${month}.xlsx`);
  };
  const exportBankPayroll = (format: "xlsx" | "csv") => {
    if (!bankRows.length) {
      toast.error(ui("لا توجد حسابات مصرفية أو أرقام دفع مسجلة للموظفين"));
      return;
    }
    const sheetRows = bankRows.map(({ employee, total: net }) => ({
      "اسم الموظف الكامل": employee.full_name,
      "رقم الموظف": employee.employee_no,
      الفرع: employee.sites?.name || employee.departments?.name || "",
      المصرف: employee.bank_name || "",
      "رقم الحساب / بطاقة الدفع": employee.bank_account || "",
      IBAN: employee.iban || "",
      "صافي المستحق": roundMoney(net),
      العملة: "IQD",
    }));
    const sheet = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(sheetRows));
    sheet["!cols"] = [
      { wch: 30 },
      { wch: 16 },
      { wch: 24 },
      { wch: 22 },
      { wch: 28 },
      { wch: 34 },
      { wch: 18 },
      { wch: 12 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "كشف الصرف المصرفي");
    XLSX.writeFile(workbook, `كشف_مصرفي_للرواتب_${month}.${format}`, { bookType: format });
    const skipped = rows.length - bankRows.length;
    if (skipped)
      toast.warning((ui("تم التصدير، واستُبعد ") + (skipped) + ui(" موظف لعدم تسجيل حساب مصرفي أو رقم دفع")));
    else toast.success(ui("تم تنزيل كشف الصرف المصرفي"));
  };
  const printCashVouchers = () => {
    if (auditedMonth !== month) {
      toast.error(ui("أكمل التدقيق الذكي لهذا الشهر قبل إصدار قسائم الصرف"));
      return;
    }
    if (!cashRows.length) {
      toast.error(ui("لا توجد عمالة يومية أو عقود نقدية في كشف هذا الشهر"));
      return;
    }
    const printWindow = window.open("about:blank", "_blank", "width=1100,height=850");
    if (!printWindow) {
      toast.error(ui("اسمح بالنوافذ المنبثقة لطباعة قسائم الصرف"));
      return;
    }
    const voucher = (row: (typeof cashRows)[number]) => {
      const branch = row.employee.sites?.name || row.employee.departments?.name || "—";
      const gross = roundMoney(row.payroll.grossPay + row.additions);
      const net = roundMoney(row.total);
      const deductionRows = row.penalties.filter((penalty) => Number(penalty.deduction_amount) > 0).map((penalty) => `<tr><th>${escapeHtml(penalty.notes || "استقطاع")} · ${escapeHtml(penalty.penalty_date)}</th><td>${money(Number(penalty.deduction_amount))}</td></tr>`).join("");
      return `<article class="voucher"><header class="voucher-head"><div><strong>${ui("قسيمة صرف نقدي")}</strong><span>${ui("EMAD_tc · الرواتب")}</span></div><div class="voucher-month">${escapeHtml(month)}</div></header><section class="identity"><div><span>${ui("اسم العامل")}</span><b>${escapeHtml(row.employee.full_name)}</b></div><div><span>${ui("رقم القيد")}</span><b>${escapeHtml(row.employee.employee_no)}</b></div><div><span>${ui("الموقع / القسم")}</span><b>${escapeHtml(branch)}</b></div><div><span>${ui("شهر الصرف")}</span><b>${escapeHtml(month)}</b></div></section><section class="attendance"><div><span>${ui("أيام الحضور")}</span><b>${row.summary.presentDays} يوم</b></div><div><span>${ui("ساعات الإضافي")}</span><b>${roundMoney(row.payroll.overtimeHours)} ساعة</b></div></section><table><tbody><tr><th>${ui("إجمالي الأجر")}</th><td>${money(gross)}</td></tr>${deductionRows}<tr><th>${ui("إجمالي الخصومات والاستقطاعات")}</th><td>${money(row.deductions)}</td></tr><tr class="net"><th>${ui("صافي المستلم رقمًا")}</th><td>${money(net)}</td></tr></tbody></table><div class="amount-words"><span>${ui("المبلغ كتابةً")}</span><b>${escapeHtml(amountInArabicIqd(net))}</b></div><footer class="signatures"><div>${ui("توقيع / بصمة العامل")}</div><div>${ui("أمين الصندوق")}</div><div>${ui("المحاسب")}</div></footer></article>`;
    };
    const pages: (typeof cashRows)[] = [];
    for (let index = 0; index < cashRows.length; index += 3)
      pages.push(cashRows.slice(index, index + 3));
    const pageMarkup = pages
      .map(
        (page) =>
          `<section class="voucher-page">${page.map(voucher).join("")}${Array.from({ length: 3 - page.length }, () => '<article class="voucher voucher-empty" aria-hidden="true"></article>').join("")}</section>`,
      )
      .join("");
    printWindow.document
      .write(`<!doctype html><html lang="${language()}" dir="${direction()}"><head><meta charset="utf-8"><title>${ui("قسائم الصرف النقدي - ")}${escapeHtml(month)}</title><style>
      @page{size:A4 portrait;margin:8mm}*{box-sizing:border-box}html,body{margin:0;padding:0;width:100%;font-family:Arial,"Tahoma",sans-serif;color:#17202a;background:#fff}body{direction:rtl}.voucher-page{height:281mm;display:grid;grid-template-rows:repeat(3,minmax(0,1fr));gap:4mm;page-break-after:always;break-after:page}.voucher-page:last-child{page-break-after:auto;break-after:auto}.voucher{min-height:0;overflow:hidden;border:1px dashed #718096;border-radius:3mm;padding:4mm 5mm;display:flex;flex-direction:column;break-inside:avoid;page-break-inside:avoid}.voucher-empty{visibility:hidden}.voucher-head{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0f766e;padding-bottom:2mm}.voucher-head strong{display:block;font-size:15px;color:#0f766e}.voucher-head span{display:block;margin-top:1mm;font-size:9px;color:#64748b}.voucher-month{font-size:11px;font-weight:bold;border:1px solid #cbd5e1;border-radius:2mm;padding:2mm 3mm}.identity{display:grid;grid-template-columns:1.5fr .75fr 1.3fr .75fr;gap:2mm;margin:3mm 0}.identity div,.attendance div{min-width:0;border:1px solid #e2e8f0;border-radius:2mm;padding:2mm}.identity span,.attendance span,.amount-words span{display:block;margin-bottom:1mm;font-size:8px;color:#64748b}.identity b,.attendance b{display:block;font-size:10px;overflow-wrap:anywhere}.attendance{display:grid;grid-template-columns:1fr 1fr;gap:2mm;margin-bottom:2mm}.voucher table{width:100%;border-collapse:collapse;font-size:9px}.voucher th,.voucher td{border:1px solid #cbd5e1;padding:1.5mm 2mm;text-align:start}.voucher th{width:60%;background:#f1f5f9}.voucher .net th,.voucher .net td{font-weight:bold;background:#ecfdf5;color:#065f46}.amount-words{margin-top:2mm;padding:2mm;border-right:2px solid #0f766e;background:#f8fafc}.amount-words b{display:block;font-size:9px;line-height:1.5}.signatures{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:3mm;margin-top:auto;padding-top:4mm}.signatures div{height:15mm;border-top:1px solid #475569;padding-top:1.5mm;text-align:center;font-size:8px;color:#475569}@media print{html,body{height:auto;overflow:visible!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.voucher-page{margin:0}.voucher{box-shadow:none}.voucher-empty{visibility:hidden}}
      </style></head><body>${pageMarkup}<script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);
    printWindow.document.close();
  };
  const printSlip = (row: PayrollSlipRow, slipMonth: string) => {
    const html = buildPayrollSlipHtml(row, slipMonth);
    const printWindow = window.open("about:blank", "_blank", "width=520,height=760");
    if (!printWindow) {
      toast.error(ui("اسمح بالنوافذ المنبثقة لطباعة القصاصة"));
      return;
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.setTimeout(() => printWindow.print(), 300);
  };
  return (
    <div dir={direction()} className="space-y-6">
      {activeTab!=="letters" && <><div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-primary/10 p-3">
            <Banknote className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">{ui("الرواتب")}</h1>
            <p className="text-muted-foreground">{ui("تقارير الرواتب والحضور والاستحقاقات الشهرية")}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href="/vehicles">
              <Truck className="ml-2 h-4 w-4" />{ui(" إدارة المركبات")}</a>
          </Button>
          <Button variant="outline" onClick={() => activeTab === "slips" ? savedSlips.refetch() : query.refetch()}
            disabled={query.isFetching || savedSlips.isFetching}>
            <RefreshCw className={`ml-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />{ui(" تحديث")}</Button>
          <Button variant="outline" onClick={() => auditMutation.mutate()} disabled={auditMutation.isPending || query.isLoading}>
            <ClipboardCheck className="ml-2 h-4 w-4" />
            {auditMutation.isPending ? ui("جارٍ التدقيق...") : ui("تدقيق ذكي قبل الصرف")}
          </Button>
          <Button onClick={() => exportExcel()} disabled={!filteredRows.length || query.isLoading}>
            <Download className="ml-2 h-4 w-4" />{ui(" تصدير Excel")}</Button>
          <Button
            variant="outline"
            onClick={() => exportBankPayroll("xlsx")}
            disabled={query.isLoading}
          >
            <Download className="ml-2 h-4 w-4" />{ui(" كشف مصرفي Excel")}</Button>
          <Button
            variant="outline"
            onClick={() => exportBankPayroll("csv")}
            disabled={query.isLoading}
          >
            <Download className="ml-2 h-4 w-4" />{ui(" كشف مصرفي CSV")}</Button>
          <Button
            variant="outline"
            onClick={printCashVouchers}
            disabled={!cashRows.length || query.isLoading}
          >
            <Printer className="ml-2 h-4 w-4" />{ui(" طباعة قسائم الصرف النقدية")}</Button>
        </div>
      </div>
      {auditedMonth === month && (
        <Card className={auditFlags.length ? "border-red-500/30 bg-red-500/5" : "border-emerald-500/30 bg-emerald-500/5"}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-5 w-5" />{ui("نتائج تدقيق ")}{month}: {auditFlags.length ? ((auditFlags.length) + ui(" تنبيه")) : ui("لا توجد تنبيهات")}
            </CardTitle>
          </CardHeader>
          {auditFlags.length > 0 && (
            <CardContent className="space-y-2">
              {auditFlags.map((flag) => (
                <div key={flag.id} className="rounded-lg border p-3 text-sm">
                  <b>{flag.entity_name ?? ui("موظف")} · {flag.anomaly_type === "DAILY_WAGE_DURING_LEAVE" ? ui("أجر يومي أثناء إجازة") : ui("إضافي دون تسجيل انصراف")}</b>
                  <span className="mr-2 text-muted-foreground">
                    {flag.details.work_date ?? ""}{flag.details.overtime_hours ? (" · " + (flag.details.overtime_hours) + ui(" ساعة")) : ""}
                  </span>
                </div>
              ))}
            </CardContent>
          )}
        </Card>
      )}
      {supplementChanged&&<div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">ورد ملحق معتمد بعد آخر حفظ. حدّث مسودة المسير وأرسلها للمراجعة قبل الاعتماد.</div>}
      {activeTab !== "slips" && <Card>
        <CardHeader className="gap-3 border-b sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{ui("دورة راتب ")}{month}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">{ui("الحالة: ")}{({ draft: "مسودة", review: "قيد المراجعة", approved: "معتمد", paid: "مصروف" } as Record<string, string>)[payrollRun?.status ?? "draft"]}
              {payrollRun?.payment_method ? (ui(" · طريقة الصرف: ") + (payrollRun.payment_method === "bank" ? "تحويل مصرفي" : "نقدًا")) : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger className="w-40"><SelectValue placeholder={ui("طريقة الصرف")} /></SelectTrigger>
              <SelectContent><SelectItem value="cash">{ui("نقدًا")}</SelectItem><SelectItem value="bank">{ui("تحويل مصرفي")}</SelectItem></SelectContent>
            </Select>
            {isPayrollOperator && !isLocked && <>
              <Button variant="outline" disabled={savePayrollRun.isPending || !query.data || query.isLoading} onClick={() => savePayrollRun.mutate("draft")}>{ui("حفظ المسودة")}</Button>
              <Button disabled={savePayrollRun.isPending || query.isLoading || !rows.length} onClick={() => savePayrollRun.mutate("review")}>{ui("إرسال للمراجعة")}</Button>
            </>}
            {(isPayrollOperator || isCeo) && payrollRun && payrollRun.status !== "paid" && <Button variant="outline" disabled={query.isFetching || recalculatePayroll.isPending} onClick={()=>setRecalculateOpen(true)}><RefreshCw className="h-4 w-4" />{ui("إعادة احتساب وتحديث المسير من أجور التخصصات")}</Button>}
            {isCeo && payrollRun?.status === "review" && <Button disabled={savePayrollRun.isPending||supplementChanged} onClick={() => savePayrollRun.mutate("approve")}>{ui("اعتماد المسير")}</Button>}
            {isPayrollOperator && payrollRun?.status === "approved" && <Button disabled={savePayrollRun.isPending} onClick={() => savePayrollRun.mutate("pay")}>{ui("تأكيد صرف الرواتب")}</Button>}
            <Badge variant="secondary">{ui("الإجمالي الصافي: ")}{money(total)}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 p-4">
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="border-b bg-muted/40 text-right"><th className="p-3">{ui("الموظف")}</th><th className="p-3">{ui("القسط المستحق هذا الشهر")}</th><th className="p-3">{ui("الصافي بعد الخصم")}</th></tr></thead>
              <tbody>{rows.filter((row) => row.advanceDeduction > 0).map((row) => <tr key={row.employee.id} className="border-b"><td className="p-3">{row.employee.full_name}</td><td className="p-3">{money(row.advanceDeduction)}</td><td className="p-3">{money(row.total)}</td></tr>)}
                {!rows.some((row) => row.advanceDeduction > 0) && <tr><td colSpan={3} className="p-6 text-center text-muted-foreground">{ui("لا توجد أقساط سلف مستحقة لهذا الشهر.")}</td></tr>}
              </tbody>
            </table>
          </div>
          {payrollRun?.payment_reference && <p className="text-sm text-muted-foreground">{ui("مرجع الصرف: ")}{payrollRun.payment_reference}</p>}
        </CardContent>
      </Card>}
            <Card>
              <CardContent className="p-4">
                <Label htmlFor="payroll-month">{ui("شهر الراتب")}</Label>
                <Input
                  id="payroll-month"
                  type="month"
                  disabled={generateSlips.isPending}
                  value={month}
                  onChange={(e) => {
                    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(e.target.value)) return;
                    setMonth(e.target.value);
                    setPage(1);
                    setAuditedMonth(null);
                    setAuditFlags([]);
                  }}
                  className="mt-2 max-w-xs"
                />
              </CardContent>
            </Card>
      </>}
      <Tabs value={activeTab} onValueChange={setActiveTab} dir={direction()} className="space-y-5">
        <TabsList className="grid h-auto w-full grid-cols-1 gap-2 bg-transparent sm:grid-cols-2 xl:grid-cols-6">
          <TabsTrigger value="slips" className="min-h-11 rounded-xl border bg-card">{ui("قصاصات الرواتب المحفوظة")}</TabsTrigger>
          <TabsTrigger value="employees" className="min-h-11 rounded-xl border bg-card">{ui("رواتب الموظفين")}</TabsTrigger>
          <TabsTrigger value="light-vehicles" className="min-h-11 rounded-xl border bg-card">{ui("رواتب المركبات الخفيفة")}</TabsTrigger>
          <TabsTrigger value="heavy-vehicles" className="min-h-11 rounded-xl border bg-card">{ui("رواتب المركبات الثقيلة")}</TabsTrigger>
          <TabsTrigger value="machinery" className="min-h-11 rounded-xl border bg-card">{ui("رواتب الآليات الثقيلة")}</TabsTrigger>
          <TabsTrigger value="letters" className="min-h-11 rounded-xl border bg-card">ملحق الرواتب والإضافات</TabsTrigger>
        </TabsList>
        <TabsContent value="letters"><OfficialLetters payroll initialMonth={month}/></TabsContent>
        <TabsContent value="slips">
          <Card>
            <CardHeader className="gap-3 border-b sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>{ui("آخر تقرير قصاصات محفوظ")}</CardTitle>
                {savedSlips.data && (
                  <p className="mt-2 text-sm text-muted-foreground">{ui("شهر ")}{savedSlips.data.month} · {savedSlips.data.employee_count}{ui(" موظف")}{" · "}
                    {new Date(savedSlips.data.generated_at).toLocaleString(displayLocale(), {
                      dateStyle: "medium", timeStyle: "short", timeZone: COMPANY_TIME_ZONE,
                    })}
                  </p>
                )}
              </div>
              {canManageSlips && <div className="flex flex-wrap gap-2">
                <Button disabled={generateSlips.isPending || deleteSlips.isPending || slipsSchemaUnavailable}
                  onClick={() => generateSlips.mutate(month)}>
                  {generateSlips.isPending ? ui("جارٍ إنشاء القصاصات…") : (ui("إنشاء قصاصات الرواتب · ") + (month))}
                </Button>
                {savedSlips.data && (
                  <Button variant="outline" className="text-destructive" disabled={generateSlips.isPending || deleteSlips.isPending}
                    onClick={() => {
                      const report = savedSlips.data;
                      if (report) setDeleteTarget({ revision: report.revision, month: report.month });
                    }}>{ui("حذف تقرير القصاصات")}</Button>
                )}
              </div>}
            </CardHeader>
            <CardContent className="space-y-4 p-4">
              {(savedSlips.data || slipSearch) && (
                <div className="flex max-w-sm flex-col gap-2">
                  <Label htmlFor="saved-slip-search">{ui("بحث في القصاصات المحفوظة")}</Label>
                  <Input id="saved-slip-search" maxLength={100} value={slipSearch}
                    onChange={(event) => { setSlipSearch(event.target.value); setSlipPage(0); }}
                    placeholder={ui("الاسم أو الرقم الوظيفي")} />
                </div>
              )}
              {slipLookup.waiting || savedSlips.isPending ? <p role="status">{ui("جارٍ تحميل القصاصات…")}</p> :
                savedSlips.isError ? (
                  <div role="alert" className="space-y-3">
                    <p className="text-destructive">
                      {slipsSchemaUnavailable
                        ? ui("دالة القصاصات غير متاحة في قاعدة البيانات المتصلة. تحقق من تطبيق ترحيل القصاصات وتحديث مخطط Supabase.")
                        : ui(formatErrorMessage(savedSlips.error, "تعذر تحميل القصاصات"))}
                    </p>
                    <Button variant="outline" onClick={() => void savedSlips.refetch()}>{ui("إعادة المحاولة")}</Button>
                  </div>
                ) :
                !savedSlips.data ? <p className="text-muted-foreground">{ui("لا يوجد تقرير قصاصات محفوظ.")}</p> : (
                  <>
                    {savedSlips.data.rows.length ? (
                      <div className="overflow-x-auto rounded-xl border">
                        <table className="w-full min-w-[32rem] text-sm">
                          <thead className="border-b bg-muted/40 text-right"><tr>
                            {["الموظف", "صافي الراتب", "القصاصة"].map((label) => <th key={label} scope="col" className="p-3">{ui(label)}</th>)}
                          </tr></thead>
                          <tbody>{savedSlips.data.rows.map((row, index) => {
                            const reportMonth = savedSlips.data!.month;
                            return <tr key={`${row.employee.employee_no}-${index}`} className="border-b last:border-0">
                              <td className="p-3">{row.employee.full_name}<div className="text-xs text-muted-foreground">{row.employee.employee_no}</div></td>
                              <td className="p-3 font-medium">{money(row.total)}</td>
                              <td className="p-3"><div className="flex flex-wrap gap-2">
                                <Button size="sm" variant="outline" onClick={() => setPreviewRow({ row, month: reportMonth })}>
                                  <Eye className="h-4 w-4" />{ui(" عرض القصاصة")}</Button>
                                <Button size="sm" variant="outline" onClick={() => printSlip(row, reportMonth)}>
                                  <Printer className="h-4 w-4" />{ui(" طباعة")}</Button>
                              </div></td>
                            </tr>;
                          })}</tbody>
                        </table>
                      </div>
                    ) : <p className="text-muted-foreground">{ui("لا توجد قصاصات مطابقة للبحث.")}</p>}
                    {(slipPage > 0 || savedSlips.data.matching_count > slipPageSize) && (
                      <div className="flex flex-wrap items-center gap-3">
                        <Button variant="outline" disabled={slipPage === 0} onClick={() => setSlipPage(slipPage - 1)}>{ui("السابق")}</Button>
                        <span>{ui("صفحة ")}{slipPage + 1}</span>
                        <Button variant="outline" disabled={(slipPage + 1) * slipPageSize >= savedSlips.data.matching_count}
                          onClick={() => setSlipPage(slipPage + 1)}>{ui("التالي")}</Button>
                      </div>
                    )}
                  </>
                )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="employees" className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardContent className="flex h-full items-center justify-between p-4">
                <div>
                  <p className="text-sm text-muted-foreground">{ui("صافي رواتب الموظفين")}</p>
                  <p className="mt-1 text-2xl font-bold">{money(total)}</p>
                </div>
                <Badge variant="secondary">{query.data?.employeeCount ?? 0}{ui(" موظف")}</Badge>
              </CardContent>
            </Card>
          </div>
          <Card className="overflow-hidden">
            <CardHeader className="gap-3 border-b bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{ui("تقرير رواتب الموظفين")}</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">{ui("يشمل احتساب الحضور والراحة والعطل والإضافي والإضافات والاستقطاعات.")}{(" · " + (query.data?.employeeCount ?? 0) + ui(" موظفًا"))}
                  {query.data?.employeeCount && rows.length > bankRows.length
                    ? ui(" · بعض نتائج البنك تخص الصفحة الحالية فقط")
                    : ""}
                </p>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder={ui("ابحث بالاسم أو الرقم")}
                  className="pr-9"
                />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {query.isError ? (
                <div className="p-8 text-center text-destructive">{ui("تعذر تحميل تقرير الرواتب: ")}{(query.error as Error).message}
                </div>
              ) : query.isLoading ? (
                <div className="p-8 text-center text-muted-foreground">{ui("جارٍ تحميل بيانات الرواتب…")}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-right">
                        <th className="p-3">{ui("الموظف")}</th>
                        <th className="p-3">{ui("الحضور")}</th>
                        <th className="p-3">{ui("الإجازات")}</th>
                        <th className="p-3">{ui("الأجر الأساسي")}</th>
                        <th className="p-3">{ui("الإضافي")}</th>
                        <th className="p-3">{ui("الإضافات")}</th>
                        <th className="p-3">{ui("الاستقطاعات")}</th>
                        <th className="p-3">قسط السلفة</th><th className="p-3">{ui("الصافي")}</th>
                      </tr>
                    </thead>
                    <tbody>
                  {visibleRows.map((row) => (
                        <tr
                          key={row.employee.id}
                          className="border-b transition-colors hover:bg-muted/20"
                        >
                          <td className="p-3">
                            <b>{row.employee.full_name}</b>
                            {!isLocked && <p className={row.wage.source==="default"?"text-xs text-warning":"text-xs text-muted-foreground"}>{({linked:"سلم مرتبط",specialty:"مطابقة تخصص",base:"راتب أساسي",default:"أجر افتراضي — راجعه"})[row.wage.source]} · {money(row.payType==="daily"?row.wage.dailyRate:row.wage.monthlySalary)}</p>}
                            <div className="text-xs text-muted-foreground">
                              {row.employee.employee_no} ·{" "}
                              {row.payType === "daily" ? ui("يومي") : ui("شهري")}
                            </div>
                          </td>
                          <td className="p-3">
                            {row.summary.presentDays}{ui(" يوم")}{" "}
                            <div className="text-xs text-muted-foreground">
                              {row.payroll.overtimeHours}{ui(" س إضافي")}</div>
                          </td>
                          <td className="p-3">
                            <span className="block">{ui("مدفوعة: ")}{row.payroll.leaveDays}</span>
                            <span className="text-xs text-muted-foreground">{ui("بدون راتب: ")}{row.payroll.unpaidLeaveDays}</span>
                          </td>
                          <td className="p-3">{money(row.payroll.basePay)}</td>
                          <td className="p-3">{money(row.payroll.overtimePay)}</td>
                          <td className="p-3 text-emerald-700">{money(row.additions)}{row.letters.map(a=><a key={a.letter_id} className="block text-xs underline text-primary" href={"/official-letters#"+a.letter_id}>{a.kind==="bonus"?"مكافأة معتمدة":a.kind==="difference"?"فرق راتب":"مستحق"} · {money(a.amount)} · عرض المستند</a>)}</td>
                          <td className="p-3 text-red-600">{money(row.deductions)}</td>
                          <td className="p-3">{money(row.advanceDeduction)}</td><td className="p-3 font-bold">{money(row.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!filteredRows.length && (
                    <p className="py-10 text-center text-muted-foreground">{ui("لا توجد بيانات مطابقة.")}</p>
                  )}
                  {(query.data?.employeeCount ?? 0) > pageSize && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
                      <p className="text-sm text-muted-foreground">{ui("عرض ")}{((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, query.data?.employeeCount ?? 0)}{ui(" من ")}{query.data?.employeeCount ?? 0}{ui(" موظفًا")}</p>
                      <Pagination className="mx-0 w-auto">
                        <PaginationContent>
                          <PaginationItem>
                            <PaginationPrevious
                              href="#"
                              aria-disabled={page === 1}
                              className={page === 1 ? "pointer-events-none opacity-50" : ""}
                              onClick={(event) => { event.preventDefault(); setPage((current) => Math.max(1, current - 1)); }}
                            />
                          </PaginationItem>
                          <PaginationItem>
                            <PaginationLink href="#" isActive onClick={(event) => event.preventDefault()}>
                              {page} / {pageCount}
                            </PaginationLink>
                          </PaginationItem>
                          <PaginationItem>
                            <PaginationNext
                              href="#"
                              aria-disabled={page >= pageCount}
                              className={page >= pageCount ? "pointer-events-none opacity-50" : ""}
                              onClick={(event) => { event.preventDefault(); setPage((current) => Math.min(pageCount, current + 1)); }}
                            />
                          </PaginationItem>
                        </PaginationContent>
                      </Pagination>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        {(["light", "heavy"] as const).map((kind) => {
          const vehicles = vehicleRows(kind);
          const vehicleTotal = vehicles.reduce((sum, row) => sum + row.total, 0);
          return (
            <TabsContent
              key={kind}
              value={kind === "light" ? "light-vehicles" : "heavy-vehicles"}
              className="space-y-5"
            >
              <div className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-semibold">{ui("رواتب المركبات ")}{kind === "light" ? ui("الخفيفة") : ui("الثقيلة")}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">{ui("الاستحقاق = أيام التشغيل × الأجر اليومي · شهر ")}{month}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant="secondary">{vehicles.length}{ui(" مركبة")}</Badge>
                  <Button onClick={() => exportExcel(kind)} disabled={!vehicles.length}>
                    <Download className="ml-2 h-4 w-4" />{ui(" تصدير Excel")}</Button>
                </div>
              </div>
              <Card>
                <CardHeader>
                  <CardTitle>{ui("إجمالي المستحق: ")}{money(vehicleTotal)}</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full min-w-[700px] text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-right">
                        <th className="p-3">{ui("المركبة")}</th>
                        <th className="p-3">{ui("أيام التشغيل")}</th>
                        <th className="p-3">{ui("الأجر اليومي")}</th>
                        <th className="p-3">{ui("المستحق")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vehicles.map(({ vehicle, operatingDays, total: net }) => (
                        <tr key={vehicle.id} className="border-b">
                          <td className="p-3">
                            <b>{vehicle.name}</b>
                            <div className="text-xs text-muted-foreground">
                              {vehicle.vehicle_no}
                            </div>
                          </td>
                          <td className="p-3">{operatingDays}{ui(" يوم")}</td>
                          <td className="p-3">{money(Number(vehicle.daily_rate))}</td>
                          <td className="p-3 font-bold">{money(net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!vehicles.length && (
                    <p className="p-8 text-center text-muted-foreground">{ui("لا توجد مركبات مسجلة في هذا التصنيف.")}{" "}
                      <a className="text-primary underline" href="/vehicles">{ui("إدارة المركبات")}</a>
                    </p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          );
        })}
        <TabsContent value="machinery" className="space-y-5">
          <div className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
            <div><h2 className="font-semibold">{ui("رواتب الآليات الثقيلة")}</h2><p className="mt-1 text-sm text-muted-foreground">{ui("المستحق = أيام الحضور المسجلة في كشف الآليات × الإيجار اليومي · شهر ")}{month}</p></div>
            <div className="flex items-center gap-3"><Badge variant="secondary">{machineryRows().length}{ui(" آلية")}</Badge><Button onClick={() => exportExcel("machinery")} disabled={!machineryRows().length}><Download className="ml-2 h-4 w-4" />{ui("تصدير Excel")}</Button></div>
          </div>
          <Card><CardHeader><CardTitle>{ui("إجمالي مستحق الآليات: ")}{money(machineryRows().reduce((sum, row) => sum + row.total, 0))}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[760px] text-sm"><thead><tr className="border-b bg-muted/40 text-right"><th className="p-3">{ui("الآلية")}</th><th className="p-3">{ui("التصنيف")}</th><th className="p-3">{ui("أيام الحضور")}</th><th className="p-3">{ui("الإيجار اليومي")}</th><th className="p-3">{ui("المستحق")}</th></tr></thead>
              <tbody>{machineryRows().map(({ machine, operatingDays, total: net }) => <tr key={machine.id} className="border-b"><td className="p-3"><b>{machine.name}</b><div className="text-xs text-muted-foreground">{machine.code}{machine.asset_number ? ` · ${machine.asset_number}` : ""}</div></td><td className="p-3">{machine.category || "—"}</td><td className="p-3">{operatingDays}{ui(" يوم")}</td><td className="p-3">{money(Number(machine.daily_rent ?? 0))}</td><td className="p-3 font-bold">{money(net)}</td></tr>)}</tbody>
            </table>{!machineryRows().length && <p className="p-8 text-center text-muted-foreground">{ui("لا توجد آليات نشطة مسجلة. راجع سجل الآليات.")}</p>}</CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open && !deleteSlips.isPending) setDeleteTarget(null); }}>
        <AlertDialogContent dir={direction()}>
          <AlertDialogHeader>
            <AlertDialogTitle>{ui("حذف تقرير القصاصات لشهر ")}{deleteTarget?.month}؟</AlertDialogTitle>
            <AlertDialogDescription>{ui("سيُحذف تقرير القصاصات المحفوظ لهذا الشهر. يبقى مسير الرواتب وسجل الصرف محفوظين.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteSlips.isPending}>{ui("إلغاء")}</AlertDialogCancel>
            <AlertDialogAction disabled={deleteSlips.isPending} onClick={(event) => {
              event.preventDefault();
              if (deleteTarget) deleteSlips.mutate(deleteTarget.revision);
            }}>{deleteSlips.isPending ? ui("جارٍ الحذف…") : ui("حذف التقرير")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={previewRow !== null} onOpenChange={(open) => !open && setPreviewRow(null)}>
        <DialogContent dir={direction()} className="max-h-[95vh] w-[calc(100vw-2rem)] max-w-[680px] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>{ui("قصاصة راتب — ")}{previewRow?.row.employee.full_name}</DialogTitle>
          </DialogHeader>
          {previewRow && (
            <div className="max-h-[78vh] w-full overflow-auto rounded-lg bg-slate-100 p-3 sm:p-5">
              <PayrollSlipPreview row={previewRow.row} month={previewRow.month} />
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={recalculateOpen}
        onOpenChange={(open) => {
          if (!recalculatePayroll.isPending) setRecalculateOpen(open);
        }}
      >
        <DialogContent dir={direction()} className="max-h-[90dvh] space-y-5 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{ui("مراجعة إعادة احتساب مسير ")}{month}</DialogTitle>
          </DialogHeader>
          <p className="text-sm leading-7 text-muted-foreground">{ui("تُحفظ نسخة من المبالغ القديمة، ثم يُعاد المسير للمراجعة والاعتماد. لا يتم صرف الرواتب أو استهلاك أقساط السلف الآن.")}</p>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border p-4">
              <p className="text-xs text-muted-foreground">{ui("الصافي المحفوظ / الحالي")}</p>
              <b className="mt-3 block">{money(total)}</b>
            </div>
            <div className="rounded-xl border p-4">
              <p className="text-xs text-muted-foreground">{ui("الصافي بعد الاحتساب")}</p>
              <b className="mt-3 block">
                {money(recalculatedRows.reduce((sum, row) => sum + row.total, 0))}
              </b>
            </div>
          </div>
          <p className="text-sm">{ui("الموظفون: ")}{recalculatedRows.length}{ui(" · أجور تخصصات:")}{" "}
            {recalculatedRows.filter((row) => row.wage.source === "specialty").length}{ui(" · أجور افتراضية تحتاج مراجعة:")}{" "}
            {recalculatedRows.filter((row) => row.wage.source === "default").length}
          </p>
          <p className="text-sm">{ui("أقساط السلف المقترحة:")}{" "}
            {money(recalculatedRows.reduce((sum, row) => sum + row.advanceDeduction, 0))}
          </p>
          <p className="text-xs leading-6 text-warning">{ui("راجع الأجور الافتراضية قبل التأكيد. اليومي: حضور فعلي فقط، دون WO أو إجازات وعطلات غير معمول بها. الاستقطاع النهائي يُتحقق منه في قاعدة البيانات.")}</p>
          <details className="space-y-3">
            <summary className="cursor-pointer text-sm font-medium">{ui("تدقيق أجور الموظفين قبل إعادة الاحتساب")}</summary>
            <Input
              aria-label={ui("بحث في معاينة إعادة الاحتساب")}
              placeholder={ui("ابحث بالاسم أو رقم الموظف")}
              value={recalculationSearch}
              onChange={(e) => setRecalculationSearch(e.target.value)}
            />
            <div className="max-h-60 overflow-auto rounded-lg border">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr>
                    <th className="p-2">{ui("الموظف / الأجر")}</th>
                    <th className="p-2">{ui("الحضور")}</th>
                    <th className="p-2">{ui("الصافي")}</th>
                  </tr>
                </thead>
                <tbody>
                  {recalculatedRows
                    .filter((row) =>
                      `${row.employee.full_name} ${row.employee.employee_no}`.includes(
                        recalculationSearch,
                      ),
                    )
                    .slice(0, 30)
                    .map((row) => (
                      <tr key={row.employee.id} className="border-t">
                        <td className="p-2">
                          {row.employee.full_name}
                          <p className="mt-1 text-muted-foreground">
                            {row.employee.employee_no} ·{" "}
                            {row.payType === "daily" ? ui("يومي") : ui("شهري")} ·{" "}
                            {money(
                              row.payType === "daily"
                                ? row.wage.dailyRate
                                : row.wage.monthlySalary,
                            )}{" "}
                            ·{" "}
                            {row.wage.source === "default"
                              ? ui("افتراضي يحتاج مراجعة")
                              : row.wage.wageTitle}
                          </p>
                        </td>
                        <td className="p-2">{row.summary.presentDays}</td>
                        <td className="p-2">{money(row.total)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">{ui("تعرض المعاينة أول 30 نتيجة؛ استخدم البحث للوصول إلى أي موظف. يشمل التحديث جميع الموظفين.")}</p>
          </details>
          <Button
            disabled={recalculatePayroll.isPending || query.isFetching || !recalculatedRows.length}
            onClick={() => recalculatePayroll.mutate()}
          >
            {recalculatePayroll.isPending
              ? ui("جارٍ إعادة الاحتساب…")
              : ui("تأكيد إعادة الاحتساب وإرساله للمراجعة")}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
