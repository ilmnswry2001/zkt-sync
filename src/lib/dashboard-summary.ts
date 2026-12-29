import {
  addCalendarDays,
  dateKeyInTimeZone,
  instantAtMidnightInTimeZone,
} from "./date-time.ts";
import { getEmployeePayType } from "./employee-pay-type.ts";
import {
  type AttendanceDailyOvertime,
  type AttendancePunch,
  buildAttendanceDays,
  type DayStatus,
  monthDates,
  summarizeAttendancePunches,
  type WeeklyShiftSchedule,
} from "./monthly-report.ts";
import {
  createWageRateTitleMap,
  getEmployeeSiteCost,
  type WageRateCostRow,
} from "./site-costs.ts";

export type DashboardEmployeeRow = {
  id: string;
  employee_no: string;
  status: string;
  pay_type: string | null;
  salary_type: string | null;
  site_id: string | null;
  position: string | null;
  base_salary: number | string | null;
  shifts: {
    start_time: string;
    end_time: string;
    grace_minutes: number | null;
  } | null;
  wage_rates: {
    title: string;
    monthly_rate: number | null;
    daily_rate: number | null;
  } | null;
};

export type DashboardLogRow = AttendancePunch & {
  employee_no: string;
  is_suspicious?: boolean | null;
};

export type DashboardDayOverride = {
  employee_id: string;
  work_date: string;
  status: DayStatus;
  notes: string | null;
  overtime_hours?: number | null;
  is_paid?: boolean;
};

export type DashboardSiteRow = {
  id: string;
  name: string;
  ctr_code: string | null;
  status: string;
};

export type DashboardDeviceRow = {
  id: string;
  name: string;
  status: string;
  last_sync_at: string | null;
};

export type DashboardPenaltyRow = {
  penalty_type: string;
  executed_at: string | null;
};

export type DashboardWorkshopSummaryItem = {
  id: string;
  name: string;
  roster: number;
  present: number;
  saved: boolean;
};

export type ExecutiveDashboardSummary = {
  today: string;
  month: string;
  generatedAt: string;
  workforce: {
    totalActive: number;
    monthlyCount: number;
    dailyCount: number;
    monthlySiteCost: number;
  };
  attendanceToday: {
    present: number;
    absent: number;
    late: number;
    incomplete: number;
    rate: number;
    sourceCounts: {
      device: number;
      mobile_self: number;
      zk_agent: number;
      manual: number;
    };
    suspiciousCount: number;
  };
  trend: {
    date: string;
    present: number;
    total: number;
    rate: number | null;
    hasData: boolean;
  }[];
  overtimeThisMonth: number;
  sites: {
    active: number;
    reported: number;
    missing: number;
    outstanding: { id: string; name: string; ctr_code: string | null }[];
  };
  devices: {
    total: number;
    connected: number;
    staleCount: number;
    inactive: number;
    stale: DashboardDeviceRow[];
    items: (DashboardDeviceRow & { connected: boolean; stale: boolean })[];
  };
  workshops: {
    total: number;
    savedCount: number;
    totalRoster: number;
    totalPresent: number;
    items: DashboardWorkshopSummaryItem[];
  };
  formsPendingCount: number;
  tasksToday: {
    total: number;
    completed: number;
  };
  penaltiesMonth: {
    total: number;
    absence: number;
    deduction: number;
    warning: number;
    executed: number;
    pending: number;
  };
  warnings: string[];
};

export function isDeviceConnected(status: string, lastSyncAt: string | null, nowMs: number) {
  if (status !== "active" || !lastSyncAt) return false;
  const syncTime = new Date(lastSyncAt).getTime();
  return Number.isFinite(syncTime) && nowMs - syncTime <= 86_400_000;
}

export function isLateArrival(
  date: string,
  checkIn: string,
  shiftStart: string,
  shiftEnd: string | null | undefined,
  graceMinutes: number,
) {
  const checkInTime = Date.parse(checkIn);
  let shiftStartTime = Date.parse(`${date}T${shiftStart}+03:00`);
  if (!Number.isFinite(checkInTime) || !Number.isFinite(shiftStartTime)) return false;

  if (shiftEnd && shiftEnd < shiftStart && checkInTime < shiftStartTime) {
    shiftStartTime -= 86_400_000;
  }
  return checkInTime > shiftStartTime + Math.max(0, Number(graceMinutes) || 0) * 60_000;
}

