CREATE OR REPLACE FUNCTION public.leave_balance_summary(_year integer)
 RETURNS TABLE(employee_id uuid, employee_no text, full_name text, department_id uuid, department_name text, leave_type_id uuid, leave_type_code text, leave_type_name text, is_paid boolean, allowance_days numeric, carryover_days numeric, used_days numeric, reserved_days numeric, adjustment_days numeric, available_days numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_self_employee_id uuid;
BEGIN
  IF _year NOT BETWEEN 2000 AND 2200 THEN RAISE EXCEPTION 'سنة الرصيد غير صالحة'; END IF;
  SELECT employee.id INTO v_self_employee_id FROM public.employees employee
  WHERE employee.id = public.current_employee_id() AND employee.status = 'active';
  IF NOT (
    public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'hr')
    OR public.has_role(auth.uid(), 'data_entry') OR public.has_role(auth.uid(), 'department_manager')
    OR public.has_role(auth.uid(), 'supervisor') OR public.has_role(auth.uid(), 'site_admin')
    OR public.has_form_role(auth.uid(), 'dept_manager') OR public.has_form_role(auth.uid(), 'ceo')
    OR public.has_form_role(auth.uid(), 'executor') OR v_self_employee_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'لا تملك صلاحية عرض أرصدة الإجازات'; END IF;

  RETURN QUERY
  WITH request_totals AS (
    SELECT form.employee_id, form.leave_type_id,
      count(*) FILTER (WHERE form.status = 'executed')::numeric AS used_days,
      count(*) FILTER (WHERE form.status IN ('pending_manager', 'pending_ceo', 'pending_execution'))::numeric AS reserved_days
    FROM public.forms form
    JOIN public.leave_types type ON type.id = form.leave_type_id
    CROSS JOIN LATERAL public.leave_work_dates(
      form.employee_id, form.work_date, coalesce(form.leave_end_date, form.work_date), type.count_non_working_days
    ) leave_day
    WHERE form.kind = 'leave' AND form.status <> 'rejected'
      AND leave_day.work_date >= make_date(_year, 1, 1)
      AND leave_day.work_date < make_date(_year + 1, 1, 1)
    GROUP BY form.employee_id, form.leave_type_id
  ), prior_year_requests AS (
    SELECT form.employee_id, form.leave_type_id, count(*)::numeric AS used_days
    FROM public.forms form
    JOIN public.leave_types type ON type.id = form.leave_type_id
    CROSS JOIN LATERAL public.leave_work_dates(
      form.employee_id, form.work_date, coalesce(form.leave_end_date, form.work_date), type.count_non_working_days
    ) leave_day
    WHERE form.kind = 'leave' AND form.status <> 'rejected'
      AND leave_day.work_date >= make_date(_year - 1, 1, 1)
      AND leave_day.work_date < make_date(_year, 1, 1)
    GROUP BY form.employee_id, form.leave_type_id
  ), prior_year_adjustments AS (
    SELECT transaction.employee_id, transaction.leave_type_id, sum(transaction.amount)::numeric AS adjustment_days
    FROM public.leave_balance_transactions transaction
    WHERE transaction.effective_year = _year - 1
    GROUP BY transaction.employee_id, transaction.leave_type_id
  ), adjustment_totals AS (
    SELECT transaction.employee_id, transaction.leave_type_id, sum(transaction.amount)::numeric AS adjustment_days
    FROM public.leave_balance_transactions transaction
    WHERE transaction.effective_year = _year
    GROUP BY transaction.employee_id, transaction.leave_type_id
  )
  SELECT employee.id, employee.employee_no, employee.full_name,
    employee.department_id, department.name,
    type.id, type.code, type.name, type.is_paid,
    CASE WHEN type.annual_allowance_days IS NULL THEN NULL
      ELSE type.annual_allowance_days + least(type.carryover_cap_days, greatest(0::numeric,
        type.annual_allowance_days + coalesce(prior_adjustment.adjustment_days, 0)
          - coalesce(prior_request.used_days, 0)
      ))
    END,
    CASE WHEN type.annual_allowance_days IS NULL THEN 0::numeric
      ELSE least(type.carryover_cap_days, greatest(0::numeric,
        type.annual_allowance_days + coalesce(prior_adjustment.adjustment_days, 0)
          - coalesce(prior_request.used_days, 0)
      ))
    END,
    coalesce(request.used_days, 0), coalesce(request.reserved_days, 0), coalesce(adjustment.adjustment_days, 0),
    CASE WHEN type.annual_allowance_days IS NULL THEN NULL
      ELSE type.annual_allowance_days
        + least(type.carryover_cap_days, greatest(0::numeric,
            type.annual_allowance_days + coalesce(prior_adjustment.adjustment_days, 0)
              - coalesce(prior_request.used_days, 0)
          ))
        + coalesce(adjustment.adjustment_days, 0)
        - coalesce(request.used_days, 0) - coalesce(request.reserved_days, 0)
    END
  FROM public.employees employee
  CROSS JOIN public.leave_types type
  LEFT JOIN public.departments department ON department.id = employee.department_id
  LEFT JOIN request_totals request ON request.employee_id = employee.id AND request.leave_type_id = type.id
  LEFT JOIN prior_year_requests prior_request ON prior_request.employee_id = employee.id AND prior_request.leave_type_id = type.id
  LEFT JOIN prior_year_adjustments prior_adjustment ON prior_adjustment.employee_id = employee.id AND prior_adjustment.leave_type_id = type.id
  LEFT JOIN adjustment_totals adjustment ON adjustment.employee_id = employee.id AND adjustment.leave_type_id = type.id
  WHERE employee.status = 'active'
    AND (
      type.is_active OR request.employee_id IS NOT NULL OR adjustment.employee_id IS NOT NULL
      OR prior_request.employee_id IS NOT NULL OR prior_adjustment.employee_id IS NOT NULL
    )
    AND (
      public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'data_entry') OR public.has_form_role(auth.uid(), 'dept_manager')
      OR public.has_form_role(auth.uid(), 'ceo') OR public.has_form_role(auth.uid(), 'executor')
      OR public.has_role(auth.uid(), 'supervisor') OR public.has_role(auth.uid(), 'site_admin')
      OR employee.id = v_self_employee_id
      OR (
        public.has_role(auth.uid(), 'department_manager')
        AND EXISTS (
          SELECT 1 FROM public.department_managers manager
          WHERE manager.user_id = auth.uid() AND manager.department_id = employee.department_id
        )
      )
    )
  ORDER BY employee.employee_no, type.sort_order, type.name;
END $function$;