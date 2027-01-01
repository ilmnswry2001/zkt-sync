with f as (select md5(btrim(replace(prosrc,chr(13),''), E' \n\t')) digest from pg_proc
 where oid=to_regprocedure('public.official_letters(jsonb)') and prosecdef),
 helper as (select oid from pg_proc where pronamespace=to_regnamespace('erp_letters') and proname='routing_gaps' and md5(btrim(replace(prosrc,chr(13),''), E' \n\t'))='5026fcb9e8a61d9cc5c2b49936b50c82')
select case when exists(select from helper where not has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute'))
 then case (select digest from f) when '9b9103efbcb1d4fd7b7cbce1a0879b3b' then 'READY' when 'e7004db8d271148e4fb138d59e662d78' then 'APPLIED' else 'REVIEW' end
 else 'REVIEW' end steps_status;
