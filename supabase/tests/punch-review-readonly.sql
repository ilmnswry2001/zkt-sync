-- Read-only. Verify dependencies before installation and the trigger and RPCs afterwards.
select current_setting('server_version_num')::integer >= 150000 as postgres_15_or_newer,
 to_regprocedure('public.current_employee_id()') as employee_resolver,
 to_regprocedure('public.erp_finance_access()') as finance_guard,
 to_regclass('public.employee_weekly_schedules') as schedules,
 to_regclass('public.site_work_plans') as plans,
 to_regclass('public.payroll_runs') as payroll,
 to_regclass('public.punch_reviews') as reviews,
 to_regclass('public.reviewed_punches') as reviewed_logs,
 to_regprocedure('public.personal_punch_month(uuid,date)') as report,
 to_regprocedure('public.decide_plan_punch(uuid,boolean,text)') as decision,
 exists(select from pg_trigger where tgrelid='public.attendance_logs'::regclass and tgname='classify_plan_punch' and tgenabled<>'D') as trigger_enabled,
 exists(select from information_schema.role_table_grants where table_schema='public' and table_name='punch_reviews' and grantee in ('anon','authenticated','PUBLIC') and privilege_type in ('UPDATE','INSERT','DELETE','TRUNCATE')) as unsafe_write;
