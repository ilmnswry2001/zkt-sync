import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE ?? '@electric-sql/pglite');
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const admin=uid(1), actor=uid(2), other=uid(3), dep=uid(10), emp=uid(20), outsider=uid(21), workshop=uid(30), report=uid(40);
const db = new PGlite();
async function asUser(id) { await db.exec(`SET request.jwt.claim.sub='${id}'; SET request.jwt.claim.role='authenticated'`); }
async function exec(sql) { return db.exec(sql); }
const val = async sql => (await db.query(sql)).rows[0].value;
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
CREATE TABLE public.user_roles(user_id uuid,role text,UNIQUE(user_id,role));
CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=$1 AND role=$2) $$;
CREATE TABLE public.plan_staffing_permissions(user_id uuid,can_approve boolean);
CREATE TABLE public.user_departments(user_id uuid,department_id uuid,UNIQUE(user_id,department_id));
CREATE TABLE public.department_managers(user_id uuid,department_id uuid,UNIQUE(department_id,user_id));
CREATE TABLE public.departments(id uuid PRIMARY KEY,manager_user_id uuid,is_planning_department boolean);
CREATE TABLE public.profiles(id uuid,employee_id uuid,email text);
CREATE TABLE public.employees(id uuid,department_id uuid,status text,email text);
CREATE TABLE auth.users(id uuid,email text,last_sign_in_at timestamptz,created_at timestamptz,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
CREATE FUNCTION public.current_employee_id() RETURNS uuid LANGUAGE sql AS $$ SELECT employee_id FROM public.profiles WHERE id=auth.uid() $$;
CREATE FUNCTION public.material_request_is_company_manager(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT public.has_role($1,'admin') $$;
CREATE FUNCTION public.hse_can_manage_department(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT public.has_role($1,'admin') $$;
CREATE TABLE public.daily_workshop_reports(id uuid,workshop_id uuid);
CREATE TABLE public.daily_workshop_members(workshop_id uuid,employee_id uuid,is_active boolean);
CREATE TABLE public.daily_workshop_report_lines(id uuid,report_id uuid,employee_id uuid,attended boolean);
CREATE TABLE public.department_ticket_messages(id uuid,ticket_id uuid,author_id uuid,created_at timestamptz);
CREATE TABLE public.attendance_day_status(id uuid,updated_by uuid);
CREATE TABLE public.department_tickets(id uuid,assigned_to uuid,created_by uuid,source_department_id uuid,target_department_id uuid);
ALTER TABLE public.department_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY department_tickets_read ON public.department_tickets FOR SELECT TO authenticated USING(true);
CREATE TABLE public.hse_reports(id uuid,employee_id uuid,created_by uuid,created_at timestamptz,status text,reviewed_by uuid,reviewed_at timestamptz,review_note text);
CREATE TABLE public.digital_form_submissions(id uuid,employee_id uuid,template_id uuid,submitted_at timestamptz,reviewer_id uuid,reviewed_at timestamptz,status text);
CREATE TABLE public.attendance_push_subscriptions(user_id uuid,employee_id uuid,endpoint text UNIQUE,subscription jsonb);
ALTER TABLE public.attendance_push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_push ON public.attendance_push_subscriptions FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
GRANT USAGE ON SCHEMA public,auth TO authenticated,anon,service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
INSERT INTO user_roles VALUES('${admin}','admin'),('${actor}','engineer'),('${other}','hr');
INSERT INTO plan_staffing_permissions VALUES('${other}',true);
INSERT INTO profiles VALUES('${actor}','${emp}','victim@example.com'),('${other}','${outsider}','victim@example.com');
INSERT INTO employees VALUES('${emp}','${dep}','active','own@example.com'),('${outsider}','${uid(11)}','active','victim@example.com');
INSERT INTO user_departments VALUES('${actor}','${dep}');
INSERT INTO daily_workshop_reports VALUES('${report}','${workshop}');
INSERT INTO daily_workshop_members VALUES('${workshop}','${emp}',true),('${workshop}','${outsider}',false);
INSERT INTO departments VALUES('${dep}',NULL,true);
INSERT INTO auth.users VALUES('${other}','victim@example.com',now()-interval '40 days',now()-interval '50 days',now(),NULL,NULL);
INSERT INTO attendance_push_subscriptions VALUES('${other}','${outsider}','https://push.example/secret','{}');`);
await db.exec(await readFile(new URL('../migrations/20261231070000_selected_security_fixes.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('./selected-ticket-access.sql',import.meta.url),'utf8'));
await db.exec(`CREATE TRIGGER planning_guard BEFORE INSERT OR UPDATE ON departments FOR EACH ROW EXECUTE FUNCTION guard_planning_department_flag()`);
test('selected database security boundaries', async t => {
 try {
 await asUser(actor);
 await t.test('permission helpers reject foreign targets and anonymous execution', async () => {
  for (const fn of ['is_admin','can_approve_plans_by_grant','can_approve_site_work_plans','can_operate_site_work_plans','can_manage_stock']) {
   assert.equal(await val(`SELECT ${fn}('${other}') AS value`),false,fn);
   await exec('SET ROLE anon');
   await assert.rejects(val(`SELECT ${fn}('${other}') AS value`),/permission denied/);
   await exec('RESET ROLE');
  }
  assert.equal(await val(`SELECT can_access_department('${other}','${dep}') AS value`),false);
  assert.equal(await val(`SELECT can_access_department('${actor}','${dep}') AS value`),true);
  assert.equal(await val(`SELECT can_operate_site_work_plans('${actor}') AS value`),true);
  await asUser(admin);
  assert.equal(await val(`SELECT can_approve_plans_by_grant('${other}') AS value`),true);
  await asUser(actor);
 });
 await t.test('inactivity account details require an assigned admin role', async () => {
  await assert.rejects(db.query('SELECT * FROM preview_account_inactivity()'),/insufficient_privilege|permission denied/i);
  await asUser(admin);
  assert.equal((await db.query('SELECT * FROM preview_account_inactivity()')).rows.length,1);
  await asUser(actor);
 });
 await t.test('email equality never grants material-request department access', async () => {
  assert.equal(await val(`SELECT material_request_can_request('${actor}','${uid(11)}') AS value`),false);
  assert.equal(await val(`SELECT material_request_can_request('${actor}','${dep}') AS value`),true);
 });
 await t.test('manager assignment uses employee links, not claimed emails', async () => {
  await asUser(admin);
  assert.equal(await val(`SELECT set_department_manager('${dep}','${emp}') AS value`),actor);
  await asUser(actor);
 });
 await t.test('nonadmins cannot rewrite the planning manager', async () => {
  await assert.rejects(exec(`UPDATE departments SET manager_user_id='${other}' WHERE id='${dep}'`),{code:'42501'});
 });
 await t.test('attended workshop lines require active roster membership', async () => {
  await exec(`INSERT INTO daily_workshop_report_lines VALUES('${uid(50)}','${report}','${emp}',true)`);
  await assert.rejects(exec(`INSERT INTO daily_workshop_report_lines VALUES('${uid(51)}','${report}','${outsider}',true)`),/كادر الورشة/);
  await assert.rejects(exec(`UPDATE daily_workshop_report_lines SET employee_id='${outsider}' WHERE id='${uid(50)}'`),/كادر الورشة/);
 });
 await t.test('message timestamps and status actors cannot be forged', async () => {
  await exec(`INSERT INTO department_ticket_messages VALUES('${uid(52)}',NULL,'${actor}','2000-01-01'); INSERT INTO attendance_day_status VALUES('${uid(53)}','${other}')`);
  assert.equal(await val(`SELECT updated_by::text AS value FROM attendance_day_status`),actor);
  assert.equal(await val(`SELECT created_at > now()-interval '1 minute' AS value FROM department_ticket_messages`),true);
  await exec(`UPDATE attendance_day_status SET updated_by='${other}'`);
  assert.equal(await val(`SELECT updated_by::text AS value FROM attendance_day_status`),actor);
 });
 await t.test('ticket assignment requires department-management authority', async () => {
  await assert.rejects(exec(`INSERT INTO department_tickets VALUES('${uid(54)}','${other}','${actor}',NULL,'${dep}')`),{code:'42501'});
  await exec(`INSERT INTO department_tickets VALUES('${uid(54)}',NULL,'${actor}','${dep}','${uid(11)}')`);
 });
 await t.test('revoked department membership removes ticket read access', async () => {
  await exec('SET ROLE authenticated');
  assert.equal(await val('SELECT count(*)::int AS value FROM department_tickets'),1);
  await exec(`RESET ROLE; DELETE FROM user_departments WHERE user_id='${actor}'`);
  await exec('SET ROLE authenticated');
  assert.equal(await val('SELECT count(*)::int AS value FROM department_tickets'),0);
  await exec('RESET ROLE');
 });
 await t.test('safety approval preserves authorship and records the real reviewer', async () => {
  await exec(`INSERT INTO hse_reports VALUES('${uid(55)}','${outsider}','${other}',now(),'submitted',NULL,NULL,NULL)`);
  await exec(`UPDATE hse_reports SET created_by='${other}',employee_id='${emp}',status='approved',reviewed_by='${other}',reviewed_at='2000-01-01'`);
  assert.equal(await val(`SELECT reviewed_by::text AS value FROM hse_reports`),actor);
  assert.equal(await val(`SELECT created_by::text AS value FROM hse_reports`),actor);
  assert.equal(await val(`SELECT employee_id::text AS value FROM hse_reports`),outsider);
  assert.equal(await val(`SELECT reviewed_at>now()-interval '1 minute' AS value FROM hse_reports`),true);
 });
 await t.test('digital forms cannot be self-reviewed or change employee identity', async () => {
  await exec(`INSERT INTO digital_form_submissions VALUES('${uid(56)}','${emp}',NULL,now(),NULL,NULL,'pending_review')`);
  await assert.rejects(exec(`UPDATE digital_form_submissions SET employee_id='${outsider}',status='approved'`),/استمارتك الشخصية/);
  await asUser(other);
  await exec(`UPDATE digital_form_submissions SET employee_id='${outsider}',status='approved',reviewer_id='${admin}',reviewed_at='2000-01-01'`);
  assert.equal(await val(`SELECT employee_id::text AS value FROM digital_form_submissions`),emp);
  assert.equal(await val(`SELECT reviewer_id::text AS value FROM digital_form_submissions`),other);
  await asUser(actor);
 });
 await t.test('push endpoint upsert cannot take another account subscription', async () => {
  await exec('SET ROLE authenticated');
  await assert.rejects(exec(`INSERT INTO attendance_push_subscriptions VALUES('${actor}','${emp}','https://push.example/secret','{}') ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,employee_id=excluded.employee_id`),/row-level security/);
  await exec(`INSERT INTO attendance_push_subscriptions VALUES('${actor}','${emp}','https://push.example/own','{}') ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id`);
  await exec('RESET ROLE');
  assert.equal(await val(`SELECT user_id::text AS value FROM attendance_push_subscriptions WHERE endpoint='https://push.example/secret'`),other);
 });
 } finally { await db.close(); }
});
