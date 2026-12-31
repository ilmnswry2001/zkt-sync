-- Financial self-dealing prevention. No existing payroll amounts or employee rows are changed.
CREATE OR REPLACE FUNCTION public.guard_salary_addition_independence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_own uuid := public.current_employee_id();
BEGIN
  IF v_own IS NOT NULL AND (
    (TG_OP <> 'INSERT' AND OLD.employee_id = v_own)
    OR (TG_OP <> 'DELETE' AND NEW.employee_id = v_own)
  ) THEN
    RAISE EXCEPTION 'يتطلب تعديل الإضافة المالية للموظف مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_salary_addition_self_dealing
BEFORE INSERT OR UPDATE OR DELETE ON public.salary_additions
FOR EACH ROW EXECUTE FUNCTION public.guard_salary_addition_independence();

CREATE POLICY salary_additions_independent_insert ON public.salary_additions
AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (employee_id IS DISTINCT FROM public.current_employee_id());
CREATE POLICY salary_additions_independent_update ON public.salary_additions
AS RESTRICTIVE FOR UPDATE TO authenticated
USING (employee_id IS DISTINCT FROM public.current_employee_id())
WITH CHECK (employee_id IS DISTINCT FROM public.current_employee_id());
CREATE POLICY salary_additions_independent_delete ON public.salary_additions
AS RESTRICTIVE FOR DELETE TO authenticated
USING (employee_id IS DISTINCT FROM public.current_employee_id());

CREATE OR REPLACE FUNCTION public.guard_wage_rate_independence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_own uuid := public.current_employee_id();
  v_position text;
  v_wage_rate_id uuid;
  v_position_normalized text;
BEGIN
  IF v_own IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  SELECT e.position, e.wage_rate_id
  INTO v_position, v_wage_rate_id
  FROM public.employees e
  WHERE e.id = v_own;
  v_position_normalized := public.normalize_payroll_specialty(v_position);

  IF TG_OP <> 'INSERT' AND (
    (v_wage_rate_id IS NOT NULL AND OLD.id = v_wage_rate_id)
    OR (v_position_normalized <> '' AND public.normalize_payroll_specialty(OLD.title) = v_position_normalized)
  ) THEN
    RAISE EXCEPTION 'يتطلب تعديل أجر الموظف مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;
  IF TG_OP <> 'DELETE' AND (
    (v_wage_rate_id IS NOT NULL AND NEW.id = v_wage_rate_id)
    OR (v_position_normalized <> '' AND public.normalize_payroll_specialty(NEW.title) = v_position_normalized)
  ) THEN
    RAISE EXCEPTION 'يتطلب تعديل أجر الموظف مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_wage_rate_self_dealing
BEFORE INSERT OR UPDATE OR DELETE ON public.wage_rates
FOR EACH ROW EXECUTE FUNCTION public.guard_wage_rate_independence();

CREATE OR REPLACE FUNCTION public.approve_wage_rate(p_id uuid, p_version timestamptz, p_day date, p_values jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  w public.wage_rates;
  saved uuid;
  target uuid := coalesce(p_id, gen_random_uuid());
BEGIN
  IF auth.uid() IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_day IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Baghdad')::date THEN
    RAISE EXCEPTION 'اعتماد الأجر يسري من اليوم فقط';
  END IF;
  w := jsonb_populate_record(NULL::public.wage_rates, p_values);
  IF coalesce(btrim(w.title), '') = '' OR w.currency IS NULL OR w.currency NOT IN ('IQD', 'USD')
    OR NOT coalesce(w.daily_rate >= 0 AND w.monthly_rate >= 0 AND w.overtime_hour_rate >= 0
      AND greatest(w.daily_rate, w.monthly_rate, w.overtime_hour_rate) < 'Infinity'::numeric, false)
  THEN
    RAISE EXCEPTION 'تحقق من بيانات الأجر';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.employees e
    WHERE e.id = public.current_employee_id()
      AND (
        e.wage_rate_id = target
        OR (public.normalize_payroll_specialty(e.position) <> ''
          AND public.normalize_payroll_specialty(e.position) = public.normalize_payroll_specialty(btrim(w.title)))
      )
  ) THEN
    RAISE EXCEPTION 'يتطلب تعديل أجر الموظف مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('erp.wage_review', target::text, true);
  IF p_id IS NULL AND p_version IS NULL THEN
    INSERT INTO public.wage_rates(id, title, daily_rate, monthly_rate, overtime_hour_rate, currency, notes)
    VALUES (target, btrim(w.title), w.daily_rate, w.monthly_rate, w.overtime_hour_rate, w.currency, w.notes)
    RETURNING id INTO saved;
  ELSE
    UPDATE public.wage_rates
    SET title = btrim(w.title), daily_rate = w.daily_rate, monthly_rate = w.monthly_rate,
      overtime_hour_rate = w.overtime_hour_rate, currency = w.currency, notes = w.notes,
      updated_at = clock_timestamp()
    WHERE id = p_id AND updated_at = p_version
    RETURNING id INTO saved;
  END IF;
  IF saved IS NULL THEN
    RAISE EXCEPTION 'تغيّر الأجر أو لا تملك صلاحية اعتماده' USING ERRCODE = '40001';
  END IF;
  PERFORM set_config('erp.wage_review', '', true);
  RETURN saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_payroll_line_independence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_own uuid := public.current_employee_id();
BEGIN
  IF v_own IS NOT NULL AND (
    (TG_OP <> 'INSERT' AND OLD.employee_id = v_own)
    OR (TG_OP <> 'DELETE' AND NEW.employee_id = v_own)
  ) THEN
    RAISE EXCEPTION 'يتطلب تعديل سطر راتب الموظف مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payroll_line_self_dealing
