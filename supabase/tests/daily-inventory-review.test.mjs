import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const { PGlite } = await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");

test("inventory decisions use the actual report, current authority and immutable daily prices", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = (s) => db.exec(s);
  const query = async (s, args = []) => (await db.query(s, args)).rows;
  const migration = async (name) =>
    exec(await readFile(new URL("../migrations/" + name + ".sql", import.meta.url), "utf8"));
  const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const requester = id(1),
    member = id(2),
    manager = id(3),
    stranger = id(4),
    admin = id(5),
    site = id(10),
    other = id(11),
    trade = id(12),
    otherTrade = id(13),
    department = id(14),
    report = id(15);
  const actor = async (uid) =>
    exec("RESET ROLE; SELECT set_config('fixture.user','" + uid + "',false); SET ROLE authenticated;");
  await exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.user',true),'')::uuid $$;

CREATE TABLE public.user_roles(user_id uuid,role text);
CREATE FUNCTION public.is_admin(uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS(SELECT FROM public.user_roles WHERE user_id=uid AND role='admin')
$$;
CREATE FUNCTION public.has_role(uid uuid, role_name text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT exists(select 1 from public.user_roles r where r.user_id=uid and r.role=role_name) $$;
CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
CREATE TABLE public.departments(id uuid PRIMARY KEY,name text,manager_user_id uuid);
CREATE TABLE public.user_departments(user_id uuid,department_id uuid);
CREATE TABLE public.sites(id uuid PRIMARY KEY,name text,status text,start_date date,end_date date,ctr_code text,location text);
CREATE TABLE public.employees(id uuid PRIMARY KEY, department_id uuid,status text);
CREATE FUNCTION public.current_employee_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.employees WHERE id=auth.uid() $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,full_name text,email text,allowed_sections text[]);
CREATE TABLE public.plan_staffing_permissions(user_id uuid PRIMARY KEY, can_approve bool, can_staff_all bool, specialties text[]);
INSERT INTO auth.users VALUES ('${requester}'),('${member}'),('${manager}'),('${stranger}'),('${admin}');
INSERT INTO departments VALUES ('${department}','Test planning','${manager}');
INSERT INTO user_departments VALUES ('${member}','${department}');
INSERT INTO sites VALUES ('${site}','Project A','active'),('${other}','Project B','active');
INSERT INTO profiles VALUES ('${requester}','Test requester','fixture@example.test');
INSERT INTO plan_staffing_permissions VALUES ('${manager}', true,true,'{}');
`);
  await migration("20260922120000_site_reporting_settings");
  await migration("20260930000000_site_work_plans");

  await migration("20261211180000_project_ctr_quantities");
  await migration("20261211181000_plan_request_workflow");
  await exec(`
  CREATE TABLE public.wage_rates(id uuid primary key default gen_random_uuid(),title text unique,
    daily_rate numeric,monthly_rate numeric,currency text,created_at timestamptz,updated_at timestamptz);
  CREATE TABLE public.stock_movements(item_id uuid,site_id uuid,movement_date date,movement_type text,qty_delta numeric);
  CREATE TABLE public.warehouse_items(id uuid primary key,name text,unit text,kind text);
  GRANT SELECT ON public.warehouse_items,public.stock_movements TO authenticated;
  INSERT INTO user_roles VALUES ('${manager}','planning_officer'),('${requester}','data_entry'),
    ('${member}','planning_officer'),('${stranger}','hr'),('${admin}','admin');
  INSERT INTO profiles VALUES ('${stranger}','Other reader','hr@example.test',array['/projects']);
  INSERT INTO report_catalog_items(id,kind,name) VALUES ('${trade}','worker_specialty','Fixture Trade'),
    ('${otherTrade}','worker_specialty','Unpriced');
  UPDATE sites SET ctr_code=case when name='Project A' then 'A01' else 'B02' end, location=name;
  INSERT INTO wage_rates(title,daily_rate,currency,created_at,updated_at)
    VALUES ('Fixture Trade',25000,'IQD','2026-10-01','2026-10-01');
  INSERT INTO site_daily_reports(id,site_id,report_date) VALUES ('${report}','${site}','2026-12-13');
  INSERT INTO site_daily_report_lines(report_id,kind,item_name,total_count) VALUES
    ('${report}','equipment_type','Crane',9);
  INSERT INTO stock_movements VALUES ('${trade}','${site}','2026-12-13','issue',-12);
  INSERT INTO warehouse_items VALUES ('${trade}','Cable','metres','material');
`);
  // Only the split columns and save function are required, not the biometric publisher.
  const split = await readFile(
    new URL("../migrations/20261212130000_daily_workforce_split.sql", import.meta.url),
    "utf8",
  );
  await exec(split.split("-- The biometric publisher")[0] + "COMMIT;");
  const value = async (sql, args = []) => Object.values((await query(sql, args))[0])[0];
  const day = "2026-12-13";
  const detail = (project = site, cost = true) =>
    value("select daily_inventory_detail($1,$2,$3)", [day, project, cost]);
  const board = (cost = true, state = "all", search = "") =>
    value("select daily_inventory_board($1,$2,$3,'',$4,0)", [day, cost, search, state]);
  const decide = (version, outcome = "approved", reason = null, project = site) =>
    value("select decide_daily_inventory($1,$2,$3,$4,$5)", [day, project, version, outcome, reason]);
  const source = async (sql) => {
    await exec("RESET ROLE;" + sql);
    await actor(manager);
  };
  await actor(admin);
  await query("select set_planning_department($1)", [department]);
  await source(`
  INSERT INTO project_ctr_quantities(site_id,catalog_item_id,starts_on,ends_on,is_override,quantity,changed_by)
    VALUES ('${site}','${trade}','2026-12-11','2026-12-17',false,6,'${manager}'),
      ('${site}','${trade}','2026-12-13','2026-12-13',true,3,'${manager}');
  INSERT INTO site_daily_report_lines(report_id,kind,catalog_item_id,item_name,total_count,site_count,workshop_count)
    VALUES ('${report}','worker_specialty','${trade}','Fixture Trade',3,2,1);
  INSERT INTO site_work_plans(site_id,site_name,request_date,status,specialties,ctr_overrun_reason)
    VALUES ('${site}','Project A','2026-12-13','requested','[{"specialty":"Fixture Trade","quantity":4}]','Extra team');
`);
  await exec("RESET ROLE;");
  const check = await readFile(new URL("./daily-inventory-review-readonly.sql", import.meta.url), "utf8");
  assert.equal(await value(check), "READY");
  await migration("20261213160000_daily_inventory_review");
  assert.equal(await value(check), "APPLIED");
  await actor(manager);
  const before = await board();
  assert.equal(before.total, 2);
  await assert.rejects(detail(id(555)), /permission|privilege/i);
  await assert.rejects(value("select * from daily_inventory_source($1,$2)", [day, site]), /permission/i);
  assert.equal(before.counts.missing, 1);
  assert.equal((await board(true, "pending", "A01")).total, 1);
  assert.equal((await detail(other)).state, "missing");
  assert.equal((await board()).rows.find((x) => x.site_id === other).actual_qty, null);
  let view = await detail();
  assert.equal(view.state, "pending");
  assert.equal(view.amount, 75000);
  assert.equal(view.equipment[0].total, 9);
  const line = view.items[0];
  assert.deepEqual(
    [line.ctr, line.requested, line.actual, line.request_delta, line.actual_delta],
    [3, 4, 3, 1, 0],
  );
  assert.equal(view.overrun, false);
  assert.equal((await query("select * from daily_inventory_materials($1,$2)", [day, site]))[0].issued, "12");
  await assert.rejects(decide(view.token, "approved", null, other), /تقرير/);
  await assert.rejects(decide(view.token, "returned", " \t "), /سبب/);
  for (const uid of [requester, member, admin, stranger]) {
    await actor(uid);
    await assert.rejects(detail(), /permission|privilege/i);
    await assert.rejects(decide(view.token), /permission|privilege/i);
    await assert.rejects(value("select count(*) from daily_inventory_decisions"), /permission/i);
  }
  await assert.rejects(board(false), /permission|privilege/i);
  await actor(requester);
  assert.equal((await board(false)).rows[0].amount, null);
  assert.equal((await detail(site, false)).items[0].rate, undefined);
  await actor(manager);
  await decide(view.token, "returned", "Correct split");
  assert.equal((await detail()).state, "returned");
  await assert.rejects(decide(view.token), /تغيّر/);
  await actor(requester);
  assert.equal((await detail(site, false)).return_reason, "Correct split");
  await source("UPDATE site_daily_reports SET notes='new version';");
  view = await detail();
  assert.equal(view.state, "pending");
  const outcomes = await Promise.allSettled([decide(view.token), decide(view.token)]);
  assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await detail()).state, "approved");
  await source(`INSERT INTO site_work_plans(site_id,site_name,request_date,status,specialties)
  VALUES ('${site}','Project A','2026-12-13','finalized','[{"specialty":"Fixture Trade","quantity":3}]');
  UPDATE site_daily_report_lines SET total_count=4,workshop_count=2 WHERE kind='worker_specialty';`);
  view = await detail();
  assert.equal(view.state, "pending");
  assert.equal(view.history[0].amount, 75000);
  assert.deepEqual(
    [view.items[0].request_delta, view.items[0].actual_delta, view.items[0].planned],
    [0, 1, 3],
  );
  await assert.rejects(decide(view.token, "approved", "  "), /سبب/);
  await source("UPDATE wage_rates SET daily_rate=30000;");
  await assert.rejects(decide(view.token, "approved", "test"), /تغيّر/);
  view = await detail();
  await decide(view.token, "approved", "Verified exception");
  await source(
    "UPDATE site_daily_report_lines SET total_count=6,workshop_count=4 WHERE kind='worker_specialty';",
  );
  assert.equal((await detail()).amount, 180000);
  assert.equal((await detail()).history[0].amount, 120000);
  await source(
    "UPDATE project_ctr_quantities SET quantity=0 WHERE is_override; UPDATE site_daily_report_lines SET total_count=0,site_count=0,workshop_count=0 WHERE kind='worker_specialty';",
  );
  view = await detail();
  assert.equal(view.amount, 0);
  assert.equal(view.state, "pending");
  await decide(view.token);
  await source("DELETE FROM project_ctr_quantities;");
  assert.equal((await detail()).items[0].issue, "missing_ctr");
  await source(
    "DELETE FROM wage_rates; INSERT INTO project_ctr_quantities(site_id,catalog_item_id,starts_on,ends_on,quantity,changed_by) VALUES ('" +
      site +
      "','" +
      trade +
      "','2026-12-13','2026-12-13',0,'" +
      manager +
      "');",
  );
  view = await detail();
  assert.equal(view.items[0].issue, "missing_rate");
  assert.equal(view.amount, null);
  await assert.rejects(decide(view.token), /مكتمل/);
  await source(
    "UPDATE site_daily_report_lines SET site_count=null,workshop_count=null WHERE kind='worker_specialty';",
  );
  assert.equal((await detail()).items[0].issue, "missing_split");
  await source("UPDATE site_daily_report_lines SET item_name='unknown' WHERE kind='worker_specialty';");
  assert.equal((await detail()).items[0].issue, "identity");
  await source("DELETE FROM site_daily_reports;");
  assert.equal((await detail()).state, "missing");
  assert.equal((await detail()).history.length, 4);
  await source(
    "INSERT INTO sites(id,name) SELECT gen_random_uuid(),'Extra '||n FROM generate_series(1,24) n;",
  );
  assert.equal((await board()).total, 26);
  assert.equal((await board()).rows.length, 20);
  assert.equal((await value("select daily_inventory_board($1,true,'','','all',1)", [day])).rows.length, 6);
  await source("DELETE FROM user_roles WHERE user_id='" + manager + "';");
  await assert.rejects(detail(), /permission|privilege/i);

  await t.test(
    "verified owner reviews without a planning assignment and cannot transfer access",
    async (ownerTest) => {
      const owner = id(82);
      await actor(admin);
      const probe = await readFile(new URL("./erp-owner-access-readonly.sql", import.meta.url), "utf8");
      await exec(`RESET ROLE;
      ALTER TABLE auth.users ADD COLUMN email text, ADD COLUMN email_confirmed_at timestamptz,
        ADD COLUMN banned_until timestamptz, ADD COLUMN deleted_at timestamptz;
      INSERT INTO auth.users(id,email) VALUES ('${owner}','admin@attendance.app');
      INSERT INTO user_roles VALUES ('${owner}','admin'), ('${manager}','planning_officer');
      UPDATE departments SET is_planning_department=false;
      INSERT INTO site_daily_reports(id,site_id,report_date) VALUES ('${report}','${site}','2026-12-13');
      INSERT INTO site_daily_report_lines(report_id,kind,catalog_item_id,item_name,total_count,site_count,workshop_count)
        VALUES ('${report}','worker_specialty','${trade}','Fixture Trade',4,2,2);
      INSERT INTO wage_rates(title,daily_rate,currency,created_at,updated_at)
        VALUES ('Fixture Trade',25000,'IQD','2026-10-01','2026-10-01');
    `);
      assert.equal(await value(probe), "REVIEW");
      await exec("UPDATE auth.users SET email_confirmed_at=now() WHERE id='" + owner + "'");
      assert.equal(await value(probe), "READY");
      await exec("BEGIN; ALTER FUNCTION daily_inventory_access(boolean) SECURITY INVOKER;");
      assert.equal(await value(probe), "REVIEW");
      await exec("ROLLBACK;");
      await migration("20261213210000_verified_erp_owner_access");
      assert.equal(await value(probe), "APPLIED");
      assert.equal(await value(check), "APPLIED");
      await exec("SET ROLE anon;");
      await assert.rejects(value("select is_erp_owner()"), /permission/i);
      const saveCtr = () => value("select save_project_ctr_quantity($1,$2,$3,$3,true,3)", [site, trade, day]);
      await actor(owner);
      assert.equal(await value("select is_erp_owner()"), true);
      assert.equal(await value("select is_planning_department_member()"), false);
      await saveCtr();
      const current = await detail();
      assert.equal(current.state, "pending");
      assert.equal(current.amount, 100000);
      assert.equal((await query("select * from daily_inventory_materials($1,$2)", [day, site])).length, 1);
      await assert.rejects(decide(current.token, "approved", "  "), /سبب/);
      for (const uid of [admin, requester, member, stranger]) {
        await actor(uid);
        assert.equal(await value("select is_erp_owner()"), false);
        await assert.rejects(saveCtr(), /permission|privilege/i);
        await assert.rejects(board(), /permission|privilege/i);
        await assert.rejects(detail(), /permission|privilege/i);
        await assert.rejects(decide(current.token, "approved", "review"), /permission|privilege/i);
      }
      await actor(owner);
      await exec("RESET ROLE; DELETE FROM user_roles WHERE user_id='" + owner + "' AND role='admin'");
      await actor(owner);
      assert.equal(await value("select is_erp_owner()"), false);
      await assert.rejects(decide(current.token, "approved", "Role revoked"), /permission|privilege/i);
      await exec("RESET ROLE; INSERT INTO user_roles VALUES ('" + owner + "','admin')");
      await actor(owner);
      await decide(current.token, "approved", "Verified by owner");
      assert.equal((await detail()).history[0].actor, owner);
      await query("select set_planning_department($1)", [department]);
      await actor(manager);
      assert.equal((await detail()).state, "approved");
      await actor(member);
      await assert.rejects(detail(), /permission|privilege/i);
      await saveCtr();
      await ownerTest.test("day CTR edits are atomic, permission checked and preserve the base period", async () => {
        await exec("RESET ROLE;");
        const checkBatch = await readFile(new URL("./ctr-day-quantities-readonly.sql", import.meta.url), "utf8");
        assert.equal(await value(checkBatch), "READY");
        await migration("20261213233000_save_ctr_day_quantities");
        assert.equal(await value(checkBatch), "APPLIED");
        const first = { specialty_id: trade, expected: 3, quantity: 0 };
        const second = { specialty_id: otherTrade, expected: null, quantity: 7 };
        const batch = (rows) => value("select save_ctr_day_quantities($1,$2,$3)", [site, day, JSON.stringify(rows)]);
        const read = (date) => query("select * from read_project_ctr_comparison($1,$2)", [site, date]);
        await actor(admin);
        await assert.rejects(batch([first]), /permission|privilege/i);
        await actor(owner);
        const adjacent = await read("2026-12-14");
        await assert.rejects(batch([first, first]), /تكرار/);
        await assert.rejects(batch([first, { ...second, quantity: -1 }]), /الكمي/);
        await assert.rejects(batch([first, { ...second, quantity: 2.5 }]));
        await assert.rejects(batch([first, { ...second, expected: 0 }]), /تغيّرت/);
        assert.equal((await read(day)).find((r) => r.specialty_id === trade).ctr_qty, 3);
        assert.equal(await batch([second, first]), 2);
        const saved = await read(day);
        assert.equal(saved.find((r) => r.specialty_id === trade).ctr_qty, 0);
        assert.equal(saved.find((r) => r.specialty_id === otherTrade).ctr_qty, 7);
        assert.deepEqual(await read("2026-12-14"), adjacent);
        await actor(member);
        assert.equal(await batch([{ ...first, expected: 0, quantity: 3 }]), 1);
      });
      for (const change of [
        "banned_until=now()+interval '1 day'",
        "banned_until=null,deleted_at=now()",
        "deleted_at=null,email_confirmed_at=null",
      ]) {
        await exec("RESET ROLE; UPDATE auth.users SET " + change + " WHERE id='" + owner + "'");
        await actor(owner);
        assert.equal(await value("select is_erp_owner()"), false);
        await assert.rejects(detail(), /permission|privilege/i);
      }
      await exec(`RESET ROLE;
      UPDATE auth.users SET email='changed@example.test',email_confirmed_at=now() WHERE id='${owner}';
      UPDATE auth.users SET email='admin@attendance.app',email_confirmed_at=now() WHERE id='${admin}';`);
      assert.equal(await value(probe), "REVIEW");
      await actor(admin);
      assert.equal(await value("select is_erp_owner()"), false);
      await assert.rejects(detail(), /permission|privilege/i);
    },
  );
});
