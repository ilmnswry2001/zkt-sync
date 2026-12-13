-- Run before and after. This check reads metadata only.
select to_regclass('public.employee_penalties') as penalties,
  to_regclass('public.payroll_run_lines') as payroll_lines,
  to_regprocedure('public.can_submit_employee_form(uuid,text)') as permissions,
  to_regprocedure('public.save_staff_dispatch(uuid,timestamptz,date,uuid,uuid,text,text,text,text,uuid[])') as dispatch,
  exists(select from information_schema.columns where table_schema='public' and table_name='employee_certifications' and column_name='renewed_from_id') as renewal_ready,
  to_regclass('public.form_field_history') as history,
  to_regprocedure('public.revise_employee_form(uuid,timestamptz,jsonb)') as edit_form,
  to_regprocedure('public.certificate_register_page(text,text,text,text,integer)') as certificates,
  (select count(*) from pg_trigger where tgname in ('protect_penalty_revision','audit_form_revision') and tgenabled<>'D') as enabled_guards,
  exists(select from information_schema.role_table_grants where table_schema='public' and table_name='form_field_history' and grantee in ('anon','authenticated','PUBLIC') and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')) as unsafe_history_grant;
