import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const { PGlite } = await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
test("out of plan review, permissions and shift boundary", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const one = async (sql) => (await db.query(sql)).rows[0];
  await db.exec(`
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql as $$select '${id(1)}'::uuid$$;
create function public.current_employee_id() returns uuid language sql as $$select '${id(2)}'::uuid$$;
create function public.is_admin(uuid) returns boolean language sql as $$select current_setting('test.role')='admin'$$;
create function public.has_role(uuid,text) returns boolean language sql as $$select current_setting('test.role')=$2$$;
create function public.erp_finance_access() returns boolean language sql as $$select current_setting('test.role')='admin'$$;
create table sites(id uuid primary key);create table devices(id uuid primary key);
create table employees(id uuid primary key,employee_no text, full_name text,shift_id uuid);
create table shifts(id uuid primary key,start_time time,end_time time);
create table attendance_logs(id uuid primary key default gen_random_uuid(),employee_id uuid,employee_no text,device_id uuid,verify_time timestamptz,site_id uuid,status int,self_event_type text,source text default 'device',is_suspicious boolean,device_info jsonb);
create table site_work_plans(id uuid primary key,site_id uuid,request_date date,status text,assigned_staff jsonb,created_at timestamptz default now());
create table employee_weekly_schedules(id uuid,employee_id uuid,start_time time,end_time time,weekday int,effective_from date,effective_until date);
create table payroll_runs(month date,status text);
create table attendance_day_status(employee_id uuid,work_date date,status text);
insert into employees values('${id(2)}','123','Test','${id(3)}');
insert into shifts values('${id(3)}','22:00','06:00'),('${id(7)}','08:00','16:00');
insert into sites values('${id(4)}');
insert into site_work_plans values('${id(5)}','${id(4)}','2026-11-30','finalized','[]');
set test.role='employee';
`);
  const check = await readFile(new URL("./punch-review-readonly.sql", import.meta.url), "utf8");
  assert.equal((await one(check)).trigger_enabled, false);
  await db.exec(
    await readFile(
      new URL("../migrations/20261217140000_punch_review.sql", import.meta.url),
      "utf8",
    ),
  );
  assert.equal((await one(check)).trigger_enabled, true);
  assert.equal((await one(check)).unsafe_write, false);
  await db.exec(`alter table employees add column attendance_device_id text, add column position text;
    update employees set attendance_device_id='0042', position='Test role' where id='${id(2)}'`);
  const identityCheck = await readFile(new URL("./month-report-device-readonly.sql", import.meta.url), "utf8");
  assert.equal((await one(identityCheck)).monthly_device_identity, "READY");
  await db.exec(await readFile(new URL("../migrations/20261217220000_month_report_device_identity.sql", import.meta.url), "utf8"));
  assert.equal((await one(identityCheck)).monthly_device_identity, "APPLIED");
  const punch = (date, status = 0) =>
    db.exec(
      `insert into attendance_logs(employee_id,employee_no,site_id,verify_time,status) values('${id(2)}','123','${id(4)}','${date}+03',${status})`,
    );
  await db.exec(`insert into published_plan_shifts values('${id(5)}','${id(7)}')`);
  await punch("2026-11-30 21:50");
  assert.equal((await one("select state from punch_reviews")).state, "unavailable");
  await db.exec(`insert into published_plan_shifts values('${id(5)}','${id(3)}')`);
  await punch("2026-11-30 22:00");
  await punch("2026-11-30 22:00");
  await punch("2026-12-01 06:00", 1);
  assert.equal((await one("select count(*)::int n from punch_notices")).n, 1);
  const r = await one("select id,work_day::text d from punch_reviews where state='pending'");
  assert.equal(r.d, "2026-11-30");
  const report = async (n) => one(`select personal_punch_month('${id(n)}','2026-11-01') r`);
  assert.equal((await report(2)).r.logs.length, 4);
  assert.equal((await report(2)).r.device_id, "0042");
  assert.equal((await report(2)).r.position, "Test role");
  await assert.rejects(report(1), /مخوّل/);
  const decide = (reason = "verified") =>
    db.exec(`select decide_plan_punch('${r.id}',true,'${reason}')`);
  await assert.rejects(decide(), /مخوّل/);
  await db.exec("set role authenticated");
  await assert.rejects(
    db.exec("update public.punch_reviews set state='approved'"),
    /permission denied/,
  );
  await assert.rejects(db.exec("delete from public.punch_notices"), /permission denied/);
  await db.exec("reset role");
  await db.exec("set test.role='admin';insert into payroll_runs values('2026-11-01','approved')");
  await assert.rejects(decide(), /مقفل/);
  await db.exec("update payroll_runs set status='draft'");
  await assert.rejects(decide(" "), /سبب/);
  await decide();
  await assert.rejects(decide(), /معلّقة/);
  await punch("2026-12-01 06:00", 1);
  assert.equal((await one("select count(*)::int n from punch_notices")).n, 2);
  assert.equal(
    (
      await one(
        "select count(*)::int n from reviewed_payroll_logs('2026-11-01 00:00+03','2026-12-01 00:00+03') where review_state='approved'",
      )
    ).n,
    4,
  );
  const verifyDay = await readFile(
    new URL("./plan-work-day-readonly.sql", import.meta.url),
    "utf8",
  );
  assert.equal((await one(verifyDay)).plan_work_day, "READY");
  await db.exec(
    await readFile(
      new URL("../migrations/20261217210000_exact_plan_work_day.sql", import.meta.url),
      "utf8",
    ),
  );
  assert.equal((await one(verifyDay)).plan_work_day, "APPLIED");
  await punch("2026-12-01 22:00");
  await punch("2026-12-01 22:00");
  assert.deepEqual(
    await one(
      "select count(*)::int n, min(state) state from punch_reviews where work_day='2026-12-01'",
    ),
    { n: 1, state: "unavailable" },
  );
  assert.equal((await one("select count(*)::int n from punch_notices")).n, 2);
  await db.exec(`insert into site_work_plans values('${id(90)}','${id(4)}','2026-12-01','finalized','[]');
    insert into published_plan_shifts values('${id(90)}','${id(3)}')`);
  await punch("2026-12-01 22:20");
  await db.exec(
    "select decide_plan_punch(id,false,'reason') from punch_reviews where state='pending'",
  );
  assert.equal(
    (
      await one(
        "select state from punch_reviews where work_day='2026-12-01' and plan_id is not null",
      )
    ).state,
    "rejected",
  );
  await db.exec(`update site_work_plans set assigned_staff='[{"employees":[{"id":"${id(2)}"}]}]'`);
  await punch("2026-11-30 22:00");
  assert.equal(
    (await one("select count(*)::int n from punch_reviews where work_day='2026-11-30'")).n,
    2,
  );
  await db.exec("update site_work_plans set request_date='2026-12-02' where id='" + id(90) + "'");
  await punch("2026-12-02 22:00");
  assert.equal(
    (await one("select state from punch_reviews where work_day='2026-12-02'")).state,
    "planned",
  );
});
