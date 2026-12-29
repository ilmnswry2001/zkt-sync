import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { todayInBaghdad } from "./date-time.ts";
import {
  buildDashboardWindow,
  computeDashboardHistory,
  computeExecutiveDashboardSummary,
  type DashboardDayOverride,
  type DashboardDeviceRow,
  type DashboardEmployeeRow,
  type DashboardLogRow,
  type DashboardPenaltyRow,
  type DashboardSiteRow,
} from "./dashboard-summary.ts";
import {
  type AttendanceDailyOvertime,
  loadAllRows,
  reportLeaveDates,
  type WeeklyShiftSchedule,
} from "./monthly-report.ts";
import type { WageRateCostRow } from "./site-costs.ts";

async function dashboardContext(supabase: SupabaseClient<Database>, userId: string) {
  const [rolesResult, formRoleResult] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.from("form_role_assignments").select("role").eq("user_id", userId).eq("role", "ceo"),
  ]);
  if (rolesResult.error) throw new Error(rolesResult.error.message);
  if (formRoleResult.error) throw new Error(formRoleResult.error.message);

  const isAdmin = (rolesResult.data ?? []).some((item) => item.role === "admin");
  const isCompanyManager = (formRoleResult.data ?? []).some((item) => item.role === "ceo");
  if (!isAdmin && !isCompanyManager) {
    throw new Error("غير مصرح بالوصول إلى لوحة التحكم التنفيذية");
  }

  const today = todayInBaghdad();
  const window = buildDashboardWindow(today);
  const warnings: string[] = [];

  const safe = async <T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      warnings.push(`${label}: ${message}`);
      return fallback;
    }
  };
  const logsFor = (start: string, end: string) =>
    loadAllRows((from, to) =>
      supabase
        .from("attendance_logs")
        .select("employee_no, verify_time, status, source, self_event_type, is_suspicious")
        .gte("verify_time", start)
        .lt("verify_time", end)
        .order("verify_time")
        .order("id")
        .range(from, to),
    ) as Promise<DashboardLogRow[]>;
  const schedules = (daily = false) =>
    safe<WeeklyShiftSchedule[]>(
      "جداول الورديات",
      [],
      () =>
        loadAllRows((from, to) => {
          const query = (supabase as any)
            .from("employee_weekly_schedules")
            .select(
              "employee_id, weekday, start_time, end_time, grace_minutes, effective_from, effective_until",
            )

            .or(
              `effective_until.is.null,effective_until.gte.${daily ? today : window.windowStartDate}`,
            )
            .order("effective_from", { ascending: false })
            .range(from, to);
          return daily
            ? query
                .lte("effective_from", today)
                .eq("weekday", new Date(today + "T00:00:00Z").getUTCDay())
            : query.lt("effective_from", window.windowEndDate);
        }) as Promise<WeeklyShiftSchedule[]>,
    );
  return { today, window, warnings, safe, logsFor, schedules };
}

