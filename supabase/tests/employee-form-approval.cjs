// In-memory database only. Run from repository root with @electric-sql/pglite 0.5.16 on NODE_PATH.
// Synthetic identity, leave calendar and department helpers. No external DB connection.
const { PGlite } = require("@electric-sql/pglite"),
  fs = require("fs"),
  assert = require("node:assert/strict");
(async () => {
  const db = new PGlite(),
    sql = fs.readFileSync("supabase/migrations/20261218230000_employee_form_approval.sql", "utf8"),
    u = (n) => "'00000000-0000-4000-8000-" + String(n).padStart(12, "0") + "'",
    run = (x) => db.exec(x),
    one = async (x) => (await db.query(x)).rows[0],
    login = (n) => run("reset role;set role authenticated;set test.actor=" + u(n));
  await run(`create role authenticated; create role anon;create schema auth;grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql as $$select current_setting('test.actor',true)::uuid$$;
create function current_employee_id() returns uuid language sql as $$select case when auth.uid()=${u(9)} then ${u(10)}::uuid end$$;
create function has_role(uuid,text) returns boolean language sql as $$select ($1 in (${u(1)},${u(2)}) and $2='department_manager') or ($1=${u(4)} and $2='data_entry') or ($1 in (${u(5)},${u(9)}) and $2='hr')$$;
create function has_form_role(uuid,text) returns boolean language sql as $$select $1=${u(3)} and $2='ceo'$$;
create function can_submit_employee_form(uuid,text) returns boolean language sql as $$select true$$;
create function approve_self_attendance_early_exit(uuid) returns void language sql as $$select null::void$$;
create table department_managers(user_id uuid,department_id uuid);insert into department_managers values(${u(1)},${u(20)}),(${u(2)},${u(21)});
create type day_status as enum ('present','absent','rest','holiday','leave');
create type form_status as enum ('pending_manager','pending_ceo','pending_execution','executed','rejected');
create type form_kind as enum ('attendance','overtime','leave','early_exit');
create table employees(id uuid primary key);insert into employees values(${u(10)});
create table attendance_day_status(employee_id uuid, work_date date not null,status day_status,overtime_hours numeric,notes text,updated_by uuid,primary key(employee_id,work_date));
create table leave_types(id uuid,is_paid bool,count_non_working_days bool);insert into leave_types values(${u(22)},false,true);
create function leave_work_dates(uuid,date,date,bool) returns table(work_date date) language sql as $$select generate_series($2,$3,'1 day')::date$$;
create table forms(id uuid primary key,form_no serial,created_by uuid default auth.uid(),employee_id uuid default ${u(10)},department_id uuid default ${u(20)},work_date date,kind form_kind,day_status day_status,reason text default 'demo',overtime_hours numeric default 3,leave_days int default 2,leave_type_id uuid default ${u(22)},leave_end_date date default '2026-12-05',print_layout text default 'classic',status form_status default 'pending_manager',updated_at timestamptz default now(),manager_approved_by uuid,manager_approved_at timestamptz,ceo_approved_by uuid,ceo_approved_at timestamptz,executed_by uuid,executed_at timestamptz,rejected_by uuid,rejected_at timestamptz,rejection_reason text);
create table form_events(form_id uuid,action text,note text,actor uuid);
grant all on forms,form_events to authenticated;grant usage on sequence forms_form_no_seq to authenticated;alter table forms enable row level security;
create policy "create forms" on forms for insert to authenticated with check(true);
create policy read_forms on forms for select to authenticated using(true);
insert into forms(id,kind,work_date,status) values(${u(99)},'attendance','2026-12-07','pending_execution');
`);
  const audit = fs.readFileSync(
    "supabase/migrations/20261213120000_erp_revisions_and_certificates.sql",
    "utf8",
  );
  await run("create function is_admin(uuid) returns boolean language sql as $$select false$$;");
  await run(
    audit.slice(
      audit.indexOf("create function public.audit_form_revision"),
      audit.indexOf("create function public.revise_employee_form"),
    ),
  );
  await run(
    "create function revise_employee_form(uuid,timestamptz,jsonb) returns void language sql as $$select null::void$$;create function fake_department() returns trigger language plpgsql as $$begin return new;end$$;create trigger set_new_form_department before insert on forms for each row execute function fake_department()",
  );
  const check = fs.readFileSync("supabase/tests/employee-form-approval-readonly.sql", "utf8");
  assert.equal((await one(check)).employee_form_approval, "READY");
  await run(sql);
  assert.equal((await one(check)).employee_form_approval, "APPLIED");
  const state = (i) => one("select status,updated_at::text as stamp from forms where id=" + u(i));
  async function act(i, n, a, prior) {
    await login(n);
    const s = prior || (await state(i));
    return one(
      "select decide_employee_form(" + u(i) + ",'" + s.stamp + "','" + s.status + "','" + a + "','test')",
    );
  }
  async function reject(fn, match) {
    await assert.rejects(fn, match);
  }
  await login(6);
  await reject(
    () => run("insert into forms(id,status) values(" + u(90) + ",'pending_execution')"),
    /row-level/,
  );
  await reject(() => run("update forms set status='executed'"), /permission denied/);
  await reject(() => run("select approve_self_attendance_early_exit(" + u(99) + ")"), /permission denied/);
  await reject(() => act(99, 4, "execute"), /الموافقات/);
  await act(99, 5, "return");
  assert.equal((await state(99)).status, "pending_manager");
  for (let [i, k] of ["attendance", "overtime", "early_exit", "leave"].entries()) {
    let id = i + 40;
    await login(6);
    await run(
      "insert into forms(id,work_date,kind) values(" + u(id) + ",'2026-12-0" + (i + 1) + "','" + k + "')",
    );
    let before = await state(id);
    for (let n of [2, 3, 4, 6, 9]) await reject(() => act(id, n, "approve"), /غير مخوّل|مستقلاً/);
    await act(id, i === 1 ? 5 : 1, "approve");
    await reject(() => act(id, 5, "approve", before), /تغيّرت/);
    await act(id, i === 1 ? 5 : 3, "approve");
    assert.equal((await state(id)).status, "pending_execution");
    await run("reset role");
    assert.equal((await one("select count(*)::int as n from attendance_day_status")).n, i);
    if (i === 3) {
      await run("insert into attendance_day_status values(" + u(10) + ",'2026-12-05','present',0,null,null)");
      await reject(() => act(id, 4, "execute"), /يوجد حضور/);
      await run("reset role");
      assert.equal(
        (await one("select count(*)::int as n from attendance_day_status where work_date='2026-12-04'")).n,
        0,
      );
      await run("delete from attendance_day_status where work_date='2026-12-05'");
    }
    await act(id, i === 1 ? 5 : 4, "execute");
    assert.equal((await state(id)).status, "executed");
    await reject(() => act(id, 5, "execute"), /تغيّرت/);
    await run("reset role");
    assert.equal((await one("select count(*)::int as n from form_events where form_id=" + u(id))).n, 4);
  }
  assert.equal((await one("select count(*)::int n from attendance_day_status")).n, 5);
  await login(9);
  await run("insert into forms(id,work_date,kind) values(" + u(77) + ",'2026-12-02','leave')");
  await reject(() => act(77, 6, "withdraw"), /غير مخوّل/);
  await act(77, 9, "withdraw");
  assert.equal((await state(77)).status, "rejected");
  await act(99, 1, "reject");
  assert.equal((await state(99)).status, "rejected");
  console.log("PASS roles, 4 types, HR, stage locks, old request, rejection, execution, rollback, events");
  await db.close();
})().catch((e) => {
  console.log(e.message, e.where, e.position);
  process.exit(1);
});
