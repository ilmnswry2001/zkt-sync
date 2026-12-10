CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE TABLE IF NOT EXISTS public.employee_inactivity_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  threshold_days integer NOT NULL DEFAULT 90 CHECK (threshold_days BETWEEN 7 AND 3650),
  last_run_at timestamptz,
  last_run_count integer,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.employee_inactivity_settings (id) VALUES (true) ON CONFLICT DO NOTHING;
GRANT SELECT, UPDATE ON public.employee_inactivity_settings TO authenticated;
ALTER TABLE public.employee_inactivity_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "inactivity settings read" ON public.employee_inactivity_settings FOR SELECT TO authenticated
  USING ((select public.is_admin((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'hr')));
CREATE POLICY "inactivity settings update" ON public.employee_inactivity_settings FOR UPDATE TO authenticated
  USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));

ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS auto_inactivated_at timestamptz;
CREATE INDEX IF NOT EXISTS attendance_logs_employee_time_idx ON public.attendance_logs (employee_id, verify_time DESC);
CREATE INDEX IF NOT EXISTS attendance_logs_employee_no_time_idx ON public.attendance_logs (employee_no, verify_time DESC);

CREATE OR REPLACE FUNCTION public.apply_employee_inactivity_rule()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; v_count integer := 0; v_cutoff timestamptz;
BEGIN
  IF auth.uid() IS NOT NULL AND public.is_admin(auth.uid()) IS NOT TRUE AND NOT public.has_role(auth.uid(),'hr') THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;
  SELECT * INTO s FROM public.employee_inactivity_settings WHERE id;
  IF s IS NULL OR NOT s.enabled THEN RETURN 0; END IF;
  v_cutoff := now() - make_interval(days => s.threshold_days);
  UPDATE public.employees e SET status = 'inactive', auto_inactivated_at = now(), updated_at = now()
  WHERE e.status = 'active'
    AND (e.hire_date IS NULL OR e.hire_date < v_cutoff::date)
    AND NOT EXISTS (SELECT 1 FROM public.attendance_logs l WHERE l.employee_id = e.id AND l.verify_time >= v_cutoff)
    AND NOT EXISTS (SELECT 1 FROM public.attendance_logs l WHERE e.employee_no IS NOT NULL AND l.employee_no = e.employee_no AND l.verify_time >= v_cutoff)
    AND NOT EXISTS (SELECT 1 FROM public.daily_workshop_report_lines dl JOIN public.daily_workshop_reports dr ON dr.id = dl.report_id
                    WHERE dl.employee_id = e.id AND dl.attended AND dr.report_date >= v_cutoff::date);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  UPDATE public.employee_inactivity_settings SET last_run_at = now(), last_run_count = v_count WHERE id;
  RETURN v_count;
END $$;
REVOKE EXECUTE ON FUNCTION public.apply_employee_inactivity_rule() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.apply_employee_inactivity_rule() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reactivate_employee_on_punch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.employee_id IS NOT NULL THEN
    UPDATE public.employees SET status = 'active', auto_inactivated_at = NULL, updated_at = now()
    WHERE id = NEW.employee_id AND status = 'inactive' AND auto_inactivated_at IS NOT NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.reactivate_employee_on_punch() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS attendance_logs_reactivate_employee ON public.attendance_logs;
CREATE TRIGGER attendance_logs_reactivate_employee AFTER INSERT ON public.attendance_logs
  FOR EACH ROW EXECUTE FUNCTION public.reactivate_employee_on_punch();

SELECT cron.schedule('employee-inactivity-daily', '0 1 * * *', $$SELECT public.apply_employee_inactivity_rule()$$);