export const getExecutiveDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { today, window, warnings, safe, logsFor, schedules } = await dashboardContext(
      supabase,
      userId,
    );
    const [
      employees,
      wageRates,
      logs,
      weeklySchedules,
      suspiciousAttemptsToday,
      sites,
      reportedSiteIdsToday,
      devices,
      formsPendingCount,
      tasksToday,
      penaltiesMonth,
      workshops,
      workshopMembers,
      workshopReportsToday,
      workshopAttendedLinesToday,
    ] = await Promise.all([
      loadAllRows((from, to) =>
        supabase
          .from("employees")
          .select(
            "id, employee_no, status, pay_type, salary_type, site_id, position, base_salary, shifts(start_time, end_time, grace_minutes), wage_rates(title, monthly_rate, daily_rate)",
          )
          .order("id")
          .range(from, to),
      ) as Promise<DashboardEmployeeRow[]>,
      safe<WageRateCostRow[]>("تسعيرة الأجور", [], async () => {
        const { data, error } = await supabase
          .from("wage_rates")
          .select("title, monthly_rate, daily_rate");
        if (error) throw new Error(error.message);
        return (data ?? []) as WageRateCostRow[];
      }),
      logsFor(window.todayStart, window.todayEnd),
      schedules(true),
      safe<number>("المحاولات المشبوهة", 0, async () => {
        const { count, error } = await supabase
          .from("attendance_suspicious_attempts")
          .select("id", { count: "exact", head: true })
          .gte("attempted_at", window.todayStart)
          .lt("attempted_at", window.todayEnd);
        if (error) throw new Error(error.message);
        return count ?? 0;
      }),
      safe<DashboardSiteRow[]>("المواقع", [], async () => {
        const { data, error } = await supabase
          .from("sites")
          .select("id, name, ctr_code, status")
          .eq("status", "active")
          .order("name");
        if (error) throw new Error(error.message);
        return (data ?? []) as DashboardSiteRow[];
      }),
      safe<string[]>("تقارير المواقع اليوم", [], async () => {
        const { data, error } = await supabase
          .from("site_daily_reports")
          .select("site_id")
          .eq("report_date", today);
        if (error) throw new Error(error.message);
        return (data ?? []).map((item) => item.site_id);
      }),
      safe<DashboardDeviceRow[]>("الأجهزة", [], async () => {
        const { data, error } = await supabase
          .from("devices")
          .select("id, name, status, last_sync_at")
          .order("name");
        if (error) throw new Error(error.message);
        return (data ?? []) as DashboardDeviceRow[];
      }),
      safe<number>("الاستمارات المعلقة", 0, async () => {
        const { count, error } = await supabase
          .from("forms")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending_execution");
        if (error) throw new Error(error.message);
        return count ?? 0;
      }),
      safe<{ total: number; completed: number }>(
        "مهام الفريق",
        { total: 0, completed: 0 },
        async () => {
          const [totalRes, completedRes] = await Promise.all([
            supabase
              .from("employee_tasks")
              .select("id", { count: "exact", head: true })
              .eq("task_date", today)
              .is("archived_at", null),
            supabase
              .from("employee_tasks")
              .select("id", { count: "exact", head: true })
              .eq("task_date", today)
              .is("archived_at", null)
              .eq("status", "completed"),
          ]);
          if (totalRes.error) throw new Error(totalRes.error.message);
          if (completedRes.error) throw new Error(completedRes.error.message);
          return { total: totalRes.count ?? 0, completed: completedRes.count ?? 0 };
        },
      ),
      safe<DashboardPenaltyRow[]>("العقوبات", [], async () => {
        const { data, error } = await (supabase as any)
          .from("employee_penalties")
          .select("penalty_type, executed_at")
          .gte("penalty_date", window.monthStartDate)
          .lt("penalty_date", window.monthEndDate);
        if (error) throw new Error(error.message);
        return (data ?? []) as DashboardPenaltyRow[];
      }),
      safe<{ id: string; name: string }[]>("الورش اليومية", [], () =>
        loadAllRows((from, to) =>
          supabase
            .from("daily_workshops")
            .select("id, name")
            .eq("is_active", true)
            .order("name")
            .order("id")
            .range(from, to),
        ),
      ),
      safe<{ workshop_id: string }[]>("كوادر الورش", [], () =>
        loadAllRows((from, to) =>
          supabase
            .from("daily_workshop_members")
            .select("workshop_id")
            .eq("is_active", true)
            .order("id")
            .range(from, to),
        ),
      ),
      safe<{ id: string; workshop_id: string }[]>("تقارير الورش", [], () =>
        loadAllRows((from, to) =>
          supabase
            .from("daily_workshop_reports")
            .select("id, workshop_id")
            .eq("report_date", today)
            .order("id")
            .range(from, to),
        ),
      ),
      safe<{ report_id: string }[]>("حضور الورش", [], () =>
        loadAllRows((from, to) =>
          supabase
            .from("daily_workshop_report_lines")
            .select("report_id, daily_workshop_reports!inner(report_date)")
            .eq("daily_workshop_reports.report_date", today)
            .eq("attended", true)
            .order("id")
            .range(from, to),
        ),
      ),
    ]);
    return computeExecutiveDashboardSummary({
      today,
      nowMs: Date.now(),
      employees,
      wageRates,
      logs,
      deferHistory: true,
      dayStatuses: [],
      leaveOverrides: [],
      weeklySchedules,
      storedOvertime: [],
      suspiciousAttemptsToday,
      sites,
      reportedSiteIdsToday,
      devices,
      formsPendingCount,
      tasksToday,
      penaltiesMonth,
      workshops,
      workshopMembers,
      workshopReportsToday,
      workshopAttendedLinesToday,
      warnings,
    });
  });

