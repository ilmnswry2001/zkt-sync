with f as (select md5(btrim(replace(prosrc,chr(13),''), E' \n\t')) digest from pg_proc
 where oid=to_regprocedure('public.official_letters(jsonb)') and prosecdef),
 helper as (select oid from pg_proc where pronamespace=to_regnamespace('erp_letters') and proname='routing_gaps' and md5(btrim(replace(prosrc,chr(13),''), E' \n\t'))='5026fcb9e8a61d9cc5c2b49936b50c82')
select case when (select digest from f)='bf96e49b084d208c504494b8ed8e71b5' and to_regprocedure('public.letter_routing(jsonb)') is not null
 and not exists(select from pg_proc where pronamespace=to_regnamespace('erp_letters') and proname='routing_gaps') then 'READY'
 when (select digest from f)='9b9103efbcb1d4fd7b7cbce1a0879b3b' and exists(select from helper where not has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute')) then 'APPLIED'
 else 'REVIEW' end queue_status;
