import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDashboardWindow, computeDashboardHistory,
  computeExecutiveDashboardSummary,
  type DashboardEmployeeRow,
} from "./dashboard-summary.ts";

test("buildDashboardWindow spans previous month when today is in the first 6 days", () => {
  const window = buildDashboardWindow("2026-10-03");
  assert.equal(window.month, "2026-10");
  assert.equal(window.trendDates[0], "2026-09-27");
  assert.equal(window.trendDates[6], "2026-10-03");
  assert.equal(window.windowStartDate, "2026-09-27");
  assert.equal(window.monthEndDate, "2026-11-01");
});

test("computeExecutiveDashboardSummary aggregates attendance, trend across month boundary, overtime, sites, devices, and workshops", () => {
  const employees: DashboardEmployeeRow[] = [
    {
      id: "e1",
      employee_no: "101",
      status: "active",
      pay_type: "monthly",
      salary_type: "monthly",
      site_id: "s1",
      position: "مهندس",
      base_salary: 1500000,
      shifts: { start_time: "08:00:00", end_time: "16:00:00", grace_minutes: 15 },
      wage_rates: null,
    },
    {
      id: "e2",
      employee_no: "102",
      status: "active",
      pay_type: "daily",
      salary_type: "daily",
      site_id: "s2",
      position: "عامل",
      base_salary: null,
      shifts: { start_time: "08:00:00", end_time: "16:00:00", grace_minutes: 15 },
      wage_rates: { title: "عامل", monthly_rate: null, daily_rate: 30000 },
    },
    {
      id: "e3",
      employee_no: "103",
      status: "inactive",
      pay_type: "monthly",
      salary_type: "monthly",
      site_id: null,
      position: "فني",
      base_salary: 900000,
      shifts: null,
      wage_rates: null,
    },
  ];

  const nowMs = Date.parse("2026-10-03T18:00:00+03:00");
  const input: Parameters<typeof computeExecutiveDashboardSummary>[0] = {
    today: "2026-10-03",
    nowMs,
    employees,
    wageRates: [{ title: "عامل", monthly_rate: null, daily_rate: 30000 }],
    logs: [
      // e1 on 2026-09-30 (previous month, inside 7-day trend)
      { employee_no: "101", verify_time: "2026-09-30T07:50:00+03:00", status: 0, source: "device" },
      { employee_no: "101", verify_time: "2026-09-30T16:05:00+03:00", status: 1, source: "device" },
      // e1 today (2026-10-03): late (08:30 > 08:15) + 2h overtime (18:15 vs 16:00 + 15m grace)
      { employee_no: "101", verify_time: "2026-10-03T08:30:00+03:00", status: 0, source: "device" },
      { employee_no: "101", verify_time: "2026-10-03T18:15:00+03:00", status: 1, source: "device", is_suspicious: true },
      // e2 today: incomplete single mobile_self punch
      { employee_no: "102", verify_time: "2026-10-03T08:05:00+03:00", status: 0, source: "mobile_self" },
      { employee_no: "102", verify_time: "2026-10-03T08:06:00+03:00", status: 0, source: "zk_agent" },
    ],
    dayStatuses: [],
    leaveOverrides: [],
    weeklySchedules: [],
    storedOvertime: [],
    suspiciousAttemptsToday: 2,
    sites: [
      { id: "s1", name: "محطة الشعيبة", ctr_code: "CTR-01", status: "active" },
      { id: "s2", name: "محطة الزبير", ctr_code: "CTR-02", status: "active" },
    ],
    reportedSiteIdsToday: ["s1"],
    devices: [
      { id: "d1", name: "جهاز البوابة", status: "active", last_sync_at: "2026-10-03T17:00:00+03:00" },
      { id: "d2", name: "جهاز الورشة", status: "active", last_sync_at: "2026-10-01T10:00:00+03:00" },
      { id: "d3", name: "جهاز قديم", status: "inactive", last_sync_at: null },
    ],
    formsPendingCount: 4,
    tasksToday: { total: 10, completed: 7 },
    penaltiesMonth: [
      { penalty_type: "deduction", executed_at: "2026-10-02T10:00:00Z" },
      { penalty_type: "absence", executed_at: null },
    ],
    workshops: [
      { id: "w1", name: "ورشة اللحام" },
      { id: "w2", name: "ورشة الكهرباء" },
    ],
    workshopMembers: [{ workshop_id: "w1" }, { workshop_id: "w1" }, { workshop_id: "w2" }],
    workshopReportsToday: [{ id: "r1", workshop_id: "w1" }],
    workshopAttendedLinesToday: [{ report_id: "r1" }, { report_id: "r1" }],
  };
  const summary = computeExecutiveDashboardSummary(input);
  const daily = computeExecutiveDashboardSummary({...input, deferHistory:true, logs:input.logs.filter(log=>log.verify_time.startsWith(input.today)),dayStatuses:[],leaveOverrides:[],storedOvertime:[]});
  assert.deepEqual({...daily,...computeDashboardHistory(input)},summary);

  assert.equal(summary.workforce.totalActive, 2);
  assert.equal(summary.workforce.monthlyCount, 1);
  assert.equal(summary.workforce.dailyCount, 1);
  assert.equal(summary.attendanceToday.present, 1);
  assert.equal(summary.attendanceToday.incomplete, 1);
  assert.equal(summary.attendanceToday.absent, 0);
  assert.equal(summary.attendanceToday.late, 1);
  assert.equal(summary.attendanceToday.rate, 50);
  assert.equal(summary.attendanceToday.suspiciousCount, 3);
  assert.equal(summary.attendanceToday.sourceCounts.device, 2);
  assert.equal(summary.attendanceToday.sourceCounts.mobile_self, 1);
  assert.equal(summary.attendanceToday.sourceCounts.zk_agent, 1);

  const sep30 = summary.trend.find((d) => d.date === "2026-09-30");
  assert.equal(sep30?.hasData, true);
  assert.equal(sep30?.present, 1);
  assert.equal(sep30?.rate, 50);

  assert.equal(summary.overtimeThisMonth, 2);
  assert.equal(summary.sites.active, 2);
  assert.equal(summary.sites.reported, 1);
  assert.equal(summary.sites.outstanding.length, 1);
  assert.equal(summary.sites.outstanding[0].ctr_code, "CTR-02");

  assert.equal(summary.devices.connected, 1);
  assert.equal(summary.devices.staleCount, 1);
  assert.equal(summary.devices.inactive, 1);
  assert.equal(summary.devices.items[0].id, "d2"); // stale active prioritized first

  assert.equal(summary.workshops.savedCount, 1);
  assert.equal(summary.workshops.totalRoster, 3);
  assert.equal(summary.workshops.totalPresent, 2);
  assert.equal(summary.workshops.items[0].id, "w2"); // unsaved workshop prioritized first

  assert.equal(summary.penaltiesMonth.total, 2);
  assert.equal(summary.penaltiesMonth.executed, 1);
  assert.equal(summary.penaltiesMonth.pending, 1);
});
