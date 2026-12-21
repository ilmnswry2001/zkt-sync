BEGIN;
CREATE FUNCTION public.save_payroll_draft(p_month date,p_run uuid,p_version timestamptz,p_review boolean,p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r public.payroll_runs; n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr')
    OR public.has_role(auth.uid(),'accountant'),false) THEN RAISE insufficient_privilege; END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines)=0 OR p_review IS NULL
    THEN RAISE EXCEPTION 'لا يمكن حفظ مسير فارغ'; END IF;
  IF p_run IS NULL AND p_version IS NULL THEN
    INSERT INTO public.payroll_runs(month,created_by) VALUES(p_month,auth.uid())
      ON CONFLICT(month) DO NOTHING RETURNING * INTO r;
  ELSE
    SELECT * INTO r FROM public.payroll_runs WHERE id=p_run AND month=p_month
      AND updated_at=p_version AND status IN ('draft','review') FOR UPDATE;
  END IF;
  IF r.id IS NULL THEN RAISE EXCEPTION 'تغير المسير أو أُغلق. حدّث الصفحة قبل الحفظ' USING ERRCODE='40001'; END IF;
  DELETE FROM public.payroll_run_lines WHERE payroll_run_id=r.id;
  INSERT INTO public.payroll_run_lines(payroll_run_id,employee_id,base_amount,overtime_hours,overtime_amount,
    additions_amount,deductions_amount,advance_deduction,net_amount,calculation_snapshot)
  SELECT r.id,employee_id,base_amount,overtime_hours,overtime_amount,additions_amount,deductions_amount,
    advance_deduction,net_amount,calculation_snapshot FROM jsonb_populate_recordset(NULL::public.payroll_run_lines,p_lines);
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>jsonb_array_length(p_lines) THEN RAISE EXCEPTION 'لم تحفظ كل البنود'; END IF;
  UPDATE public.payroll_runs SET total_amount=(SELECT sum(net_amount) FROM public.payroll_run_lines WHERE payroll_run_id=r.id),
    status=CASE WHEN p_review THEN 'review' ELSE r.status END,
    reviewed_by=CASE WHEN p_review THEN auth.uid() ELSE r.reviewed_by END,updated_at=clock_timestamp()
    WHERE id=r.id;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  RETURN r.id;
END $$;
REVOKE ALL ON FUNCTION public.save_payroll_draft(date,uuid,timestamptz,boolean,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_payroll_draft(date,uuid,timestamptz,boolean,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
