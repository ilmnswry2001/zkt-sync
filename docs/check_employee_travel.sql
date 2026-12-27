-- Read only. READY before installation, APPLIED afterwards. REVIEW means stop.
with c as (select
 to_regprocedure('public.personnel_register_allowed()') is not null and
 current_setting('server_version_num')::int >= 150000 and
 (select count(*)=7 from information_schema.columns where table_schema='public' and table_name='employees'
 and column_name in ('id','employee_no','full_name','nationality','passport_expiry','residency_no','residency_expiry')) as prerequisites,
 to_regclass('public.employee_travel') as records,
 to_regclass('public.employee_travel_register') as register_view,
 to_regprocedure('public.stamp_employee_travel()') as stamp)
select case when not prerequisites then 'REVIEW'
 when records is null and register_view is null and stamp is null then 'READY'
 when exists(select from pg_class where oid=records and relrowsecurity)
 and exists(select from pg_policy where polrelid=records and polname='travel_personnel')
 and exists(select from pg_trigger where tgrelid=records and tgfoid=stamp and tgenabled in ('O','A'))
 and exists(select from pg_class where oid=register_view and 'security_invoker=true'=any(reloptions))
 and has_table_privilege('authenticated',register_view,'select')
 and not has_table_privilege('anon',records,'select')
 then 'APPLIED' else 'REVIEW' end as travel_register, * from c;
