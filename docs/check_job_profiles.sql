-- Read only. READY before installation, APPLIED afterwards. REVIEW means stop.
with c as (select
 to_regprocedure('public.personnel_register_allowed()') is not null and
 current_setting('server_version_num')::int >= 150000 and
 (select count(*)=5 from information_schema.columns where table_schema='public' and table_name='employees'
 and column_name in ('id','employee_no','full_name','position','department_name')) as prerequisites,
 to_regclass('public.employee_job_profiles') as records,
 to_regprocedure('public.stamp_job_profile()') as stamp)
select case when not prerequisites then 'REVIEW'
 when records is null and stamp is null then 'READY'
 when exists(select from pg_class where oid=records and relrowsecurity)
 and exists(select from pg_policy where polrelid=records and polname='personnel_job_version')
 and exists(select from pg_trigger where tgrelid=records and tgfoid=stamp and tgenabled in ('O','A'))
 and has_table_privilege('authenticated',records,'select') and has_table_privilege('authenticated',records,'insert') and not has_table_privilege('authenticated',records,'update,delete')
 and not has_table_privilege('anon',records,'select')
 then 'APPLIED' else 'REVIEW' end as job_profiles, * from c;
