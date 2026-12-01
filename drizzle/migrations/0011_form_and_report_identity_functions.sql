CREATE OR REPLACE FUNCTION public.can_submit_employee_form(p_employee uuid, p_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.employees e WHERE e.id = p_employee AND e.status = 'active'
      AND (
        e.id = public.current_employee_id()
        OR (p_kind = 'leave' AND (
          public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr')
          OR public.has_role(auth.uid(), 'data_entry')
        ))
        OR (p_kind IN ('attendance', 'overtime', 'early_exit') AND (
          public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr')
          OR (public.has_role(auth.uid(), 'department_manager') AND EXISTS (SELECT 1 FROM public.department_managers m
            WHERE m.user_id = auth.uid() AND m.department_id = e.department_id))
          OR (public.has_role(auth.uid(), 'supervisor') AND public.can_access_department(auth.uid(), e.department_id))
        ))
      )
  )
$$;
REVOKE ALL ON FUNCTION public.can_submit_employee_form(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_submit_employee_form(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.monthly_employee_report_identity(p_employee uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', e.id, 'employee_no', e.employee_no, 'full_name', e.full_name,
    'position', e.position, 'base_salary', e.base_salary, 'pay_type', e.pay_type, 'salary_type', e.salary_type,
    'departments', jsonb_build_object('name', d.name),
    'sites', jsonb_build_object('name', s.name, 'ctr_code', s.ctr_code),
    'shifts', jsonb_build_object('name', sh.name, 'start_time', sh.start_time, 'end_time', sh.end_time, 'grace_minutes', sh.grace_minutes),
    'wage_rates', CASE WHEN w.id IS NOT NULL THEN jsonb_build_object(
      'title', w.title, 'daily_rate', w.daily_rate, 'monthly_rate', w.monthly_rate,
      'overtime_hour_rate', w.overtime_hour_rate, 'currency', w.currency) END
  )
  FROM public.employees e
  LEFT JOIN public.departments d ON d.id = e.department_id
  LEFT JOIN public.sites s ON s.id = e.site_id
  LEFT JOIN public.shifts sh ON sh.id = e.shift_id
  LEFT JOIN public.wage_rates w ON w.id = e.wage_rate_id
  WHERE e.id = p_employee AND auth.uid() IS NOT NULL AND (
    e.id = public.current_employee_id() OR public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'accountant')
  )
$$;
REVOKE ALL ON FUNCTION public.monthly_employee_report_identity(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.monthly_employee_report_identity(uuid) TO authenticated, service_role;