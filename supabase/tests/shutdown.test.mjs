import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
test("shutdown isolation, immutable decisions, role and adjacent punch checks", async () => {
  const db = new PGlite();
  const uuid = (n) => "'00000000-0000-0000-0000-00000000000" + n + "'";
  await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql as $$select ${uuid(1)}::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 create function is_admin(uuid) returns boolean language sql as $$select false$$;
 create function has_role(uuid,text) returns boolean language sql as $$select current_setting('app.hr')='yes'$$;
 create table employees(id uuid,full_name text,employee_no text);
 create table devices(id uuid);
 create table attendance_logs(id uuid,employee_id uuid,device_id uuid,verify_time timestamptz);
 insert into employees values(${uuid(2)},'Demo','50');insert into devices values(${uuid(3)});
 insert into attendance_logs values(${uuid(4)},${uuid(2)},${uuid(3)},'2026-12-31 05:00+03'),(${uuid(5)},${uuid(2)},${uuid(3)},'2027-01-01 05:00+03'),(${uuid(6)},${uuid(2)},${uuid(3)},'2027-01-01 13:30+03');
 grant usage on schema auth to authenticated;grant select on employees,devices,attendance_logs to authenticated;`);
  await db.exec(
    readFileSync(
      new URL("../migrations/20261230190000_shutdown_report.sql", import.meta.url),
      "utf8",
    ),
  );
  const insert = (day, n) =>
    `insert into shutdown_reviews(work_day,employee_id,action,shift,reason,devices,punches) values('${day}',${uuid(2)},'approve','double','checked',array[${uuid(3)}]::uuid[],array[${uuid(n)},${uuid(n + 1)}]::uuid[])`;
  await db.exec("set role authenticated;set app.hr='no'");
  await assert.rejects(db.exec(insert("2026-12-31", 4)), /غير مخول/);
  await db.exec("set app.hr='yes'");
  await db.exec(insert("2026-12-31", 4));
  await assert.rejects(db.exec(insert("2026-12-31", 4)), /تغير القرار/);
  await assert.rejects(db.exec(insert("2027-01-01", 5)), /بصمة معتمدة/);
  await assert.rejects(db.exec("delete from shutdown_reviews"), /permission denied/);
  assert.equal(
    (await db.query("select extra_hours from shutdown_reviews")).rows[0].extra_hours,
    20,
  );
  assert.equal((await db.query("select count(*)::int n from attendance_logs")).rows[0].n, 3);
  await db.close();
});