export const getDashboardHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { today, window, warnings, safe, logsFor, schedules } = await dashboardContext(
      supabase,
      userId,
    );
    const [employees, logs, weeklySchedules, dayStatuses, storedOvertime, leaveForms] =
      await Promise.all([
        loadAllRows((from, to) =>
          supabase
            .from("employees")
            .select(
              "id, employee_no, status, pay_type, salary_type, position, shifts(start_time, end_time, grace_minutes)",
            )
            .order("id")
            .range(from, to),
        ) as Promise<Parameters<typeof computeDashboardHistory>[0]["employees"]>,
        logsFor(window.logStart, window.logEnd),
        schedules(),
        safe<DashboardDayOverride[]>(
          "اعتمادات الحضور",
          [],
          () =>
            loadAllRows((from, to) =>
              supabase
                .from("attendance_day_status")
                .select("employee_id, work_date, status, notes, overtime_hours")
                .gte("work_date", window.windowStartDate)
                .lt("work_date", window.windowEndDate)
                .order("employee_id")
                .order("work_date")
                .range(from, to),
            ) as Promise<DashboardDayOverride[]>,
        ),
        safe<AttendanceDailyOvertime[]>(
          "الإضافي اليومي",
          [],
          () =>
            loadAllRows((from, to) =>
              (supabase as any)
                .from("attendance_daily_overtime")
                .select("employee_id, work_date, overtime_hours")
                .gte("work_date", window.monthStartDate)
                .lt("work_date", window.monthEndDate)
                .range(from, to),
            ) as Promise<AttendanceDailyOvertime[]>,
        ),
        safe<
          {
            employee_id: string;
            work_date: string;
            leave_end_date: string | null;
            reason: string | null;
            leave_type_id: string | null;
          }[]
        >("إجازات الموظفين", [], () =>
          loadAllRows((from, to) =>
            supabase
              .from("forms")
              .select("employee_id, work_date, leave_end_date, reason, leave_type_id")
              .eq("kind", "leave")
              .in("status", ["pending_execution", "executed"])
              .lt("work_date", window.windowEndDate)
              .or(
                `leave_end_date.gte.${window.windowStartDate},and(leave_end_date.is.null,work_date.gte.${window.windowStartDate})`,
              )
              .order("id")
              .range(from, to),
          ),
        ),
      ]);

    const leaveTypeIds = [...new Set(leaveForms.flatMap((form) => form.leave_type_id ?? []))];
    const leaveTypesById = new Map<string, { is_paid: boolean; count_non_working_days: boolean }>();
    if (leaveTypeIds.length) {
      const { data: leaveTypes, error: leaveTypesError } = await supabase
        .from("leave_types")
        .select("id, is_paid, count_non_working_days")
        .in("id", leaveTypeIds);
      if (leaveTypesError) {
        warnings.push(`أنواع الإجازات: ${leaveTypesError.message}`);
      } else {
        for (const item of leaveTypes ?? []) leaveTypesById.set(item.id, item);
      }
    }

    const leaveOverrides: DashboardDayOverride[] = [];
    for (const form of leaveForms) {
      const leaveType = form.leave_type_id ? leaveTypesById.get(form.leave_type_id) : undefined;
      for (const date of reportLeaveDates(
        form.work_date,
        form.leave_end_date ?? form.work_date,
        window.windowStartDate,
        window.windowEndDate,
        leaveType?.count_non_working_days ?? true,
      )) {
        leaveOverrides.push({
          employee_id: form.employee_id,
          work_date: date,
          status: "leave",
          notes: `إجازة ${leaveType?.is_paid === false ? "بدون راتب" : "معتمدة"}: ${form.reason ?? ""}`,
          overtime_hours: 0,
          is_paid: leaveType?.is_paid !== false,
        });
      }
    }
    if (warnings.length) throw new Error(warnings.join(" · "));
    return {
      today,
      ...computeDashboardHistory({
        today,
        employees,
        logs,
        weeklySchedules,
        dayStatuses,
        storedOvertime,
        leaveOverrides,
      }),
    };
  });
