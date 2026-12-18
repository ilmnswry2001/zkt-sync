-- Run before and after the migration. No employee rows are read.
with refs as (
  select to_regclass('public.forms') as forms,
    to_regprocedure('public.decide_employee_form(uuid,timestamptz,text,text,text)') as decision,
    to_regprocedure('public.approve_self_attendance_early_exit(uuid)') as old_exit
), checks as (
  select *,
    forms is not null and old_exit is not null
    and to_regprocedure('public.revise_employee_form(uuid,timestamptz,jsonb)') is not null
    and to_regprocedure('public.current_employee_id()') is not null
    and to_regprocedure('public.can_submit_employee_form(uuid,text)') is not null
    and to_regprocedure('public.leave_work_dates(uuid,date,date,boolean)') is not null
    and to_regclass('public.form_events') is not null
    and to_regclass('public.attendance_day_status') is not null
    and to_regclass('public.department_managers') is not null
    and to_regclass('public.leave_types') is not null
    and exists(select 1 from pg_class where oid=forms and relrowsecurity)
    and exists(select 1 from pg_policy where polrelid=forms and polname='create forms')
    and exists(select 1 from pg_trigger where tgrelid=forms and tgname='set_new_form_department' and tgenabled in ('O','A'))
    and exists(select 1 from pg_trigger where tgrelid=forms and tgname='audit_form_revision' and tgenabled in ('O','A'))
    as requirements,
    exists(select 1 from pg_trigger where tgrelid=forms and tgname='employee_form_submission' and tgenabled in ('O','A')) as event_trigger,
    has_any_column_privilege('authenticated',forms,'UPDATE') as direct_update,
    has_function_privilege('authenticated',old_exit,'EXECUTE') as old_exit_enabled
  from refs
)
select case
  when not requirements then 'REVIEW'
  when decision is null and not event_trigger and direct_update then 'READY'
  when decision is not null and event_trigger and not direct_update and not old_exit_enabled
    and has_function_privilege('authenticated',decision,'EXECUTE')
    and not has_function_privilege('anon',decision,'EXECUTE')
    and exists(select 1 from pg_proc where oid=decision and prosecdef
      and md5(replace(prosrc,chr(13),''))='95c52ac3c16d673db90a6ee35ac973c1')
    then 'APPLIED'
  else 'REVIEW' end as employee_form_approval,
  requirements, event_trigger, direct_update, old_exit_enabled
from checks;
