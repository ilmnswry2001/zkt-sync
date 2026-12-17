select coalesce((select case md5(replace(p.prosrc,chr(13),''))
 when '5d406703e551e2d1781b458636463881' then 'READY'
 when '50b64fa68f0b04e6df66562e3c9a2722' then 'APPLIED'
 else 'REVIEW' end from pg_catalog.pg_proc p where p.oid=to_regprocedure('public.classify_plan_punch()')
 and p.prosecdef and p.proconfig @> array['search_path=""']::text[]
 and exists(select from pg_catalog.pg_trigger t where t.tgfoid=p.oid and t.tgrelid=to_regclass('public.attendance_logs') and t.tgname='classify_plan_punch' and t.tgenabled in ('O','A'))), 'REVIEW') as plan_work_day;
