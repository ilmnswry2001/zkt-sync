WITH deps AS (
  SELECT to_regprocedure('public.is_erp_owner()') IS NOT NULL
    AND to_regprocedure('public.is_planning_department_member()') IS NOT NULL
    AND to_regprocedure('public.read_project_ctr_comparison(uuid,date)') IS NOT NULL
    AND to_regclass('public.project_ctr_quantities') IS NOT NULL
    AND EXISTS (SELECT FROM pg_catalog.pg_proc p
      WHERE p.oid=to_regprocedure('public.save_project_ctr_quantity(uuid,uuid,date,date,boolean,integer)')
        AND md5(replace(p.prosrc,chr(13),''))='5c72a72275d3a05690f7366a96d1d2a1'
        AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']::text[]) AS ready
)
SELECT CASE WHEN NOT deps.ready THEN 'REVIEW'
  WHEN p.oid IS NULL THEN 'READY'
  WHEN p.prosecdef AND p.proconfig @> ARRAY['search_path=""']::text[]
    AND md5(replace(p.prosrc,chr(13),''))='210c21472e23a55795ea5e3e18cfd6ad'
    AND has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE') THEN 'APPLIED'
  ELSE 'REVIEW' END AS ctr_day_save
FROM deps LEFT JOIN pg_catalog.pg_proc p ON p.oid=to_regprocedure('public.save_ctr_day_quantities(uuid,date,jsonb)');
