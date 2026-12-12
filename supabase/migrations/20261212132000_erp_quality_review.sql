BEGIN;
CREATE TABLE public.erp_quality_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  entity_kind text NOT NULL,
  entity_id uuid NOT NULL,
  specialty_id uuid NOT NULL REFERENCES public.report_catalog_items(id),
  effective_date date NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  previous jsonb,
  current_value jsonb NOT NULL
);
ALTER TABLE public.erp_quality_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_quality_changes FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.can_manage_erp_quality()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT auth.uid() IS NOT NULL AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr')); $$;

CREATE FUNCTION public.read_erp_quality(p_kind text, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.can_manage_erp_quality() THEN RAISE insufficient_privilege; END IF;
  IF p_kind = 'employee' THEN
    RETURN coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.full_name,x.id) FROM (
      SELECT e.id,e.full_name,e.employee_no,e.position
      FROM public.employees e WHERE e.status='active' AND NOT EXISTS (
        SELECT 1 FROM public.report_catalog_items c WHERE c.kind='worker_specialty' AND NOT c.is_archived AND c.name=btrim(e.position)
      )
      ORDER BY e.full_name,e.id OFFSET greatest(p_offset,0) LIMIT 51
    ) x), '[]');
  ELSIF p_kind = 'wage' THEN
    RETURN coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id) FROM (
      SELECT c.id,c.name, w.id IS NOT NULL AS wage_exists,
        CASE WHEN w.id IS NULL THEN 'missing' WHEN w.currency <> 'IQD' THEN 'currency'
          WHEN w.daily_rate=0 AND w.monthly_rate=0 THEN 'zero' ELSE 'incomplete' END AS issue,
        (SELECT count(*) FROM public.employees e WHERE e.status='active' AND btrim(e.position)=c.name) AS affected
      FROM public.report_catalog_items c LEFT JOIN public.wage_rates w ON w.title=c.name
      WHERE c.kind='worker_specialty' AND NOT c.is_archived AND
        (w.id IS NULL OR w.currency IS DISTINCT FROM 'IQD' OR NOT (coalesce(w.daily_rate,0)>0 OR coalesce(w.monthly_rate,0)>0))
      ORDER BY c.name,c.id OFFSET greatest(p_offset,0) LIMIT 51
    ) x), '[]');
  END IF;
  RAISE EXCEPTION 'نوع المراجعة غير مدعوم';
END;
$$;

CREATE FUNCTION public.read_erp_quality_specialty_employees(p_specialty uuid, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, full_name text, employee_no text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.can_manage_erp_quality() THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT e.id,e.full_name,e.employee_no FROM public.employees e
    JOIN public.report_catalog_items c ON c.name=btrim(e.position) AND c.kind='worker_specialty' AND NOT c.is_archived
    WHERE c.id=p_specialty AND e.status='active' ORDER BY e.full_name,e.id OFFSET greatest(p_offset,0) LIMIT 51;
END;
$$;

CREATE FUNCTION public.fix_erp_quality_employee(p_employee uuid, p_expected_position text, p_specialty uuid, p_effective date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE old_position text;
DECLARE new_position text;
BEGIN
  IF NOT public.can_manage_erp_quality() THEN RAISE insufficient_privilege; END IF;
  IF p_effective IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Baghdad')::date THEN RAISE EXCEPTION 'التصحيح يسري باليوم الحالي فقط'; END IF;
  SELECT position INTO old_position FROM public.employees WHERE id=p_employee AND status='active' FOR UPDATE;
  IF NOT FOUND OR old_position IS DISTINCT FROM p_expected_position THEN
    RAISE EXCEPTION 'تغيّر سجل الموظف؛ أعد تحميل نتائج المراجعة' USING ERRCODE='40001';
  END IF;
  IF EXISTS(SELECT FROM public.report_catalog_items WHERE kind='worker_specialty' AND NOT is_archived AND name=btrim(old_position))
    THEN RAISE EXCEPTION 'التخصص الحالي مطابق بالفعل'; END IF;
  SELECT name INTO new_position FROM public.report_catalog_items WHERE id=p_specialty AND kind='worker_specialty' AND NOT is_archived;
  IF NOT FOUND THEN RAISE EXCEPTION 'اختر تخصصاً نشطاً من الدليل'; END IF;
  UPDATE public.employees SET position=new_position WHERE id=p_employee;
  INSERT INTO public.erp_quality_changes(actor_id,entity_kind,entity_id,specialty_id,effective_date,previous,current_value)
  VALUES(auth.uid(),'employee_specialty',p_employee,p_specialty,p_effective,jsonb_build_object('position',old_position),jsonb_build_object('position',new_position));
END;
$$;

CREATE FUNCTION public.add_erp_quality_wage(p_specialty uuid, p_daily numeric, p_monthly numeric, p_effective date, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE title_name text;
DECLARE wage_id uuid;
BEGIN
  IF NOT public.can_manage_erp_quality() THEN RAISE insufficient_privilege; END IF;
  IF p_effective IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Baghdad')::date THEN RAISE EXCEPTION 'الأجر يسري باليوم الحالي فقط'; END IF;
  IF p_daily IS NULL OR p_monthly IS NULL OR NOT (p_daily BETWEEN 0 AND 9999999999.99 AND p_monthly BETWEEN 0 AND 9999999999.99)
     OR p_daily <> round(p_daily,2) OR p_monthly <> round(p_monthly,2)
     OR p_daily+p_monthly <= 0 OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 500
    THEN RAISE EXCEPTION 'أدخل الوحدتين ومبلغاً موجباً واحداً على الأقل وسبب الاعتماد'; END IF;
  SELECT name INTO title_name FROM public.report_catalog_items WHERE id=p_specialty AND kind='worker_specialty' AND NOT is_archived;
  IF NOT FOUND THEN RAISE EXCEPTION 'اختر تخصصاً نشطاً من الدليل'; END IF;
  INSERT INTO public.wage_rates(title,daily_rate,monthly_rate,currency,notes)
  VALUES(title_name,p_daily,p_monthly,'IQD',btrim(p_reason)) ON CONFLICT(title) DO NOTHING RETURNING id INTO wage_id;
  IF wage_id IS NULL THEN RAISE EXCEPTION 'الأجر موجود بالفعل؛ راجع سجل الأجور'; END IF;
  INSERT INTO public.erp_quality_changes(actor_id,entity_kind,entity_id,specialty_id,effective_date,current_value)
  VALUES(auth.uid(),'wage_rate',wage_id,p_specialty,p_effective,jsonb_build_object('daily',p_daily,'monthly',p_monthly,'currency','IQD','reason',btrim(p_reason)));
END;
$$;

REVOKE ALL ON FUNCTION public.can_manage_erp_quality(), public.read_erp_quality(text,integer),
  public.read_erp_quality_specialty_employees(uuid,integer), public.fix_erp_quality_employee(uuid,text,uuid,date),
  public.add_erp_quality_wage(uuid,numeric,numeric,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_manage_erp_quality(), public.read_erp_quality(text,integer),
  public.read_erp_quality_specialty_employees(uuid,integer), public.fix_erp_quality_employee(uuid,text,uuid,date),
  public.add_erp_quality_wage(uuid,numeric,numeric,date,text) TO authenticated;
COMMIT;
