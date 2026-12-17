import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAttendanceDays,
  buildPenaltyAttendanceOverride,
  dailyTotals,
  loadAllRows,
  monthDates,
  reportLeaveDates,
  summarizeDays,
  summarizeAttendancePunches,
} from "./monthly-report.ts";

test("calendar handles leap years, short months, and December", () => {
  assert.equal(monthDates("2024-02").length, 29);
  assert.equal(monthDates("2026-02").length, 28);
  assert.equal(monthDates("2026-09").at(-1), "2026-09-30");
  assert.equal(monthDates("2026-12").at(-1), "2026-12-31");
});

test("report leave dates exclude only Fridays and stay inside the report period", () => {
  const args = ["2026-10-29", "2026-11-08", "2026-11-05", "2026-11-08"] as const;
  assert.deepEqual(reportLeaveDates(...args, false), ["2026-11-05", "2026-11-07"]);
  assert.deepEqual(reportLeaveDates(...args, true), ["2026-11-05", "2026-11-06", "2026-11-07"]);
  assert.deepEqual(reportLeaveDates("2026-11-07", "2026-11-07", "2026-11-01", "2026-12-01", false), ["2026-11-07"]);
  assert.deepEqual(reportLeaveDates("2026-10-01", "2026-10-02", "2026-11-01", "2026-12-01", true), []);
});

test("absence penalties override live punches and show as absent in month summary", () => {
  const override = buildPenaltyAttendanceOverride("absence", "2026-09-01", "عقوبة غياب");
  const days = buildAttendanceDays(
    ["2026-09-01"],
    [{ verify_time: "2026-09-01T08:00:00Z" }, { verify_time: "2026-09-01T17:00:00Z" }],
    [override!],
    "16:00:00",
    "2026-09-01",
  );

  assert.deepEqual(override, {
    work_date: "2026-09-01",
    status: "absent",
    notes: "عقوبة غياب",
    overtime_hours: 0,
  });
  assert.equal(days[0].status, "absent");
  assert.equal(days[0].manual, true);
  assert.equal(summarizeDays(days).absentDays, 1);
});

test("merged punches use first entry and last exit, and manual status takes precedence", () => {
  const days = buildAttendanceDays(
    ["2026-09-01", "2026-09-02", "2026-09-03"],
    [
      { verify_time: "2026-09-01T17:30:00+03:00" },
      { verify_time: "2026-09-01T08:00:00+03:00" },
      { verify_time: "2026-09-02T09:00:00+03:00" },
      { verify_time: "2026-09-01T12:00:00+03:00" },
    ],
    [{ work_date: "2026-09-01", status: "leave", notes: "إجازة معتمدة" }],
    "16:00:00",
    "2026-09-03",
  );
  assert.equal(days[0].check_in, "2026-09-01T08:00:00+03:00");
  assert.equal(days[0].check_out, "2026-09-01T17:30:00+03:00");
  assert.equal(days[0].hours, 9.5);
  assert.equal(days[0].overtime_hours, 1.5);
  assert.equal(days[0].status, "leave");
  assert.equal(days[0].manual, true);
  assert.equal(days[0].notes, "إجازة معتمدة");
  assert.equal(days[1].status, "incomplete");
  assert.equal(days[1].check_in, "2026-09-02T09:00:00+03:00");
  assert.equal(days[1].check_out, null);
  assert.equal(days[1].hours, 0);
  assert.equal(days[2].status, "absent");
  assert.deepEqual(summarizeDays(days), {
    presentDays: 0,
    absentDays: 1,
    leaveDays: 1,
    unpaidLeaveDays: 0,
    holidayDays: 0,
    totalHours: 9.5,
    totalOvertimeHours: 1.5,
    workDays: 3,
  });
});

