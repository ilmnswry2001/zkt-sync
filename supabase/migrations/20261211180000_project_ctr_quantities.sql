-- The existing ERP schema has one organization per database.
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS is_planning_department boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS departments_one_planning_department
  ON public.departments (is_planning_department) WHERE is_planning_department;

CREATE FUNCTION public.guard_planning_department_flag()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF (
    (TG_OP = 'INSERT' AND NEW.is_planning_department)
    OR (TG_OP = 'UPDATE' AND NEW.is_planning_department IS DISTINCT FROM OLD.is_planning_department)
  ) AND auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_planning_department_flag BEFORE INSERT OR UPDATE ON public.departments
FOR EACH ROW EXECUTE FUNCTION public.guard_planning_department_flag();

CREATE FUNCTION public.is_planning_department_member()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.departments d
    WHERE d.is_planning_department AND (
      d.manager_user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.user_departments ud WHERE ud.department_id = d.id AND ud.user_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.id = public.current_employee_id() AND e.department_id = d.id AND e.status = 'active'
      )
    )
  );
$$;
REVOKE ALL ON FUNCTION public.is_planning_department_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_planning_department_member() TO authenticated;

CREATE FUNCTION public.set_planning_department(p_department uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE insufficient_privilege; END IF;
  LOCK TABLE public.departments IN SHARE ROW EXCLUSIVE MODE;
  IF NOT EXISTS (SELECT 1 FROM public.departments WHERE id = p_department) THEN
    RAISE EXCEPTION 'القسم غير موجود';
  END IF;
  UPDATE public.departments SET is_planning_department = false
  WHERE is_planning_department AND id <> p_department;
  UPDATE public.departments SET is_planning_department = true WHERE id = p_department;
END;
$$;
REVOKE ALL ON FUNCTION public.set_planning_department(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_planning_department(uuid) TO authenticated;

CREATE TABLE public.project_ctr_quantities (
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  catalog_item_id uuid NOT NULL REFERENCES public.report_catalog_items(id),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  is_override boolean NOT NULL DEFAULT false,
  quantity integer NOT NULL CHECK (quantity >= 0),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (site_id, catalog_item_id, is_override, starts_on, ends_on),
  CHECK (isfinite(starts_on) AND isfinite(ends_on) AND starts_on <= ends_on),
  CHECK (NOT is_override OR starts_on = ends_on)
);
ALTER TABLE public.project_ctr_quantities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_ctr_quantities FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.save_project_ctr_quantity(
  p_site uuid, p_specialty uuid, p_start date, p_end date, p_override boolean, p_quantity integer
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_planning_department_member() THEN RAISE insufficient_privilege; END IF;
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
REVOKE ALL ON FUNCTION public.save_project_ctr_quantity(uuid, uuid, date, date, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_project_ctr_quantity(uuid, uuid, date, date, boolean, integer) TO authenticated;

CREATE FUNCTION public.read_project_ctr_comparison(p_site uuid, p_date date)
RETURNS TABLE (
  specialty_id uuid, specialty text, ctr_qty integer, engineer_qty numeric, actual_qty bigint,
  has_request boolean, has_report boolean, active_specialty boolean
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (
    public.is_planning_department_member() OR public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr')
  ) THEN RAISE insufficient_privilege; END IF;
  IF p_site IS NULL OR p_date IS NULL OR NOT isfinite(p_date) THEN
    RAISE EXCEPTION 'اختر الموقع وتاريخ التشغيل';
  END IF;
  RETURN QUERY
  WITH request AS (
    SELECT p.specialties FROM public.site_work_plans p
    WHERE p.site_id = p_site AND p.request_date = p_date
    ORDER BY p.created_at DESC, p.id DESC LIMIT 1
  ), report AS (
    SELECT r.id FROM public.site_daily_reports r WHERE r.site_id = p_site AND r.report_date = p_date
  ), plan_items AS (
    SELECT item.value AS spec FROM request
    CROSS JOIN LATERAL jsonb_array_elements(request.specialties) item(value)
  ), catalog AS (
    SELECT c.id, c.name, NOT c.is_archived AS active
    FROM public.report_catalog_items c WHERE c.kind = 'worker_specialty'
  ), reference_qty AS (
    SELECT DISTINCT ON (q.catalog_item_id) q.catalog_item_id, q.quantity
    FROM public.project_ctr_quantities q
    WHERE q.site_id = p_site AND p_date BETWEEN q.starts_on AND q.ends_on
    ORDER BY q.catalog_item_id, q.is_override DESC
  ), actual AS (
    SELECT DISTINCT ON (c.id) c.id, l.total_count::bigint AS amount
    FROM report r JOIN public.site_daily_report_lines l ON l.report_id = r.id AND l.kind = 'worker_specialty'
    JOIN catalog c ON c.id = l.catalog_item_id OR (l.catalog_item_id IS NULL AND c.name = l.item_name)
    ORDER BY c.id, l.created_at DESC, l.id DESC
  ), planned AS (
    SELECT c.id, sum((p.spec->>'quantity')::numeric) AS amount
    FROM plan_items p JOIN catalog c ON
      c.id::text = p.spec->>'catalog_item_id'
      OR (p.spec->>'catalog_item_id' IS NULL AND c.name = p.spec->>'specialty')
    WHERE jsonb_typeof(p.spec->'quantity') = 'number'
    GROUP BY c.id
  ), matched AS (
    SELECT c.id, c.name, q.quantity, p.amount AS planned, a.amount AS actual, c.active
    FROM catalog c LEFT JOIN reference_qty q ON q.catalog_item_id = c.id
    LEFT JOIN planned p ON p.id = c.id LEFT JOIN actual a ON a.id = c.id
    WHERE c.active OR q.catalog_item_id IS NOT NULL OR p.id IS NOT NULL OR a.id IS NOT NULL
  ), unmatched_plan AS (
    SELECT coalesce(p.spec->>'specialty', 'تخصص غير معروف') AS name, sum((p.spec->>'quantity')::numeric) AS amount
    FROM plan_items p WHERE jsonb_typeof(p.spec->'quantity') = 'number' AND NOT EXISTS (
      SELECT 1 FROM catalog c WHERE c.id::text = p.spec->>'catalog_item_id'
        OR (p.spec->>'catalog_item_id' IS NULL AND c.name = p.spec->>'specialty')
    ) GROUP BY 1
  ), unmatched_report AS (
    SELECT l.item_name AS name, sum(l.total_count)::bigint AS amount
    FROM report r JOIN public.site_daily_report_lines l ON r.id = l.report_id AND l.kind = 'worker_specialty'
    WHERE NOT EXISTS (
      SELECT 1 FROM catalog c WHERE c.id = l.catalog_item_id OR (l.catalog_item_id IS NULL AND c.name = l.item_name)
    ) GROUP BY l.item_name
  ), combined AS (
    SELECT m.id, m.name, m.quantity, m.planned, m.actual, m.active FROM matched m
    UNION ALL
    SELECT NULL::uuid, coalesce(p.name, r.name), NULL::integer, p.amount, r.amount, false
    FROM unmatched_plan p FULL JOIN unmatched_report r ON p.name = r.name
  )
  SELECT c.id, c.name, c.quantity, c.planned, c.actual,
    EXISTS (SELECT 1 FROM request), EXISTS (SELECT 1 FROM report), c.active
  FROM combined c ORDER BY c.name, c.id;
END;
$$;
REVOKE ALL ON FUNCTION public.read_project_ctr_comparison(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_project_ctr_comparison(uuid, date) TO authenticated;
