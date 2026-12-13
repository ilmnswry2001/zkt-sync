-- Only the confirmed active administrator can become the ERP owner.
BEGIN;
DO $install$
DECLARE
  owner_id uuid;
  existing_id uuid;
BEGIN
  SELECT q.id INTO STRICT owner_id FROM (
    SELECT u.id FROM auth.users u
    WHERE lower(u.email) = 'admin@attendance.app' AND u.email_confirmed_at IS NOT NULL
      AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND public.is_admin(u.id)
  ) q;
  IF to_regclass('public.account_management_owner') IS NOT NULL THEN
    EXECUTE 'SELECT user_id FROM public.account_management_owner' INTO STRICT existing_id;
    IF existing_id IS DISTINCT FROM owner_id THEN
      RAISE EXCEPTION 'Account management owner differs. Review the identity before proceeding.';
    END IF;
  END IF;
  IF to_regprocedure('public.is_erp_owner()') IS NOT NULL
     OR NOT (to_regprocedure('public.current_work_plan_permissions()') IS NOT NULL
    AND to_regprocedure('public.is_planning_department_member()') IS NOT NULL
    AND to_regprocedure('public.decide_daily_inventory(date,uuid,text,text,text)') IS NOT NULL
    AND to_regprocedure('public.daily_inventory_board(date,boolean,text,text,text,integer)') IS NOT NULL
    AND to_regprocedure('public.daily_inventory_detail(date,uuid,boolean)') IS NOT NULL)
     OR EXISTS (
       WITH expected(signature,baseline,updated,exposed,definer) AS (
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
)
       SELECT FROM actual WHERE safe IS NOT TRUE OR body_hash IS DISTINCT FROM baseline
     ) THEN
    RAISE EXCEPTION 'Run the ERP owner read-only check. Continue only on READY.';
  END IF;

  -- Pin a verified UUID. Reusing the same email on a different account cannot
  -- transfer ownership. Recheck account status and admin rights on each call.
  EXECUTE format($ddl$
CREATE FUNCTION public.is_erp_owner()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $owner$
  SELECT EXISTS (
    SELECT FROM auth.users u
    WHERE u.id = auth.uid() AND u.id = %L::uuid
      AND lower(u.email) = 'admin@attendance.app' AND u.email_confirmed_at IS NOT NULL
      AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND public.is_admin(u.id)
  );
$owner$;
$ddl$, owner_id);
END;
$install$;
REVOKE ALL ON FUNCTION public.is_erp_owner() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_erp_owner() TO authenticated;

-- Preserve approval delegation, transaction locks, validation and caller RLS.
-- No change to department membership, roles or personnel records.
CREATE OR REPLACE FUNCTION public.save_project_ctr_quantity(
  p_site uuid, p_specialty uuid, p_start date, p_end date, p_override boolean, p_quantity integer
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT (public.is_erp_owner() OR public.is_planning_department_member()) THEN RAISE insufficient_privilege; END IF;
  IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end)
     OR p_start > p_end OR p_override IS NULL OR (p_override AND p_start <> p_end)
     OR p_quantity IS NULL OR p_quantity < 0 THEN
    RAISE EXCEPTION 'تحقق من نطاق التواريخ والكمية';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.report_catalog_items c
    WHERE c.id = p_specialty AND c.kind = 'worker_specialty' AND NOT c.is_archived
  ) THEN RAISE EXCEPTION 'اختر تخصصاً نشطاً'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = p_site
      AND (s.start_date IS NULL OR p_start >= s.start_date)
      AND (s.end_date IS NULL OR p_end <= s.end_date)
  ) THEN RAISE EXCEPTION 'نطاق الكمية خارج مدة المشروع'; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'project_ctr_quantities:' || p_site::text || ':' || p_specialty::text, 0
  ));
  IF EXISTS (
    SELECT 1 FROM public.project_ctr_quantities q
    WHERE q.site_id = p_site AND q.catalog_item_id = p_specialty AND q.is_override = p_override
      AND q.starts_on <= p_end AND q.ends_on >= p_start
      AND (q.starts_on, q.ends_on) <> (p_start, p_end)
  ) THEN RAISE EXCEPTION 'يتداخل النطاق مع نطاق CTR محفوظ للتخصص نفسه'; END IF;

  INSERT INTO public.project_ctr_quantities (site_id, catalog_item_id, starts_on, ends_on, is_override, quantity, changed_by)
  VALUES (p_site, p_specialty, p_start, p_end, p_override, p_quantity, auth.uid())
  ON CONFLICT (site_id, catalog_item_id, is_override, starts_on, ends_on)
  DO UPDATE SET quantity = excluded.quantity, changed_by = excluded.changed_by, updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.daily_inventory_access(p_cost boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
  WITH account AS (
    SELECT array_agg(r.role::text) roles FROM public.user_roles r WHERE r.user_id=auth.uid()
  )
  SELECT coalesce(auth.uid() IS NOT NULL AND (public.is_admin(auth.uid()) OR roles IS NOT NULL)
    AND CASE WHEN p_cost THEN (public.is_erp_owner() OR public.is_planning_department_member())
        AND (public.current_work_plan_permissions()->>'can_approve')::boolean
      ELSE public.is_admin(auth.uid()) OR (
        NOT ('engineer'=ANY(roles) OR roles=ARRAY['security_guard'])
        AND EXISTS (SELECT FROM public.profiles p WHERE p.id=auth.uid() AND (
          '/attendance'=ANY(p.allowed_sections) OR (p.allowed_sections IS NULL AND
          (NOT roles && ARRAY['planning_officer','warehouse_keeper','procurement_officer']
           OR roles && ARRAY['hr','supervisor','department_manager','site_admin']))))
      ) END,false)
  FROM account;
$$;

CREATE OR REPLACE FUNCTION public.daily_inventory_materials(p_day date,p_site uuid)
RETURNS TABLE(item_id uuid,item_name text,unit text,issued numeric,returned numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
  SELECT i.id,i.name,i.unit,-sum(m.qty_delta) FILTER(WHERE m.movement_type='issue'),
    sum(m.qty_delta) FILTER(WHERE m.movement_type='return')
  FROM public.stock_movements m JOIN public.warehouse_items i ON i.id=m.item_id
  WHERE m.site_id=p_site AND m.movement_date=p_day AND m.movement_type IN ('issue','return')
    AND i.kind='material' AND (public.is_erp_owner() OR public.is_planning_department_member())
    AND (public.current_work_plan_permissions()->>'can_approve')::boolean
  GROUP BY i.id,i.name,i.unit ORDER BY i.name,i.id;
$$;
COMMIT;
