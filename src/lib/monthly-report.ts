import { dateKeyInTimeZone, instantAtTimeInTimeZone } from "./date-time.ts";

export type DayStatus = "present" | "absent" | "leave" | "holiday" | "rest";
export type ComputedStatus = DayStatus | "incomplete" | "pending" | "rejected";
export type PayType = "daily" | "monthly";

export const FRIDAY_OVERTIME_HOURS = 10;

export type AttendancePunch = {
  work_day?: string;
  review_state?: string | null;
  verify_time: string;
  status?: number | null;
  source?: string | null;
  self_event_type?: string | null;
};

export function summarizeAttendancePunches(
  punches: AttendancePunch[],
  shiftEnd?: string | null,
  graceMinutes = 0,
  strict = false,
) {
  const ordered = [...new Map(punches.map(p => [JSON.stringify([Date.parse(p.verify_time), p.self_event_type ?? p.status]),p])).values()].sort((a, b) => Date.parse(a.verify_time) - Date.parse(b.verify_time));
  const events = ordered.map((punch) => {
    if (punch.self_event_type === "check_in") return { punch, type: "in" as const };
    if (punch.self_event_type === "check_out") return { punch, type: "out" as const };
    switch (punch.status) {
      case 0: return { punch, type: "in" as const };
      case 1: return { punch, type: "out" as const };
      case 2: return { punch, type: "break_out" as const };
      case 3: return { punch, type: "break_in" as const };
      case 4: return { punch, type: "overtime_in" as const };
      case 5: return { punch, type: "overtime_out" as const };
      default: return { punch, type: null };
    }
  });
  const hasStructuredEvents = strict || events.some(({ punch }) => punch.status != null || punch.self_event_type != null);
  let inferredCheckout = false;
  const last = events.at(-1);
  // Some terminals report every punch as check-in. Interpret only the final
  // device punch, leaving explicit exits, breaks and mobile events intact.
  if (!strict && events.length >= 2 && last && events.every(({ punch }) =>
    punch.status === 0 && !punch.self_event_type && punch.source !== "mobile_self" && punch.source !== "manual"
  )) {
    const firstTime = events[0].punch.verify_time;
    const lastTime = last.punch.verify_time;
    const date = dateKeyInTimeZone(firstTime);
    if (date === dateKeyInTimeZone(lastTime)) {
      const start = Date.parse(firstTime), end = Date.parse(lastTime);
      const noon = Date.parse(instantAtTimeInTimeZone(date, "12:00"));
      if (end - start >= 3600000 || (start < noon && end >= noon)) {
        last.type = "out";
        inferredCheckout = true;
      }
    }
  }
  const pairs = (inType: string, outType: string) => {
    const pending: string[] = [];
    const result: [string, string][] = [];
    for (const { punch, type } of events) {
      if (type === inType) pending.push(punch.verify_time);
      else if (type === outType && pending.length) result.push([pending.shift()!, punch.verify_time]);
    }
    return result;
  };

  // Legacy/manual records without a punch state can only use first/last when both exist.
  const attendancePairs = hasStructuredEvents
    ? pairs("in", "out")
    : ordered.length >= 2 ? [[ordered[0].verify_time, ordered.at(-1)!.verify_time] as [string, string]] : [];
  const breakPairs = hasStructuredEvents ? pairs("break_out", "break_in") : [];
  const overtimePairs = hasStructuredEvents ? pairs("overtime_in", "overtime_out") : [];
  const checkIn = hasStructuredEvents
    ? events.find(({ type }) => type === "in")?.punch.verify_time ?? null
    : ordered[0]?.verify_time ?? null;
  const checkOut = hasStructuredEvents
    ? [...events].reverse().find(({ type }) => type === "out")?.punch.verify_time ?? null
    : ordered.length > 1 ? ordered.at(-1)!.verify_time : null;
  const overlapHours = (start: string, end: string, intervalStart: string, intervalEnd: string) =>
    Math.max(0, Math.min(Date.parse(end), Date.parse(intervalEnd)) - Math.max(Date.parse(start), Date.parse(intervalStart))) / 3600000;
  let hours = attendancePairs.reduce((sum, [start, end]) => sum + (Date.parse(end) - Date.parse(start)) / 3600000, 0);
  for (const [breakStart, breakEnd] of breakPairs) {
    hours -= attendancePairs.reduce((sum, [start, end]) => sum + overlapHours(start, end, breakStart, breakEnd), 0);
  }

  const shiftEndAt = shiftEnd && checkOut
    ? instantAtTimeInTimeZone(dateKeyInTimeZone(checkOut), shiftEnd)
    : null;
  let overtime = overtimePairs.reduce((sum, [start, end]) => {
    const billableStart = shiftEndAt ? Math.max(Date.parse(start), Date.parse(shiftEndAt)) : Date.parse(start);
    return sum + Math.max(0, Date.parse(end) - billableStart) / 3600000;
  }, 0);
  if (attendancePairs.length && !overtimePairs.length && checkOut && shiftEndAt) {
    overtime = Math.max(0, (Date.parse(checkOut) - Date.parse(shiftEndAt)) / 3600000 - Math.max(0, graceMinutes) / 60);
  }
  return {
    inferred_checkout: inferredCheckout,
    check_in: checkIn,
    check_out: checkOut,
    hours: Math.max(0, hours),
    overtime_hours: Math.max(0, overtime),
    complete: attendancePairs.length > 0,
    has_punch: ordered.length > 0,
    punches: ordered.length,
    event_details: events.map(({ punch, type }) => ({ verify_time: punch.verify_time, type })),
  };
}

