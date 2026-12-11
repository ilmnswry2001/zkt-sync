ALTER TABLE public.site_work_plans ADD COLUMN IF NOT EXISTS submission_key uuid;
ALTER TABLE public.site_work_plans ADD COLUMN IF NOT EXISTS applicant_name text;
ALTER TABLE public.site_work_plans ADD COLUMN IF NOT EXISTS engineer_notes text;
ALTER TABLE public.plan_staffing_permissions ADD COLUMN IF NOT EXISTS can_approve boolean NOT NULL DEFAULT false;
ALTER TABLE public.site_work_plans ADD COLUMN IF NOT EXISTS ctr_overrun_reason text
  CHECK (ctr_overrun_reason IS NULL OR (
    char_length(ctr_overrun_reason) <= 1000 AND ctr_overrun_reason ~ '[^[:space:]]'
  ));
CREATE UNIQUE INDEX IF NOT EXISTS site_work_plans_submission_key
  ON public.site_work_plans (requested_by, submission_key) WHERE submission_key IS NOT NULL;

CREATE TABLE public.site_work_plan_decisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id uuid NOT NULL REFERENCES public.site_work_plans(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  previous_status text NOT NULL,
  next_status text NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.site_work_plan_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_work_plan_decisions FROM PUBLIC, anon, authenticated;

-- Some installations have the base plans table but skipped the workflow hardening migration.
DO $compat$
BEGIN
  IF to_regprocedure('public.can_approve_site_work_plans(uuid)') IS NULL THEN
    EXECUTE $create$
      CREATE FUNCTION public.can_approve_site_work_plans(_user_id uuid)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
      AS $body$
        SELECT public.is_admin(_user_id)
          OR public.has_role(_user_id, 'hr')
          OR public.has_role(_user_id, 'supervisor')
          OR public.has_role(_user_id, 'department_manager');
      $body$;
    $create$;
    REVOKE ALL ON FUNCTION public.can_approve_site_work_plans(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.can_approve_site_work_plans(uuid) TO authenticated, service_role;
  END IF;
  IF to_regprocedure('public.can_operate_site_work_plans(uuid)') IS NULL THEN
    EXECUTE $create$
      CREATE FUNCTION public.can_operate_site_work_plans(_user_id uuid)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
      AS $body$
        SELECT public.can_approve_site_work_plans(_user_id)
          OR public.has_role(_user_id, 'engineer')
          OR public.has_role(_user_id, 'site_admin');
      $body$;
    $create$;
    REVOKE ALL ON FUNCTION public.can_operate_site_work_plans(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.can_operate_site_work_plans(uuid) TO authenticated, service_role;
  END IF;
END;
$compat$;

CREATE FUNCTION public.current_work_plan_permissions()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'planning_member', public.is_planning_department_member(),
    'can_approve', public.is_admin(auth.uid()) OR (
      public.is_planning_department_member() AND (
        public.can_approve_site_work_plans(auth.uid()) OR EXISTS (
          SELECT 1 FROM public.plan_staffing_permissions p WHERE p.user_id = auth.uid() AND p.can_approve
        )
      )
    ),
    'can_confirm', public.can_operate_site_work_plans(auth.uid()) OR EXISTS (
      SELECT 1 FROM public.plan_staffing_permissions p
      WHERE p.user_id = auth.uid() AND (p.can_staff_all OR cardinality(p.specialties) > 0)
    )
  );
$$;
REVOKE ALL ON FUNCTION public.current_work_plan_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_work_plan_permissions() TO authenticated;

DROP POLICY IF EXISTS "Site work plans read access" ON public.site_work_plans;
CREATE POLICY "Site work plans read access" ON public.site_work_plans FOR SELECT TO authenticated
  USING (
    requested_by = auth.uid() OR public.is_planning_department_member()
    OR public.is_admin(auth.uid())
    OR (status <> 'requested' AND public.can_operate_site_work_plans(auth.uid()))
    OR (status IN ('planning_approved','management_review') AND (public.current_work_plan_permissions()->>'can_confirm')::boolean)
  );

DROP POLICY IF EXISTS "Site work plans delete access" ON public.site_work_plans;
CREATE POLICY "Site work plans delete access" ON public.site_work_plans FOR DELETE TO authenticated
  USING (status = 'requested' AND (public.current_work_plan_permissions()->>'can_approve')::boolean);

DROP POLICY IF EXISTS "Site work plans update access" ON public.site_work_plans;
CREATE POLICY "Site work plans update access" ON public.site_work_plans FOR UPDATE TO authenticated
  USING (
    (public.current_work_plan_permissions()->>'can_approve')::boolean
    OR (status IN ('planning_approved','management_review') AND (public.current_work_plan_permissions()->>'can_confirm')::boolean)
  )
  WITH CHECK (
    (public.current_work_plan_permissions()->>'can_approve')::boolean
    OR (status IN ('planning_approved','management_review') AND (public.current_work_plan_permissions()->>'can_confirm')::boolean)
  );

CREATE OR REPLACE FUNCTION public.guard_site_work_plan_workflow()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  access jsonb := public.current_work_plan_permissions();
  editable_fields text[];
BEGIN
  IF OLD.status = 'requested' AND NEW.status = 'planning_approved' AND (access->>'can_approve')::boolean THEN
    editable_fields := ARRAY['status','planning_notes'];
  ELSIF OLD.status = 'planning_approved' AND NEW.status = 'management_review' AND (access->>'can_confirm')::boolean THEN
    editable_fields := ARRAY['status','management_notes'];
  ELSIF OLD.status = 'management_review' AND NEW.status = 'finalized' AND (access->>'can_approve')::boolean THEN
    IF jsonb_typeof(NEW.final_plan) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'وثيقة الخطة النهائية مطلوبة';
    END IF;
    editable_fields := ARRAY['status','final_plan','engineer_notes'];
  ELSIF OLD.status = NEW.status AND OLD.status IN ('planning_approved','management_review')
        AND (access->>'can_confirm')::boolean THEN
    editable_fields := ARRAY['assigned_staff','management_notes'];
    IF NEW.assigned_staff IS DISTINCT FROM OLD.assigned_staff AND NOT (
      public.can_approve_site_work_plans(auth.uid())
      OR public.has_role(auth.uid(), 'planning_officer')
      OR EXISTS (SELECT 1 FROM public.plan_staffing_permissions p WHERE p.user_id = auth.uid() AND p.can_staff_all)
    ) AND EXISTS (
      SELECT 1
      FROM (
        (SELECT value FROM jsonb_array_elements(NEW.assigned_staff)
         EXCEPT SELECT value FROM jsonb_array_elements(OLD.assigned_staff))
        UNION ALL
        (SELECT value FROM jsonb_array_elements(OLD.assigned_staff)
         EXCEPT SELECT value FROM jsonb_array_elements(NEW.assigned_staff))
      ) changed
      WHERE NOT EXISTS (
        SELECT 1 FROM public.plan_staffing_permissions p
        WHERE p.user_id = auth.uid() AND changed.value->>'specialty' = ANY(p.specialties)
      )
    ) THEN RAISE EXCEPTION 'لا تملك صلاحية تعديل كادر هذا التخصص'; END IF;
  ELSE
    RAISE EXCEPTION 'انتقال حالة الخطة أو تعديلها غير مسموح';
  END IF;

  IF (to_jsonb(NEW) - (editable_fields || ARRAY['updated_at'])) IS DISTINCT FROM
     (to_jsonb(OLD) - (editable_fields || ARRAY['updated_at'])) THEN
    RAISE EXCEPTION 'يتضمن الإجراء حقولاً لا يسمح بتعديلها';
  END IF;
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.site_work_plan_decisions(plan_id, actor_id, previous_status, next_status)
    VALUES (OLD.id, auth.uid(), OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_site_work_plan_workflow ON public.site_work_plans;
CREATE TRIGGER trg_guard_site_work_plan_workflow
BEFORE UPDATE ON public.site_work_plans
FOR EACH ROW EXECUTE FUNCTION public.guard_site_work_plan_workflow();

-- Request creation is restricted to the authenticated, idempotent RPC.
DROP POLICY IF EXISTS "Site work plans write access" ON public.site_work_plans;
REVOKE INSERT ON public.site_work_plans FROM authenticated;

CREATE FUNCTION public.read_site_request_ctr_limits(p_site uuid, p_date date)
RETURNS TABLE(specialty text, quantity integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT DISTINCT ON (c.id) c.name, q.quantity
  FROM public.project_ctr_quantities q
  JOIN public.report_catalog_items c ON c.id = q.catalog_item_id
  JOIN public.sites s ON s.id = q.site_id AND s.status = 'active'
  WHERE auth.uid() IS NOT NULL AND q.site_id = p_site AND p_date BETWEEN q.starts_on AND q.ends_on
  ORDER BY c.id, q.is_override DESC;
$$;
REVOKE ALL ON FUNCTION public.read_site_request_ctr_limits(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_site_request_ctr_limits(uuid, date) TO authenticated;

CREATE FUNCTION public.submit_site_work_plan(
  p_submission uuid, p_site uuid, p_date date, p_applicant text, p_notes text, p_specialties jsonb,
  p_ctr_overrun_reason text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  site_label text;
  actor_label text;
  result uuid;
  normalized jsonb;
  exceeds_ctr boolean;
  overrun_reason text;
BEGIN
  IF actor IS NULL THEN RAISE insufficient_privilege; END IF;
  SELECT p.id INTO result FROM public.site_work_plans p
  WHERE p.requested_by = actor AND p.submission_key = p_submission;
  IF FOUND THEN RETURN result; END IF;
  IF p_submission IS NULL OR p_site IS NULL OR p_date IS NULL OR NOT isfinite(p_date)
     OR jsonb_typeof(p_specialties) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'بيانات طلب الخطة غير مكتملة';
  END IF;
  IF jsonb_array_length(p_specialties) NOT BETWEEN 1 AND 200
     OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(p_specialties) i
       WHERE jsonb_typeof(i) <> 'object' OR length(trim(coalesce(i->>'specialty',''))) NOT BETWEEN 1 AND 160
          OR coalesce(i->>'quantity','') !~ '^[1-9][0-9]{0,8}$'
     ) OR jsonb_array_length(p_specialties) <> (
       SELECT count(DISTINCT trim(i->>'specialty')) FROM jsonb_array_elements(p_specialties) i
     ) THEN RAISE EXCEPTION 'تحقق من التخصصات والكميات المطلوبة وعدم تكرار التخصص'; END IF;
  IF length(coalesce(p_applicant,'')) > 200 OR length(coalesce(p_notes,'')) > 5000 THEN
    RAISE EXCEPTION 'اسم طالب الخطة أو الملاحظات أطول من الحد المسموح';
  END IF;
  SELECT s.name INTO site_label FROM public.sites s WHERE s.id = p_site AND s.status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'اختر موقع عمل نشطاً'; END IF;
  SELECT coalesce(nullif(trim(p.full_name),''), p.email) INTO actor_label FROM public.profiles p WHERE p.id = actor;

  SELECT jsonb_agg((i.value - 'catalog_item_id') ||
    jsonb_build_object('specialty', trim(i.value->>'specialty'), 'quantity', (i.value->>'quantity')::integer) ||
    CASE WHEN c.id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('catalog_item_id', c.id) END
    ORDER BY i.ordinality)
  INTO normalized
  FROM jsonb_array_elements(p_specialties) WITH ORDINALITY AS i(value, ordinality)
  LEFT JOIN public.report_catalog_items c
    ON c.kind = 'worker_specialty' AND c.name = trim(i.value->>'specialty');

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(normalized) AS item(value)
    JOIN public.read_site_request_ctr_limits(p_site, p_date) AS ctr ON ctr.specialty = item.value->>'specialty'
    WHERE (item.value->>'quantity')::integer > ctr.quantity
  ) INTO exceeds_ctr;
  IF exceeds_ctr THEN
    -- Match the request form's Unicode whitespace trimming independently of database locale.
    overrun_reason := nullif(btrim(p_ctr_overrun_reason,
      U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'
    ), '');
    IF overrun_reason IS NULL THEN RAISE EXCEPTION 'أدخل سبب تجاوز كمية CTR قبل إرسال الطلب' USING ERRCODE = 'PCT01'; END IF;
    IF char_length(overrun_reason) > 1000 THEN RAISE EXCEPTION 'سبب تجاوز CTR يجب ألا يتجاوز 1000 حرف'; END IF;
  END IF;

  INSERT INTO public.site_work_plans (
    submission_key, site_id, site_name, requested_by, requested_by_name, applicant_name, request_date,
    status, request_notes, specialties, assigned_staff, ctr_overrun_reason
  ) VALUES (
    p_submission, p_site, site_label, actor, actor_label, coalesce(nullif(trim(p_applicant),''),actor_label),
    p_date, 'requested', nullif(trim(p_notes),''), normalized, '[]'::jsonb, overrun_reason
  )
  ON CONFLICT (requested_by, submission_key) WHERE submission_key IS NOT NULL DO NOTHING
  RETURNING id INTO result;
  IF result IS NULL THEN
    SELECT p.id INTO result FROM public.site_work_plans p
    WHERE p.requested_by = actor AND p.submission_key = p_submission;
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_site_work_plan(uuid, uuid, date, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_site_work_plan(uuid, uuid, date, text, text, jsonb, text) TO authenticated;
