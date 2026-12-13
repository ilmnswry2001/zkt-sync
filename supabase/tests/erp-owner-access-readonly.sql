-- Read-only, for the SQL editor. No employee, account or wage values are returned.
-- READY = install once. APPLIED = no action. REVIEW = stop.
WITH candidates AS (
  SELECT u.id FROM auth.users u
    WHERE lower(u.email) = 'admin@attendance.app' AND u.email_confirmed_at IS NOT NULL
      AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND public.is_admin(u.id)
), binding AS (
  SELECT count(*)=1 AS valid, min(id::text) AS uid FROM candidates
), expected(signature,baseline,updated,exposed,definer) AS (
  VALUES
    ('public.save_project_ctr_quantity(uuid,uuid,date,date,boolean,integer)', '7ec48ada864a7a51414e9be418c88b6e', '5c72a72275d3a05690f7366a96d1d2a1', true, true),
    ('public.daily_inventory_access(boolean)', 'd45373dccc8be8ff786882a2fa717011', '08778d7dc31c07562bd15eb3b20e08bc', false, true),
    ('public.daily_inventory_materials(date,uuid)', '8951ae4ac6f5c913ac2fbb38066116ea', '84b98ea448aafddb0a7b02a0d7b486e0', true, false)
), actual AS (
  SELECT e.*,md5(replace(p.prosrc,chr(13),'')) AS body_hash,
    p.prosecdef = e.definer AND p.proconfig @> ARRAY['search_path=""']::text[]
    AND has_function_privilege('authenticated',p.oid,'EXECUTE') = e.exposed
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AS safe
  FROM expected e LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(e.signature)
), owner_function AS (
  SELECT p.oid, p.prosecdef AND p.proconfig @> ARRAY['search_path=""']::text[]
    AND has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
    AND md5(replace(replace(p.prosrc,chr(13),''),b.uid,'@id@'))='ac68dfb21ff5f3e30f12cad87181a6a8' AS ok
  FROM binding b LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure('public.is_erp_owner()')
), prerequisites AS (
  SELECT to_regprocedure('public.current_work_plan_permissions()') IS NOT NULL
    AND to_regprocedure('public.is_planning_department_member()') IS NOT NULL
    AND to_regprocedure('public.decide_daily_inventory(date,uuid,text,text,text)') IS NOT NULL
    AND to_regprocedure('public.daily_inventory_board(date,boolean,text,text,text,integer)') IS NOT NULL
    AND to_regprocedure('public.daily_inventory_detail(date,uuid,boolean)') IS NOT NULL AS ready
)
SELECT CASE
  WHEN NOT b.valid OR NOT r.ready THEN 'REVIEW'
  WHEN f.oid IS NULL AND NOT EXISTS (
    SELECT FROM actual WHERE safe IS NOT TRUE OR body_hash IS DISTINCT FROM baseline
  ) THEN 'READY'
  WHEN f.ok IS TRUE AND NOT EXISTS (
    SELECT FROM actual WHERE safe IS NOT TRUE OR body_hash IS DISTINCT FROM updated
  ) THEN 'APPLIED'
  ELSE 'REVIEW' END AS erp_owner_access,
  b.valid AS confirmed_active_admin, r.ready AS workflow_present,
  f.ok AS verified_owner_function,
  ARRAY(SELECT signature FROM actual WHERE safe IS NOT TRUE
    OR body_hash IS DISTINCT FROM CASE WHEN f.oid IS NULL THEN baseline ELSE updated END) AS mismatched_functions
FROM binding b CROSS JOIN owner_function f CROSS JOIN prerequisites r;