BEFORE INSERT OR UPDATE OR DELETE ON public.payroll_run_lines
FOR EACH ROW EXECUTE FUNCTION public.guard_payroll_line_independence();

CREATE OR REPLACE FUNCTION public.recalculate_payroll_from_specialties(p_run uuid, p_lines jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_run public.payroll_runs%ROWTYPE;
  v_audit uuid;
  v_line jsonb;
  v_employee uuid;
  v_own uuid;
  v_net numeric;
  v_deduction numeric;
  v_remaining numeric;
  v_allocations jsonb;
  v_installment record;
  v_total numeric := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT (
    public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr')
    OR public.has_role(auth.uid(), 'accountant') OR public.has_form_role(auth.uid(), 'ceo')
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_run FOR UPDATE;
  IF NOT FOUND OR v_run.status = 'paid' THEN
    RAISE EXCEPTION 'Paid or missing payroll cannot be recalculated';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Payroll lines required';
  END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(p_lines)) <> (
    SELECT count(DISTINCT x ->> 'employee_id') FROM jsonb_array_elements(p_lines) x
  ) THEN
    RAISE EXCEPTION 'Duplicate employee';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.payroll_run_lines old
    WHERE old.payroll_run_id = p_run
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_lines) x
        WHERE x ->> 'employee_id' = old.employee_id::text
      )
  ) THEN
    RAISE EXCEPTION 'All saved employees must be recalculated';
  END IF;

  v_own := public.current_employee_id();
  IF v_own IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_lines) x
      WHERE x ->> 'employee_id' = v_own::text
    )
    OR EXISTS (
      SELECT 1 FROM public.payroll_run_lines l
      WHERE l.payroll_run_id = p_run AND l.employee_id = v_own
    )
  ) THEN
    RAISE EXCEPTION 'يتطلب تعديل سطر راتب الموظف مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.payroll_recalculation_audit(run_id, actor_id, transaction_id, previous_run, previous_lines)
  VALUES (
    p_run, auth.uid(), txid_current(), to_jsonb(v_run),
    COALESCE((SELECT jsonb_agg(to_jsonb(l)) FROM public.payroll_run_lines l WHERE l.payroll_run_id = p_run), '[]')
  ) RETURNING id INTO v_audit;
  UPDATE public.payroll_runs SET status = 'draft', approved_by = NULL, reviewed_by = NULL WHERE id = p_run;
  DELETE FROM public.payroll_run_lines WHERE payroll_run_id = p_run;
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    v_employee := (v_line ->> 'employee_id')::uuid;
    IF EXISTS(
      SELECT 1 FROM jsonb_each_text(v_line) kv
      WHERE kv.key IN ('base_amount', 'overtime_hours', 'overtime_amount', 'additions_amount', 'deductions_amount')
        AND (kv.value IS NULL OR kv.value::numeric < 0 OR kv.value IN ('NaN', 'Infinity', '-Infinity'))
    ) THEN
      RAISE EXCEPTION 'Invalid payroll amount';
    END IF;
    v_net := greatest(0,
      COALESCE((v_line ->> 'base_amount')::numeric, 0)
      + COALESCE((v_line ->> 'overtime_amount')::numeric, 0)
      + COALESCE((v_line ->> 'additions_amount')::numeric, 0)
      - COALESCE((v_line ->> 'deductions_amount')::numeric, 0)
    );
    v_remaining := v_net;
    v_deduction := 0;
    v_allocations := '[]';
    FOR v_installment IN
      SELECT i.* FROM public.employee_advance_installments i
      JOIN public.employee_advances a ON a.id = i.advance_id
      WHERE a.employee_id = v_employee AND a.status = 'active'
        AND i.month = v_run.month AND i.status = 'scheduled'
      ORDER BY i.id FOR UPDATE OF i
    LOOP
      IF v_remaining <= 0 THEN EXIT; END IF;
      v_deduction := least(v_remaining, v_installment.amount - v_installment.deducted_amount);
      IF v_deduction > 0 THEN
        v_allocations := v_allocations || jsonb_build_array(
          jsonb_build_object('id', v_installment.id, 'amount', v_deduction)
        );
        v_remaining := v_remaining - v_deduction;
      END IF;
    END LOOP;
    INSERT INTO public.payroll_run_lines(
      payroll_run_id, employee_id, base_amount, overtime_hours, overtime_amount,
      additions_amount, deductions_amount, advance_deduction, net_amount, calculation_snapshot
    ) VALUES (
      p_run, v_employee,
      COALESCE((v_line ->> 'base_amount')::numeric, 0),
      COALESCE((v_line ->> 'overtime_hours')::numeric, 0),
      COALESCE((v_line ->> 'overtime_amount')::numeric, 0),
      COALESCE((v_line ->> 'additions_amount')::numeric, 0),
      COALESCE((v_line ->> 'deductions_amount')::numeric, 0),
      v_net - v_remaining, v_remaining,
      COALESCE(v_line -> 'calculation_snapshot', '{}') || jsonb_build_object(
        'advanceAllocations', v_allocations, 'recalculationAuditId', v_audit
      )
    );
    v_total := v_total + v_remaining;
  END LOOP;
  UPDATE public.payroll_runs SET status = 'review', total_amount = v_total, reviewed_by = auth.uid() WHERE id = p_run;
  UPDATE public.payroll_recalculation_audit SET completed = true WHERE id = v_audit;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_wage_rate(uuid, timestamptz, date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_wage_rate(uuid, timestamptz, date, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.recalculate_payroll_from_specialties(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_payroll_from_specialties(uuid, jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