export type AttendanceDay = {
  date: string;
  check_in: string | null;
  check_out: string | null;
  hours: number;
  overtime_hours: number;
  status: ComputedStatus | null;
  manual: boolean;
  notes: string | null;
  punches: number;
  is_paid_leave?: boolean;
};

export type WeeklyShiftSchedule = {
  employee_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  effective_from: string;
  effective_until: string | null;
};

export type AttendanceDailyOvertime = {
  employee_id: string;
  work_date: string;
  overtime_hours: number;
};

export function buildPenaltyAttendanceOverride(
  penaltyType: "absence" | "deduction" | "warning",
  workDate: string,
  notes?: string | null,
) {
  if (penaltyType !== "absence") return null;

  return {
    work_date: workDate,
    status: "absent" as const,
    notes: (notes ?? "عقوبة غياب").trim() || "عقوبة غياب",
    overtime_hours: 0,
  };
}

export function monthDates(month: string) {
  const [year, number] = month.split("-").map(Number);
  const total = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function buildAttendanceDays(
  dates: string[],
  logs: AttendancePunch[],
  overrides: {
    work_date: string;
    status: DayStatus;
    notes: string | null;
    overtime_hours?: number | null;
    is_paid?: boolean;
  }[],
  shiftEnd: string | null | undefined,
  today: string,
  payType: PayType = "monthly",
  graceMinutes = 0,
  weeklySchedules: WeeklyShiftSchedule[] = [],
  storedOvertime: AttendanceDailyOvertime[] = [],
  personal = false,
): AttendanceDay[] {
  const byDay = new Map<string, AttendancePunch[]>();
  for (const log of logs) {
    // UTC string slicing shifted Baghdad after-midnight punches into the previous wage day;
    // assign a punch to the company's civil date before attendance and payroll are counted.
    const date = log.work_day ?? dateKeyInTimeZone(log.verify_time);
    const dayPunches = byDay.get(date) ?? [];
    dayPunches.push(log);
    byDay.set(date, dayPunches);
  }
  const manualDays = new Map(overrides.map((day) => [day.work_date, day]));
  const officialHolidays = new Set(overrides.filter((day) => day.status === "holiday").map((day) => day.work_date));
  const storedOvertimeByDate = new Map(storedOvertime.map((item) => [item.work_date, item.overtime_hours]));
  return dates.map((date) => {
    const raw = byDay.get(date) ?? [];
    const times = raw.filter(p => p.review_state !== "pending" && p.review_state !== "rejected");
    const approved = times.some(p => p.review_state === "approved");
    const review = raw.some(p => p.review_state === "pending") ? "pending" : "rejected";
    if (raw.length && !times.length) {
      const original = summarizeAttendancePunches(raw, null, 0, true);
      return { date, check_in: original.check_in, check_out: original.check_out,
        hours: 0, overtime_hours: 0, status: review as ComputedStatus, manual: false,
        notes: null, punches: raw.length };
    }
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const schedule = weeklySchedules
      .filter((item) => item.weekday === weekday && item.effective_from <= date &&
        (item.effective_until == null || item.effective_until >= date))
      .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
    const attendance = summarizeAttendancePunches(
      times,
      schedule?.end_time ?? shiftEnd,
      schedule?.grace_minutes ?? graceMinutes,
      personal || approved,
    );
    const complete = attendance.complete;
    const friday = isFriday(date);
    const dailyRestDay = payType === "daily" && (friday || officialHolidays.has(date));
    const override = manualDays.get(date);
    const manualOvertime = Number(override?.overtime_hours ?? 0);
    // A mobile checkout completes attendance. Its overtime comes from an approved override.
    const hasMobileCheckout = times.some((punch) =>
      punch.source === "mobile_self" && punch.self_event_type !== "check_in");
    const overtimeAttendance = hasMobileCheckout
      ? summarizeAttendancePunches(
          times.filter((punch) => punch.source !== "mobile_self" || punch.self_event_type === "check_in"),
          schedule?.end_time ?? shiftEnd,
          schedule?.grace_minutes ?? graceMinutes,
        )
      : attendance;
    const calculatedOvertime = approved || times.length !== raw.length || hasMobileCheckout || attendance.inferred_checkout
      ? undefined
      : storedOvertimeByDate.get(date);
    let overtime = manualOvertime > 0
      ? manualOvertime
      : complete
        ? calculatedOvertime == null ? overtimeAttendance.overtime_hours : Number(calculatedOvertime)
        : 0;
    // دوام فعلي يوم الجمعة يُمنح 10 ساعات وقت إضافي لأي موظف
    if (friday && overtimeAttendance.complete && manualOvertime <= 0) overtime = FRIDAY_OVERTIME_HOURS;
    if (dailyRestDay && !complete) overtime = 0;
    const hasAnyPunch = attendance.has_punch;
    const auto: ComputedStatus | null =
      date > today
        ? null
        : hasAnyPunch
          ? complete ? "present" : "incomplete"
          : friday
            ? "rest"
            : date <= today
              ? "absent"
              : null;
    return {
      date,
      check_in: attendance.check_in,
      check_out: attendance.check_out,
      hours: Math.round(attendance.hours * 100) / 100,
      overtime_hours: Math.max(0, Math.round(overtime * 100) / 100),
      status: approved ? "present" : dailyRestDay && date <= today
        ? hasAnyPunch ? auto : officialHolidays.has(date) ? "holiday" : "rest"
        : override?.status ?? auto,
      manual: !!override,
      notes: override?.notes ?? null,
      punches: attendance.punches,
      is_paid_leave: override?.status === "leave" ? override.is_paid !== false : undefined,
    };
  });
}

export const isFriday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 5;

export function payrollAttendancePenalties<T extends { penalty_type: string; penalty_date: string }>(
  penalties: T[],
  payType: PayType,
  overrides: { work_date: string; status: string }[],
): T[] {
  if (payType !== "daily") return penalties;
  const holidays = new Set(overrides.filter((day) => day.status === "holiday").map((day) => day.work_date));
  return penalties.filter((penalty) => penalty.penalty_type !== "absence" ||
    (!isFriday(penalty.penalty_date) && !holidays.has(penalty.penalty_date)));
}

export const roundMoney = (value: number) =>
  Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;

export function summarizeDays(days: AttendanceDay[]) {
  const summary = {
    presentDays: days.filter((d) => d.status === "present").length,
    absentDays: days.filter((d) => d.status === "absent").length,
    leaveDays: days.filter((d) => d.status === "leave").length,
    unpaidLeaveDays: days.filter((d) => d.status === "leave" && d.is_paid_leave === false).length,
    holidayDays: days.filter((d) => d.status === "holiday" || d.status === "rest").length,
    totalHours: Math.round(days.reduce((sum, d) => sum + d.hours, 0) * 100) / 100,
    totalOvertimeHours: Math.round(days.reduce((sum, d) => sum + d.overtime_hours, 0) * 100) / 100,
    workDays: days.length,
  } as {
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    unpaidLeaveDays: number;
    holidayDays: number;
    totalHours: number;
    totalOvertimeHours: number;
    workDays: number;
    incompleteDays?: number;
    woDays?: number;
    fridayDays?: number;
  };
  Object.defineProperties(summary, {
    incompleteDays: {
      value: days.filter((d) => d.status === "incomplete").length,
      enumerable: false,
    },
    woDays: {
      value: days.filter((d) => isFriday(d.date) && d.status === "rest").length,
      enumerable: false,
    },
    fridayDays: { value: days.filter((d) => isFriday(d.date)).length, enumerable: false },
  });
  return summary;
}

// احتساب الأجر الموحد: الشهري يُقسم على أيام الشهر ويضم الحضور وWO والعطل المعتمدة؛ اليومي يُحتسب على الحضور المكتمل فقط.
export function calculatePayroll(options: {
  payType: PayType;
  monthlySalary: number;
  dailyRate: number;
  daysInMonth: number;
  summary: ReturnType<typeof summarizeDays>;
  holidayDays?: number;
  overtimeHourlyRate?: number;
  additions?: number;
  deductions?: number;
}) {
  const {
    payType,
    monthlySalary,
    dailyRate,
    daysInMonth,
    summary,
    holidayDays = 0,
    overtimeHourlyRate = 0,
    additions = 0,
    deductions = 0,
  } = options;
  const isDaily = payType === "daily";
  const dayRate = isDaily
    ? dailyRate
    : daysInMonth
      ? Math.round((monthlySalary / daysInMonth) * 100) / 100
      : 0;
  const woDays = isDaily ? 0 : (summary.woDays ?? 0);
  const workedDays = summary.presentDays;
  const paidHolidays = isDaily ? 0 : Math.max(0, holidayDays);
  const paidLeaveDays = isDaily ? 0 : summary.leaveDays - summary.unpaidLeaveDays;
  const paidDays = workedDays + woDays + paidHolidays + paidLeaveDays;
  const overtimePay = roundMoney(summary.totalOvertimeHours * Math.max(0, overtimeHourlyRate));
  const basePay = roundMoney(dayRate * paidDays);
  // سابقاً كانت صفحات الرواتب تعيد جمع الأساسي والإضافي والإضافات والخصومات كلٌ بطريقته؛ أصبحت المعادلة هنا مصدراً واحداً لمنع اختلاف صافي الراتب بين التقارير.
  const grossPay = roundMoney(basePay + overtimePay);
  const additionsTotal = roundMoney(additions);
  const deductionsTotal = roundMoney(Math.max(0, deductions));
  return {
    payType,
    dayRate,
    workedDays,
    woDays,
    holidayDays: paidHolidays,
    leaveDays: paidLeaveDays,
    unpaidLeaveDays: summary.unpaidLeaveDays,
    paidDays,
    overtimeHours: summary.totalOvertimeHours,
    overtimePay,
    basePay,
    grossPay,
    additions: additionsTotal,
    deductions: deductionsTotal,
    netPay: roundMoney(grossPay + additionsTotal - deductionsTotal),
  };
}

export function dailyTotals(dates: string[], rows: { days: AttendanceDay[] }[], today: string) {
  return dates.map((date, index) => {
    const days = rows.map((row) => row.days[index]);
    const hasStatus = days.some((day) => day.status !== null);
    const count = (status: DayStatus) =>
      date > today && !hasStatus ? null : days.filter((day) => day.status === status).length;
    return { date, present: count("present"), absent: count("absent"), leave: count("leave") };
  });
}

export function reportLeaveDates(
  start: string,
  end: string,
  reportStart: string,
  reportEndExclusive: string,
  countNonWorkingDays: boolean,
): string[] {
  const dates: string[] = [];
  const day = new Date(`${start > reportStart ? start : reportStart}T00:00:00Z`);
  for (
    let date = day.toJSON()?.slice(0, 10);
    date && date <= end && date < reportEndExclusive;
    day.setUTCDate(day.getUTCDate() + 1), date = day.toJSON()?.slice(0, 10)
  ) {
    if (countNonWorkingDays || day.getUTCDay() !== 5) dates.push(date);
  }
  return dates;
}

export async function loadAllRows<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const rows: T[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}
