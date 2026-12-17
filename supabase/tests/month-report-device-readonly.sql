select coalesce((select case md5(replace(p.prosrc,chr(13),''))
 when 'a0761f622fe417543985569edf657285' then 'READY'
 when 'b1cfc105ac9cdaf8e2413d669c8d2783' then 'APPLIED'
 else 'REVIEW' end from pg_catalog.pg_proc p where p.oid=to_regprocedure('public.personal_punch_month(uuid,date)')
 and p.prosecdef and p.proconfig @> array['search_path=""']::text[]
 and has_function_privilege('authenticated',p.oid,'EXECUTE')
 and not has_function_privilege('anon',p.oid,'EXECUTE')
 and (select count(*) from pg_catalog.pg_attribute where attrelid=to_regclass('public.employees')
  and not attisdropped and attname in ('attendance_device_id','position'))=2), 'REVIEW') as monthly_device_identity;
