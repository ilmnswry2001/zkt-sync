// Isolated PostgreSQL only. Pass a local PGlite ESM entry, never a database URL.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const {
  default: { PGlite },
} = await import(pathToFileURL(process.argv[2]));
const db = new PGlite();

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const user = (n) => db.exec("set actor.id='" + id(n) + "'");
const rpc = async (p) =>
  (await db.query("select public.official_letters($1) as result", [{ reconciled: true, ...p }]))
    .rows[0].result;
await db.exec(`
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql as $$select current_setting('actor.id')::uuid$$;
create function public.current_employee_id() returns uuid language sql as $$select auth.uid()$$;
create function public.has_role(uuid,text) returns boolean language sql as $$select ($2='hr' and right($1::text,1) in ('1','6')) or ($2='department_manager' and right($1::text,1) in ('2','5'))$$;
create function public.has_form_role(uuid,text) returns boolean language sql as $$select $2='ceo' and right($1::text,1)='3'$$;
create table profiles(id uuid,full_name text,allowed_sections text[]);
create table employees(id uuid primary key, employee_no text,full_name text,department_id uuid,position text);
create table departments(id uuid,name text);
create table department_managers(user_id uuid,department_id uuid);
create table payroll_runs(id uuid primary key,month date,status text,paid_at timestamptz,paid_by uuid);
create table payroll_run_lines(id uuid primary key,payroll_run_id uuid,employee_id uuid,calculation_snapshot jsonb,additions_amount numeric,net_amount numeric,base_amount numeric,overtime_amount numeric,deductions_amount numeric,advance_deduction numeric);
create table salary_additions(employee_id uuid,month date,kind text,description text,amount numeric,created_by uuid);
create function public.pay_payroll_with_advances(uuid,text,text) returns void language sql as $$select null::void$$;
insert into profiles select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'شخص '||n,null from generate_series(1,9)n;
insert into departments values ('${id(20)}','أ'),('${id(50)}','ب');
insert into employees select id,right(id::text,1),full_name,case when right(id::text,1)='8' then '${id(50)}'::uuid else '${id(20)}'::uuid end,'فني' from profiles;
insert into department_managers values('${id(2)}','${id(20)}'),('${id(5)}','${id(50)}');
insert into payroll_runs values('${id(80)}','2026-11-01','paid',now(),'${id(1)}'),('${id(81)}','2026-12-01','review',null,null);
`);
await db.exec(
  readFileSync("supabase/migrations/20261231083000_payroll_self_dealing_guard.sql", "utf8").split(
    "CREATE POLICY",
  )[0],
);
const status = async () =>
  (await db.query(readFileSync("check_official_letters.sql", "utf8"))).rows[0].letters_status;
assert.equal(await status(), "READY");
await db.exec(readFileSync("supabase/migrations/20270101090000_official_letters.sql", "utf8"));
assert.equal(await status(), "APPLIED");
await db.exec("set role authenticated");
await user(1);
const base = {
  action: "submit",
  kind: "difference",
  issued: "2026-12-30",
  due: "2026-11-01",
  target: "2026-12-01",
  separate: false,
  title: "فرق راتب",
  subject: "فرق",
  destination: "المالية",
  body: "تسوية",
  items: [
    { employee: id(7), amount: 500 },
    { employee: id(8), amount: 400 },
  ],
  files: [],
  request: id(33),
};
assert.equal(await rpc({ action: "period", due: base.due }), base.target);
await assert.rejects(rpc({ ...base, target: base.due }), /مغلق/);
const book = await rpc({
  ...base,
  files: [{ filename: "demo.pdf", mime: "application/pdf", data: "JVBERi0=" }],
});
assert.equal((await rpc({ action: "list", export: true })).rows.length, 2);
const file = (await rpc({ action: "detail", id: book })).doc.files[0].id;
assert.equal((await rpc({ action: "file", id: book, file })).data, "JVBERi0=");
const act = (action, data = {}) => rpc({ action, id: book, version: 1, ...data });
await assert.rejects(rpc(base));
await user(9);
await assert.rejects(act("detail"));
await assert.rejects(act("file", { file }));
await assert.rejects(rpc({ ...base, separate: true, request: id(99) }));
await assert.rejects(act("sign", { dept: id(20) }));
await user(3);
await assert.rejects(act("approve"));
await user(2);
assert.equal((await act("detail")).doc.items.length, 1);
assert.equal((await rpc({ action: "alerts" })).count, 1);
await act("sign", { dept: id(20) });
await assert.rejects(act("sign", { dept: id(20) }));
await user(5);
await act("sign", { dept: id(50) });
await user(3);
await assert.rejects(act("approve", { reconciled: false }));
await act("approve");
await assert.rejects(act("approve"));
assert.equal((await act("detail")).final.stage, "approved");
await db.exec("reset role");
assert.equal((await db.query("select count(*)::int n from salary_additions")).rows[0].n, 2);
const approve = "update payroll_runs set status='approved' where status='review'";
await assert.rejects(db.exec(approve));
for (const i of base.items)
  await db.query("insert into payroll_run_lines values($1,$2,$1,$3,$4,$5,1000,0,50,100)", [
    i.employee,
    id(81),
    { letterIds: [book] },
    i.amount,
    850 + i.amount,
  ]);
await db.exec(approve);
await user(6);
await db.exec(
  "update payroll_runs set status='paid',paid_at=now(),paid_by=auth.uid() where status='approved'",
);
assert.equal((await act("detail")).doc.stage, "paid");
await assert.rejects(db.exec("update salary_additions set amount=10"));
await assert.rejects(db.exec("update payroll_runs set status='review' where month='2026-12-01'"));
await db.exec("set role authenticated");
await user(1);
const one = { ...base, request: id(41), items: [{ employee: id(7), amount: 222 }], separate: true };
const single = await rpc(one);
await user(2);
const step = (action, version = 1) =>
  rpc({ action, version, id: single, reason: "تعديل", dept: id(20) });
await step("return");
await user(1);
await rpc({ ...one, id: single, version: 1 });
await user(2);
await assert.rejects(step("sign"));
await step("reject", 2);
await user(1);
await rpc({
  action: "legacy",
  rows: [{ number: "7", month: one.due, kind: one.kind, amount: 222, ref: "L1" }],
});
const old = await rpc({ ...one, request: id(42) });
await user(2);
await rpc({ action: "sign", id: old, version: 1, dept: id(20) });
await user(3);
await assert.rejects(rpc({ action: "approve", id: old, version: 1 }), /تسوية/);
await user(1);
const separate = await rpc({ ...one, items: [{ employee: id(7), amount: 300 }], request: id(75) });
const settle = (action) => rpc({ action, id: separate, version: 1, dept: id(20), reason: "V-001" });
await user(2);
await settle("sign");
await user(3);
await settle("approve");
await assert.rejects(settle("pay"));
await user(6);
await settle("pay");
await assert.rejects(settle("pay"));
assert.equal((await settle("detail")).doc.stage, "paid");
await user(9);
const memo = await rpc({ ...base, kind: "memo", items: [{ employee: id(9) }], request: id(90) });
assert.equal((await rpc({ action: "detail", id: memo })).doc.items[0].amount, 0);
console.log(
  "PASS: migration, scoped decisions, immutable versions, duplicate and legacy guards, payroll reconciliation",
);
await db.close();