test("repeated terminal check-ins infer a Baghdad afternoon checkout", () => {
  const first = "2026-09-01T08:00:00+03:00";
  const last = "2026-09-01T12:31:00+03:00";
  const punches = [last, first].map(verify_time => ({ verify_time, status: 0, source: "zk_agent" }));
  const summary = summarizeAttendancePunches(punches, "12:00", 1);
  assert.equal(summary.complete, true);
  assert.equal(summary.event_details.at(-1)?.type, "out");
  assert.equal(summary.overtime_hours.toFixed(2), "0.50");
  const [day] = buildAttendanceDays(["2026-09-01"], punches, [], "16:00", "2026-09-01");
  assert.equal(day.check_in, first);
  assert.equal(day.check_out, last);
  assert.equal(day.hours, 4.52);
  assert.equal(day.hours.toFixed(1), "4.5");
  assert.equal(day.status, "present");
});

test("inference respects short repeats, day boundaries and explicit exits", () => {
  const punch = (time: string, status = 0) => ({ verify_time: "2026-09-01T" + time + ":00+03:00", status });
  assert.equal(summarizeAttendancePunches([punch("08:00"), punch("08:59")]).complete, false);
  assert.equal(summarizeAttendancePunches([punch("08:00"), punch("09:00")]).complete, true);
  assert.equal(summarizeAttendancePunches([punch("11:30"), punch("12:05")]).complete, true);
  assert.equal(summarizeAttendancePunches([punch("23:00"), { verify_time: "2026-09-02T02:00:00+03:00", status: 0 }]).complete, false);
  const explicit = punch("11:45", 1);
  assert.equal(summarizeAttendancePunches([punch("08:00"), explicit, punch("12:31")]).check_out, explicit.verify_time);
  const mobile = { ...punch("11:50"), self_event_type: "check_out" };
  assert.equal(summarizeAttendancePunches([punch("08:00"), mobile, punch("12:31")]).check_out, mobile.verify_time);
});

test("a single device punch shows its recorded time but remains incomplete", () => {
  const days = buildAttendanceDays(
    ["2026-09-01", "2026-09-02"],
    [
      { verify_time: "2026-09-01T08:17:00Z", status: 0, source: "zk_agent" },
      { verify_time: "2026-09-02T16:42:00Z", status: 1, source: "zk_agent" },
    ],
    [],
    "16:00:00",
    "2026-09-02",
  );

  assert.equal(days[0].check_in, "2026-09-01T08:17:00Z");
  assert.equal(days[0].check_out, null);
  assert.equal(days[0].hours, 0);
  assert.equal(days[0].status, "incomplete");
  assert.equal(days[1].check_in, null);
  assert.equal(days[1].check_out, "2026-09-02T16:42:00Z");
  assert.equal(days[1].hours, 0);
  assert.equal(days[1].status, "incomplete");
});

test("future days remain blank, while planned leave and rest remain visible", () => {
  const dates = ["2026-09-16", "2026-09-17", "2026-09-18", "2026-09-19"];
  const days = buildAttendanceDays(
    dates,
    [],
    [
      { work_date: "2026-09-18", status: "leave", notes: null },
      { work_date: "2026-09-19", status: "rest", notes: null },
    ],
    null,
    "2026-09-16",
  );
  assert.deepEqual(
    days.map((d) => d.status),
    ["absent", null, "leave", "rest"],
  );
  assert.equal(summarizeDays(days).absentDays, 1);
  assert.equal(summarizeDays(days).holidayDays, 1);
  assert.equal(dailyTotals(dates, [{ days }], "2026-09-16")[1].absent, null);
  assert.equal(dailyTotals(dates, [{ days }], "2026-09-16")[2].leave, 1);
});