export function buildDashboardWindow(today: string) {
  const month = today.slice(0, 7);
  const trendDates = Array.from({ length: 7 }, (_, index) => addCalendarDays(today, index - 6));
  const monthDateList = monthDates(month);
  const windowStartDate =
    trendDates[0] < monthDateList[0] ? trendDates[0] : monthDateList[0];
  const monthEndDate = addCalendarDays(monthDateList[monthDateList.length - 1], 1);
  const trendEndDate = addCalendarDays(today, 1);
  const windowEndDate = monthEndDate > trendEndDate ? monthEndDate : trendEndDate;

  return {
    today,
    month,
    trendDates,
    monthDateList,
    monthStartDate: monthDateList[0],
    monthEndDate,
    windowStartDate,
    windowEndDate,
    logStart: instantAtMidnightInTimeZone(windowStartDate),
    logEnd: instantAtMidnightInTimeZone(windowEndDate),
    todayStart: instantAtMidnightInTimeZone(today),
    todayEnd: instantAtMidnightInTimeZone(trendEndDate),
  };
}

function groupBy<T, K>(items: T[], getKey: (item: T) => K) {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const key = getKey(item);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return map;
}

export function computeDashboardHistory(input: {
  today: string;
  employees: Pick<DashboardEmployeeRow, "id" | "employee_no" | "status" | "pay_type" | "salary_type" | "position" | "shifts">[];
  logs: DashboardLogRow[];
  dayStatuses: DashboardDayOverride[];
  leaveOverrides: DashboardDayOverride[];
  weeklySchedules: WeeklyShiftSchedule[];
  storedOvertime: AttendanceDailyOvertime[];
}) {
  const window = buildDashboardWindow(input.today);
  const activeEmployees = input.employees.filter((employee) => employee.status === "active");
  const logsByEmployeeNo = groupBy(input.logs, (log) => log.employee_no);
  const overridesByEmployeeId = groupBy(
    [...input.dayStatuses, ...input.leaveOverrides],
    (item) => item.employee_id,
  );
  const schedulesByEmployeeId = groupBy(input.weeklySchedules, (item) => item.employee_id);
  const storedOvertimeByEmployeeId = groupBy(input.storedOvertime, (item) => item.employee_id);
  // 7-day trend across active employees
  const trendPresent = new Array<number>(window.trendDates.length).fill(0);
  const trendHasData = new Array<boolean>(window.trendDates.length).fill(false);

  for (const employee of activeEmployees) {
    const empLogs = (logsByEmployeeNo.get(employee.employee_no) ?? []).filter((log) => {
      const date = dateKeyInTimeZone(log.verify_time);
      return date >= window.trendDates[0] && date <= input.today;
    });
    const empOverrides = (overridesByEmployeeId.get(employee.id) ?? []).filter(
      (item) => item.work_date >= window.trendDates[0] && item.work_date <= input.today,
    );
    if (!empLogs.length && !empOverrides.length) continue;

    const days = buildAttendanceDays(
      window.trendDates,
      empLogs,
      empOverrides,
      employee.shifts?.end_time,
      input.today,
      getEmployeePayType(employee),
      employee.shifts?.grace_minutes ?? 0,
      schedulesByEmployeeId.get(employee.id) ?? [],
      [],
    );
    days.forEach((day, index) => {
      if (day.status === "present") trendPresent[index]++;
      if (day.punches > 0 || day.manual) trendHasData[index] = true;
    });
  }

  const trend = window.trendDates.map((date, index) => ({
    date,
    present: trendPresent[index],
    total: activeEmployees.length,
    rate:
      trendHasData[index] && activeEmployees.length > 0
        ? Math.round((trendPresent[index] / activeEmployees.length) * 100)
        : null,
    hasData: trendHasData[index],
  }));

  // Current month overtime hours across all employees with month activity
  let overtimeThisMonth = 0;
  for (const employee of input.employees) {
    const empLogs = (logsByEmployeeNo.get(employee.employee_no) ?? []).filter((log) => {
      const date = dateKeyInTimeZone(log.verify_time);
      return date >= window.monthStartDate && date < window.monthEndDate;
    });
    const empOverrides = (overridesByEmployeeId.get(employee.id) ?? []).filter(
      (item) => item.work_date >= window.monthStartDate && item.work_date < window.monthEndDate,
    );
    const empStored = storedOvertimeByEmployeeId.get(employee.id) ?? [];
    if (!empLogs.length && !empOverrides.length && !empStored.length) continue;

    const days = buildAttendanceDays(
      window.monthDateList,
      empLogs,
      empOverrides,
      employee.shifts?.end_time,
      input.today,
      getEmployeePayType(employee),
      employee.shifts?.grace_minutes ?? 0,
      schedulesByEmployeeId.get(employee.id) ?? [],
      empStored,
    );
    const empOvertime = Math.round(days.reduce((sum, day) => sum + day.overtime_hours, 0) * 100) / 100;
    overtimeThisMonth += empOvertime;
  }
  overtimeThisMonth = Math.round(overtimeThisMonth * 100) / 100;
  return { trend, overtimeThisMonth };
}

