-- Run the same read-only checks before and after the migration.
-- Prerequisites must be true before running the migration. New objects should
-- be absent before installation and present afterwards. Do not rerun on conflicts.
select name, to_regclass('public.'||name) is not null as available
from unnest(array['employees','profiles','departments','employee_documents',
 'employee_certifications','training_requests','training_course_types']) name;
select to_regprocedure('public.can_manage_employee_documents()') is not null as document_permission,
 to_regprocedure('public.is_admin(uuid)') is not null as admin_permission,
 to_regclass('storage.objects') is not null as has_storage,
 exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='allowed_sections') as has_page_scope;
select name, c.oid is not null as installed,
 case when c.relkind='v' then 'security_invoker=true'=any(c.reloptions) else c.relrowsecurity end as protected
from unnest(array['personnel_register','personnel_archive','personnel_books','personnel_expiries','personnel_file_events']) name
left join pg_class c on c.oid=to_regclass('public.'||name);
select to_regprocedure('public.personnel_week(timestamp with time zone)') is not null as weekly,
 to_regprocedure('public.personnel_register_allowed()') is not null as permission_check,
 exists(select 1 from storage.buckets where id='personnel-archive' and public=false) as private_bucket,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
 and policyname in ('personnel_upload','personnel_download','personnel_cleanup')) as storage_policies;
