// Isolated PGlite test only; never connects to the company database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE ?? '@electric-sql/pglite');
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const admin = uid(1), other = uid(2), finance = uid(3), ownEmployee = uid(10), otherEmployee = uid(11);
const ownRate = uid(20), otherRate = uid(21), run = uid(30), ownAddition = uid(40), otherAddition = uid(41);
const db = new PGlite();
const asAdmin = async () => {
  await db.exec(`RESET ROLE; SET request.jwt.claim.sub='${admin}'; SET test.admin='on'; SET ROLE authenticated;`);
};
const asFinance = async () => {
  await db.exec(`RESET ROLE; SET request.jwt.claim.sub='${finance}'; SET test.admin='off'; SET ROLE authenticated;`);
};
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,employee_id uuid);
CREATE TABLE public.employees(id uuid PRIMARY KEY,position text,wage_rate_id uuid);
CREATE TABLE public.wage_rates(id uuid PRIMARY KEY,title text NOT NULL,daily_rate numeric,monthly_rate numeric,overtime_hour_rate numeric,currency text,notes text,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.salary_additions(id uuid PRIMARY KEY,employee_id uuid,month date,kind text,description text,amount numeric,created_by uuid,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.payroll_runs(id uuid PRIMARY KEY,month date,status text NOT NULL DEFAULT 'draft',total_amount numeric,reviewed_by uuid,approved_by uuid,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.payroll_run_lines(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),payroll_run_id uuid,employee_id uuid,base_amount numeric,overtime_hours numeric,overtime_amount numeric,additions_amount numeric,deductions_amount numeric,advance_deduction numeric,net_amount numeric,calculation_snapshot jsonb);
CREATE TABLE public.payroll_recalculation_audit(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_id uuid,actor_id uuid,transaction_id bigint,previous_run jsonb,previous_lines jsonb,completed boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.employee_advances(id uuid PRIMARY KEY,employee_id uuid,status text);
CREATE TABLE public.employee_advance_installments(id uuid PRIMARY KEY,advance_id uuid,month date,amount numeric,deducted_amount numeric NOT NULL DEFAULT 0,status text,payroll_run_id uuid);
CREATE FUNCTION public.current_employee_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $$ SELECT employee_id FROM public.profiles WHERE id=auth.uid() $$;
CREATE FUNCTION public.normalize_payroll_specialty(p_title text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='public' AS $$ SELECT trim(regexp_replace(regexp_replace(regexp_replace(translate(lower(coalesce(p_title,'')),'أإآٱى','ااااي'),'[ًٌٍَُِّْٰـ]','','g'),'[^[:alnum:]]+',' ','g'),'(^| )ال','\\1','g')) $$;
CREATE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1=auth.uid() AND current_setting('test.admin',true)='on' $$;
CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1=auth.uid() AND current_setting('test.role',true)=$2 $$;
CREATE FUNCTION public.has_form_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
ALTER TABLE public.salary_additions ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_access ON public.salary_additions FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT USAGE ON SCHEMA public,auth TO authenticated,anon,service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated,service_role;
INSERT INTO public.profiles VALUES('${admin}','${ownEmployee}'),('${other}','${otherEmployee}'),('${finance}',NULL);
INSERT INTO public.employees VALUES('${ownEmployee}','مهندس','${ownRate}'),('${otherEmployee}','نجار','${otherRate}');
INSERT INTO public.wage_rates(id,title,daily_rate,monthly_rate,overtime_hour_rate,currency) VALUES('${ownRate}','مهندس',0,1000,0,'IQD'),('${otherRate}','نجار',0,2000,0,'IQD');
INSERT INTO public.salary_additions(id,employee_id,month,kind,amount) VALUES('${ownAddition}','${ownEmployee}','2026-12-01','bonus',100),('${otherAddition}','${otherEmployee}','2026-12-01','bonus',200);
INSERT INTO public.payroll_runs(id,month,status) VALUES('${run}','2026-12-01','review');`);
await db.exec(await readFile(new URL('../migrations/20261231083000_payroll_self_dealing_guard.sql', import.meta.url), 'utf8'));

test('financial self-dealing is blocked for every selected payroll path', async t => {
  try {
    await t.test('administrators cannot insert, change or delete their own additions', async () => {
      await asAdmin();
      await assert.rejects(db.query(`INSERT INTO public.salary_additions(id,employee_id,month,kind,amount) VALUES('${uid(42)}','${ownEmployee}','2026-12-01','bonus',999)`), { code: '42501' });
      await db.query(`UPDATE public.salary_additions SET amount=999 WHERE id='${ownAddition}'`);
      await db.query(`DELETE FROM public.salary_additions WHERE id='${ownAddition}'`);
      assert.equal((await db.query(`SELECT amount FROM public.salary_additions WHERE id='${ownAddition}'`)).rows[0].amount, '100');
      await db.query(`UPDATE public.salary_additions SET amount=250 WHERE id='${otherAddition}'`);
      assert.equal((await db.query(`SELECT amount FROM public.salary_additions WHERE id='${otherAddition}'`)).rows[0].amount, '250');
    });
    await t.test('administrators cannot raise their own linked or position-matching wage', async () => {
      await asAdmin();
      await assert.rejects(db.query(`UPDATE public.wage_rates SET monthly_rate=9999 WHERE id='${ownRate}'`), { code: '42501' });
      await assert.rejects(db.query(`INSERT INTO public.wage_rates(id,title,daily_rate,monthly_rate,overtime_hour_rate,currency) VALUES('${uid(22)}','مهندس',0,9999,0,'IQD')`), { code: '42501' });
      await assert.rejects(db.query(`SELECT public.approve_wage_rate('${ownRate}',(SELECT updated_at FROM public.wage_rates WHERE id='${ownRate}'),(now() AT TIME ZONE 'Asia/Baghdad')::date,'{"title":"مهندس","daily_rate":0,"monthly_rate":9999,"overtime_hour_rate":0,"currency":"IQD"}')`), { code: '42501' });
      await db.query(`UPDATE public.wage_rates SET monthly_rate=2500 WHERE id='${otherRate}'`);
      assert.equal((await db.query(`SELECT monthly_rate FROM public.wage_rates WHERE id='${otherRate}'`)).rows[0].monthly_rate, '2500');
    });
    await t.test('administrators cannot write or recalculate their own payroll line', async () => {
      await asAdmin();
      await assert.rejects(db.query(`INSERT INTO public.payroll_run_lines(payroll_run_id,employee_id,base_amount) VALUES('${run}','${ownEmployee}',9999)`), { code: '42501' });
      await assert.rejects(db.query(`SELECT public.recalculate_payroll_from_specialties('${run}','[{"employee_id":"${ownEmployee}","base_amount":9999,"overtime_hours":0,"overtime_amount":0,"additions_amount":0,"deductions_amount":0}]')`), { code: '42501' });
      assert.equal((await db.query(`SELECT count(*)::int AS count FROM public.payroll_run_lines WHERE payroll_run_id='${run}'`)).rows[0].count, 0);
      assert.equal((await db.query(`SELECT status FROM public.payroll_runs WHERE id='${run}'`)).rows[0].status, 'review');
      await db.query(`SELECT public.recalculate_payroll_from_specialties('${run}','[{"employee_id":"${otherEmployee}","base_amount":500,"overtime_hours":0,"overtime_amount":0,"additions_amount":0,"deductions_amount":0}]')`);
      assert.equal((await db.query(`SELECT net_amount FROM public.payroll_run_lines WHERE payroll_run_id='${run}' AND employee_id='${otherEmployee}'`)).rows[0].net_amount, '500');
    });
    await t.test('another authorised finance user can process the other employee', async () => {
      await asFinance();
      await db.exec(`SET test.role='accountant'`);
      await db.query(`INSERT INTO public.salary_additions(id,employee_id,month,kind,amount) VALUES('${uid(43)}','${otherEmployee}','2026-12-01','bonus',300)`);
      await db.query(`UPDATE public.wage_rates SET monthly_rate=2600 WHERE id='${otherRate}'`);
      assert.equal((await db.query(`SELECT monthly_rate FROM public.wage_rates WHERE id='${otherRate}'`)).rows[0].monthly_rate, '2600');
    });
  } finally {
    await db.close();
  }
});