export function computeExecutiveDashboardSummary(input: {
  today: string;
  nowMs: number;
  employees: DashboardEmployeeRow[];
  wageRates: WageRateCostRow[];
  logs: DashboardLogRow[];
  dayStatuses: DashboardDayOverride[];
  leaveOverrides: DashboardDayOverride[];
  weeklySchedules: WeeklyShiftSchedule[];
  storedOvertime: AttendanceDailyOvertime[];
  suspiciousAttemptsToday: number;
  sites: DashboardSiteRow[];
  reportedSiteIdsToday: string[];
  devices: DashboardDeviceRow[];
  formsPendingCount: number;
  tasksToday: { total: number; completed: number };
  penaltiesMonth: DashboardPenaltyRow[];
  workshops: { id: string; name: string }[];
  workshopMembers: { workshop_id: string }[];
  workshopReportsToday: { id: string; workshop_id: string }[];
  workshopAttendedLinesToday: { report_id: string }[];
  warnings?: string[];
  deferHistory?: boolean;
}): ExecutiveDashboardSummary {
  const window = buildDashboardWindow(input.today);
  const wageMap = createWageRateTitleMap(input.wageRates);

  const activeEmployees = input.employees.filter((employee) => employee.status === "active");
  const monthlyCount = activeEmployees.filter((employee) => employee.pay_type !== "daily").length;
  const dailyCount = activeEmployees.length - monthlyCount;
  const monthlySiteCost = activeEmployees
    .filter((employee) => employee.site_id)
    .reduce((sum, employee) => sum + getEmployeeSiteCost(employee, wageMap).monthly, 0);

  const schedulesByEmployeeId = groupBy(input.weeklySchedules, (item) => item.employee_id);

  // Today's attendance breakdown (active employees only, matching getDailyReport filter)
  const todayStartMs = Date.parse(window.todayStart);
  const todayEndMs = Date.parse(window.todayEnd);
  const todayLogs = input.logs.filter((log) => {
    const ms = Date.parse(log.verify_time);
    return ms >= todayStartMs && ms < todayEndMs;
  });
  const todayLogsByPin = groupBy(todayLogs, (log) => log.employee_no);
  const todayWeekday = new Date(`${input.today}T00:00:00Z`).getUTCDay();

  let presentToday = 0;
  let absentToday = 0;
  let incompleteToday = 0;
  let lateToday = 0;

  for (const employee of activeEmployees) {
    const empLogs = todayLogsByPin.get(employee.employee_no) ?? [];
    const weekly = (schedulesByEmployeeId.get(employee.id) ?? [])
      .filter(
        (item) =>
          item.weekday === todayWeekday &&
          item.effective_from <= input.today &&
          (item.effective_until == null || item.effective_until >= input.today),
      )
      .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
    const shift = weekly ?? employee.shifts;
    const summary = summarizeAttendancePunches(
      empLogs,
      shift?.end_time,
      shift?.grace_minutes ?? 0,
    );
    if (summary.complete) {
      presentToday++;
    } else if (summary.has_punch) {
      incompleteToday++;
    } else {
      absentToday++;
    }
    if (
      summary.check_in &&
      shift?.start_time &&
      isLateArrival(
        input.today,
        summary.check_in,
        shift.start_time,
        shift.end_time,
        shift.grace_minutes ?? 0,
      )
    ) {
      lateToday++;
    }
  }

  const sourceCounts = { device: 0, mobile_self: 0, zk_agent: 0, manual: 0 };
  let suspiciousTodayLogs = 0;
  for (const log of todayLogs) {
    if (log.is_suspicious) suspiciousTodayLogs++;
    if (log.source === "mobile_self") sourceCounts.mobile_self++;
    else if (log.source === "zk_agent" || log.source === "zkteco_auto_agent") sourceCounts.zk_agent++;
    else if (log.source === "manual") sourceCounts.manual++;
    else sourceCounts.device++;
  }

  const { trend, overtimeThisMonth } = input.deferHistory
    ? { trend: [], overtimeThisMonth: 0 }
    : computeDashboardHistory(input);

  // Sites summary
  const activeSites = input.sites.filter((site) => site.status === "active");
  const activeSiteIds = new Set(activeSites.map((site) => site.id));
  const reportedSiteIds = new Set(
    input.reportedSiteIdsToday.filter((siteId) => activeSiteIds.has(siteId)),
  );
  const outstandingSites = activeSites
    .filter((site) => !reportedSiteIds.has(site.id))
    .map(({ id, name, ctr_code }) => ({ id, name, ctr_code }));

  // Devices health
  const deviceItems = input.devices
    .map((device) => {
      const connected = isDeviceConnected(device.status, device.last_sync_at, input.nowMs);
      const stale = device.status === "active" && !connected;
      return { ...device, connected, stale };
    })
    .sort((a, b) => Number(b.stale) - Number(a.stale) || a.name.localeCompare(b.name, "ar"));
  const staleDevices = deviceItems.filter((device) => device.stale);
  const activeDeviceCount = deviceItems.filter((device) => device.status === "active").length;
  const connectedDevices = activeDeviceCount - staleDevices.length;
  const inactiveDevices = deviceItems.length - activeDeviceCount;

  // Workshops today
  const rosterByWorkshop = new Map<string, number>();
  for (const member of input.workshopMembers) {
    rosterByWorkshop.set(member.workshop_id, (rosterByWorkshop.get(member.workshop_id) ?? 0) + 1);
  }
  const presentByReport = new Map<string, number>();
  for (const line of input.workshopAttendedLinesToday) {
    presentByReport.set(line.report_id, (presentByReport.get(line.report_id) ?? 0) + 1);
  }
  const reportByWorkshop = new Map(
    input.workshopReportsToday.map((report) => [report.workshop_id, report.id]),
  );
  const workshopItems = input.workshops
    .map((workshop) => {
      const reportId = reportByWorkshop.get(workshop.id);
      return {
        id: workshop.id,
        name: workshop.name,
        roster: rosterByWorkshop.get(workshop.id) ?? 0,
        saved: !!reportId,
        present: reportId ? (presentByReport.get(reportId) ?? 0) : 0,
      };
    })
    .sort((a, b) => Number(a.saved) - Number(b.saved) || a.name.localeCompare(b.name, "ar"));

  // Penalties summary
  let absence = 0;
  let deduction = 0;
  let warning = 0;
  let executed = 0;
  let pending = 0;
  for (const row of input.penaltiesMonth) {
    if (row.penalty_type === "absence") absence++;
    else if (row.penalty_type === "deduction") deduction++;
    else if (row.penalty_type === "warning") warning++;
    if (row.executed_at) executed++;
    else pending++;
  }

  return {
    today: input.today,
    month: window.month,
    generatedAt: new Date(input.nowMs).toISOString(),
    workforce: {
      totalActive: activeEmployees.length,
      monthlyCount,
      dailyCount,
      monthlySiteCost,
    },
    attendanceToday: {
      present: presentToday,
      absent: absentToday,
      late: lateToday,
      incomplete: incompleteToday,
      rate:
        activeEmployees.length > 0
          ? Math.round((presentToday / activeEmployees.length) * 100)
          : 0,
      sourceCounts,
      suspiciousCount: suspiciousTodayLogs + input.suspiciousAttemptsToday,
    },
    trend,
    overtimeThisMonth,
    sites: {
      active: activeSites.length,
      reported: reportedSiteIds.size,
      missing: outstandingSites.length,
      outstanding: outstandingSites,
    },
    devices: {
      total: deviceItems.length,
      connected: connectedDevices,
      staleCount: staleDevices.length,
      inactive: inactiveDevices,
      stale: staleDevices.map(({ id, name, status, last_sync_at }) => ({
        id,
        name,
        status,
        last_sync_at,
      })),
      items: deviceItems,
    },
    workshops: {
      total: workshopItems.length,
      savedCount: workshopItems.filter((item) => item.saved).length,
      totalRoster: workshopItems.reduce((sum, item) => sum + item.roster, 0),
      totalPresent: workshopItems.reduce((sum, item) => sum + item.present, 0),
      items: workshopItems,
    },
    formsPendingCount: input.formsPendingCount,
    tasksToday: input.tasksToday,
    penaltiesMonth: {
      total: input.penaltiesMonth.length,
      absence,
      deduction,
      warning,
      executed,
      pending,
    },
    warnings: input.warnings ?? [],
  };
}
