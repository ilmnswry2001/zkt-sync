// Isolated PostgreSQL only. Pass a local PGlite ESM entry, never a database URL.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const { PGlite } = await import(pathToFileURL(process.argv[2]));
const db = new PGlite();
const read = name => readFileSync("supabase/migrations/"+name+".sql","utf8");
const table = (name, file) => {
  const sql = read(file);
  const start = sql.indexOf("CREATE TABLE IF NOT EXISTS public."+name+" (");
  assert(start>=0,name);
  return sql.slice(start,sql.indexOf(";",start)+1).replace(/ REFERENCES [\w.]+\(id\) ON DELETE (SET NULL|CASCADE|RESTRICT)/g,"");
};
const uid="00000000-0000-4000-8000-000000000001";
await db.exec(`create schema auth; create role anon; create role authenticated;
create function auth.uid() returns uuid language sql as $$select '${uid}'::uuid$$;
create function is_admin(uuid) returns boolean language sql as $$select true$$;
create function has_role(uuid,text) returns boolean language sql as $$select false$$;
create function is_maintenance_staff(uuid) returns boolean language sql as $$select true$$;
create function replace_maintenance_record_parts(uuid,jsonb) returns void language plpgsql as $$
begin if $2='[null]'::jsonb then raise exception 'invalid part'; end if; end $$;`);
for(const t of ["payroll_runs","payroll_run_lines"]) await db.exec(table(t,"20261029120000_payroll_workflow_and_advances"));
for(const t of ["maintenance_records","maintenance_record_attachments"]) await db.exec(table(t,"20261020130000_maintenance_module"));
for(const file of ["20261218160000_atomic_payroll_draft","20261218161000_maintenance_bundle"]) await db.exec(read(file));
const item={employee_id:uid,base_amount:10,overtime_hours:0,overtime_amount:0,additions_amount:0,deductions_amount:0,advance_deduction:0,net_amount:10,calculation_snapshot:{}};
const save=(items,run)=>db.query("select save_payroll_draft('2026-01-01',$1,$2,false,$3)",[run?.id??null,run?.version??null,JSON.stringify(items)]);
const snapshot=async()=> (await db.query("select r.id,r.updated_at::text version,l.id line from payroll_runs r join payroll_run_lines l on r.id=l.payroll_run_id")).rows[0];
await save([item]);
const before=await snapshot();
await assert.rejects(save([item,item],before),e=>e.code==="23505");
assert.deepEqual(await snapshot(),before);
await save([item],before);
await assert.rejects(save([item],before),e=>e.code==="40001");
for(const status of ["approved","paid"]){
  await db.exec("update payroll_runs set status='"+status+"'");
  await assert.rejects(save([item],await snapshot()),e=>e.code==="40001");
}
const work=parts=>db.query("select save_maintenance_bundle($1,null,$2,$3,$4)",[uid,JSON.stringify({record_no:"TEST",record_type:"vehicle",status:"completed",maintenance_date:"2026-01-01",labor_cost:5}),parts,'[{"url":"test","path":"test","mime":"image/png"}]']);
await assert.rejects(work("[null]"),/invalid part/);
assert.equal((await db.query("select * from maintenance_records")).rows.length,0);
await work("[]");
await assert.rejects(work("[]"),e=>e.code==="40001");
assert.equal((await db.query("select * from maintenance_record_attachments")).rows.length,1);
console.log("PASS rollback, stale version, closed runs, maintenance rollback and retry");
await db.exec(`create table auth.users(id uuid primary key);
insert into auth.users values('${uid}');
create table material_requests(id uuid primary key,created_by uuid,site_id uuid,status text,request_number text);
create table material_request_items(id uuid primary key,request_id uuid,item_name text,unit text);
create table stock_movements(id uuid primary key default gen_random_uuid(),warehouse_id uuid,item_id uuid,
 movement_type text,qty_delta numeric,movement_date date,site_id uuid,notes text,created_by uuid,material_request_id uuid,
 material_request_item_id uuid,material_request_receipt_id uuid,created_at timestamptz default now());
create function material_request_can_read(uuid) returns boolean language sql as $$select true$$;
create function material_request_is_company_manager(uuid) returns boolean language sql as $$select false$$;`);
await db.exec(read("20261218162000_material_delivery"));
await db.exec(`insert into material_requests values('${uid}',gen_random_uuid(),gen_random_uuid(),'received','test');
insert into material_request_items values('${uid}','${uid}','sample','unit');
insert into stock_movements(material_request_id,material_request_item_id,movement_type,qty_delta,material_request_receipt_id)
values ('${uid}','${uid}','issue',-4,null),('${uid}','${uid}','in',6,gen_random_uuid());`);
const lots=async()=> (await db.query("select * from material_delivery_lines($1)",[uid])).rows;
const initial=await lots();
const issue=initial.find(l=>+l.transit===4), incoming=initial.find(l=>+l.central===6);
const move=(lot,send,qty,expected,token=crypto.randomUUID())=>db.query("select record_material_delivery($1,$2,$3,$4,$5,$6)",[uid,lot.source_id,send,qty,expected,token]);
const close=()=>db.exec("update material_requests set status='closed'");
await assert.rejects(close());
await assert.rejects(move(issue,false,1,4),e=>e.code==="42501");
await db.exec(`update material_requests set created_by='${uid}'`);
await move(issue,false,4,4);
const token=crypto.randomUUID();
await move(incoming,true,6,6,token);
await move(incoming,true,6,6,token);
await assert.rejects(move(incoming,true,6,6));
await move(incoming,false,2,6,uid);
await move(incoming,false,2,6,uid);
await assert.rejects(close());
await move(incoming,false,4,4);
await close();
assert.equal((await lots()).reduce((sum,l)=>sum+Number(l.delivered),0),10);
assert.equal((await db.query("select * from stock_movements")).rows.length,3);
console.log("PASS 4+6, requester only, stale balance, retries, partial delivery, close guard");
await db.close();