test("removing a manual override restores the punch-derived status", () => {
  const dates = ["2026-09-01"];
  const logs = [{ verify_time: "2026-09-01T08:00:00Z" }];
  const manual = buildAttendanceDays(
    dates,
    logs,
    [{ work_date: dates[0], status: "absent", notes: null }],
    null,
    dates[0],
  );
  const automatic = buildAttendanceDays(dates, logs, [], null, dates[0]);
  assert.equal(manual[0].status, "absent");
  assert.equal(automatic[0].status, "incomplete");
  assert.equal(automatic[0].check_in, "2026-09-01T08:00:00Z");
  assert.equal(automatic[0].manual, false);
});

test("chart counts the supplied filtered employees, including employees with no punches", () => {
  const dates = ["2026-09-01", "2026-09-02"];
  const present = {
    days: buildAttendanceDays(dates, [{ verify_time: "2026-09-01T08:00:00Z" }], [], null, dates[1]),
  };
  const absent = { days: buildAttendanceDays(dates, [], [], null, dates[1]) };
  assert.deepEqual(dailyTotals(dates, [present, absent], dates[1]), [
    { date: dates[0], present: 0, absent: 1, leave: 0 },
    { date: dates[1], present: 0, absent: 2, leave: 0 },
  ]);
  assert.equal(dailyTotals(dates, [present], dates[1])[0].absent, 0);
});

test("pagination reads beyond Supabase's default 1000-row limit", async () => {
  const source = Array.from({ length: 2031 }, (_, id) => ({ id }));
  const ranges: number[][] = [];
  const rows = await loadAllRows(async (from, to) => {
    ranges.push([from, to]);
    return { data: source.slice(from, to + 1), error: null };
  });
  assert.deepEqual(rows, source);
  assert.deepEqual(ranges, [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
});

test("pagination propagates database failures instead of returning a partial report", async () => {
  await assert.rejects(
    loadAllRows(async (from) =>
      from === 0
        ? { data: Array.from({ length: 1000 }, (_, id) => ({ id })), error: null }
        : { data: null, error: { message: "تعذر قراءة البيانات" } },
    ),
    /تعذر قراءة البيانات/,
  );
});

test("mobile checkout completes attendance while overtime requires an approved override", () => {
  const friday = "2026-11-27";
  const punches = [
    { verify_time: friday + "T08:00:00+03:00", source: "mobile_self", self_event_type: "check_in" },
    { verify_time: friday + "T18:00:00+03:00", source: "mobile_self", self_event_type: "check_out" },
  ];
  const [pending] = buildAttendanceDays(
    [friday], punches, [], "16:00", friday, "daily", 0, [],
    [{ employee_id: "e1", work_date: friday, overtime_hours: 2 }],
  );
  const [approved] = buildAttendanceDays(
    [friday], punches,
    [{ work_date: friday, status: "present", notes: null, overtime_hours: 2 }],
    "16:00", friday, "daily",
  );
  assert.equal(pending.status, "present");
  assert.equal(pending.overtime_hours, 0);
  assert.equal(approved.overtime_hours, 2);
});

test("personal report never infers a checkout and excludes unresolved wage days", () => {
 const date="2026-11-30";
 const enter={work_day:date,status:0,verify_time:date+"T08:00:00+03:00"};
 const again={...enter,verify_time:date+"T14:00:00+03:00"};
 const [day]=buildAttendanceDays([date],[enter,again],[],null,date,"monthly",0,[],[],true);
 assert.equal(day.check_out,null);
 assert.equal(day.hours,0);
 for (const state of ["pending","rejected","approved"]){
 const pair=[{...enter,verify_time:date+"T22:00:00+03:00"},{...enter,status:1,verify_time:"2026-12-01T06:00:00+03:00"}];
 const days=buildAttendanceDays([date],[...pair,...pair].map(p=>({...p,review_state:state})),[],"06:00",date);
 const summary=summarizeDays(days);
 assert.equal(summary.presentDays,state==="approved"?1:0);
 assert.equal(summary.absentDays,0);
 assert.equal(summary.totalHours,state==="approved"?8:0);
 assert.equal(summary.totalOvertimeHours,0);
 }
});
