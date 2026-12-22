-- Read-only. Run before and after the quick chat migration.
select name,to_regclass(name) is not null as prerequisite
from unnest(array['public.profiles','public.departments','public.user_departments',
'public.user_roles','storage.buckets','storage.objects']) name;
select to_regprocedure('public.is_admin(uuid)') is not null as has_admin_check,
 exists(select from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='allowed_sections') as page_scope;
select to_regnamespace('quick_chat') is not null as chat_schema,
 to_regprocedure('public.quick_chat_api(text,jsonb)') is not null as chat_api,
 to_regprocedure('public.quick_chat_file(text,boolean)') is not null as file_check,
 exists(select from storage.buckets where id='quick-chat' and not public) as private_bucket,
 (select count(*) from pg_policies where schemaname='storage' and policyname in ('quick_chat_upload','quick_chat_download')) as storage_policies,
 exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='quick_chat_updates') as realtime;
select relname,relrowsecurity as rls,has_table_privilege('anon',oid,'select') as anonymous_read
from pg_class where relkind='r' and (relnamespace=to_regnamespace('quick_chat') or oid=to_regclass('public.quick_chat_updates'));
