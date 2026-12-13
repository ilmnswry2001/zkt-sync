-- SELECT only, no report rows or wages. Run before and after the inventory review SQL.
-- READY: run 02 once. APPLIED: no action. REVIEW: stop and check the details.
WITH required(tbl,cols) AS (
  VALUES
    ('sites','id name ctr_code location start_date end_date'),
    ('profiles','id allowed_sections'),('user_roles','user_id role'),
    ('site_daily_reports','id site_id report_date notes updated_at created_at created_by'),
    ('site_daily_report_lines','id report_id kind item_name catalog_item_id total_count site_count workshop_count working_count idle_count workforce_notes'),
    ('report_catalog_items','id kind name'),
    ('site_work_plans','id site_id request_date specialties status final_plan created_at updated_at planning_notes ctr_overrun_reason'),
    ('site_work_plan_decisions','id plan_id actor_id decided_at next_status'),
    ('project_ctr_quantities','site_id catalog_item_id starts_on ends_on quantity is_override'),
    ('wage_rates','id title daily_rate currency created_at updated_at'),
    ('warehouse_items','id name unit kind'),('stock_movements','site_id movement_date movement_type item_id qty_delta')
), missing AS (
  SELECT tbl||'.'||col AS part FROM required CROSS JOIN LATERAL unnest(string_to_array(cols,' ')) col
  WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid=to_regclass('public.'||tbl)
    AND a.attname=col AND NOT a.attisdropped)
  UNION ALL SELECT fn FROM unnest(ARRAY['public.current_work_plan_permissions()',
    'public.is_planning_department_member()','public.is_admin(uuid)','auth.uid()']) fn
    WHERE to_regprocedure(fn) IS NULL
  UNION ALL SELECT 'public.has_role' WHERE NOT EXISTS(SELECT FROM pg_proc
    WHERE pronamespace='public'::regnamespace AND proname='has_role' AND pronargs=2)
), expected(signature,body_hash,exposed) AS (
  VALUES
    ('public.daily_inventory_access(boolean)','d45373dccc8be8ff786882a2fa717011',false),
    ('public.daily_inventory_source(date,uuid)','af6621c8eb43164dd8139a00b3d46597',false),
    ('public.daily_inventory_board(date,boolean,text,text,text,integer)','d475268110eec3e87a174e84caa60f0a',true),
    ('public.daily_inventory_detail(date,uuid,boolean)','fd483cf552c8b0e702e7d6344c828eb2',true),
    ('public.decide_daily_inventory(date,uuid,text,text,text)','13b55c2ca0bd2311f857721db2914cb3',true),
    ('public.daily_inventory_materials(date,uuid)','8951ae4ac6f5c913ac2fbb38066116ea',true)
), checks AS (
  SELECT e.signature,p.oid,
    md5(replace(p.prosrc,chr(13),''))=CASE
      WHEN to_regprocedure('public.is_erp_owner()') IS NULL THEN e.body_hash
      WHEN e.signature='public.daily_inventory_access(boolean)' THEN '08778d7dc31c07562bd15eb3b20e08bc'
      WHEN e.signature='public.daily_inventory_materials(date,uuid)' THEN '84b98ea448aafddb0a7b02a0d7b486e0'
      ELSE e.body_hash END
    AND has_function_privilege('authenticated',p.oid,'EXECUTE')=e.exposed
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AS ok
  FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), audit AS (
  SELECT oid,relrowsecurity AND NOT has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')
     AND NOT has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') AS protected
  FROM pg_class WHERE oid=to_regclass('public.daily_inventory_decisions')
)
SELECT CASE WHEN EXISTS(SELECT FROM missing) THEN 'REVIEW'
    WHEN NOT EXISTS(SELECT FROM audit) AND count(oid)=0 THEN 'READY'
    WHEN (SELECT protected FROM audit) IS TRUE AND count(*) FILTER(WHERE ok)=count(*) THEN 'APPLIED'
    ELSE 'REVIEW' END AS daily_inventory_review,
  ARRAY(SELECT part FROM missing ORDER BY part) AS missing_prerequisites,
  count(*) FILTER(WHERE ok) AS verified_functions,
  (SELECT protected FROM audit) AS audit_protected,
  array_agg(signature) FILTER(WHERE oid IS NOT NULL AND ok IS NOT TRUE) AS incompatible_functions
FROM checks;
