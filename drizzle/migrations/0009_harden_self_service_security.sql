CREATE OR REPLACE FUNCTION public.current_employee_id()
 RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _email text; _name text; _id uuid; _n int;
BEGIN
  SELECT u.email INTO _email FROM auth.users u
   WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL;
  IF _email IS NOT NULL THEN
    SELECT count(*), min(id::text)::uuid INTO _n, _id FROM employees WHERE lower(email) = lower(_email);
    IF _n = 1 THEN RETURN _id; END IF;
  END IF;
  SELECT full_name INTO _name FROM profiles WHERE id = auth.uid();
  IF coalesce(trim(_name),'') = '' THEN RETURN NULL; END IF;
  SELECT count(*), min(id::text)::uuid INTO _n, _id FROM employees
   WHERE normalize_ar_name(full_name) = normalize_ar_name(_name)
      OR normalize_ar_name(full_name) LIKE normalize_ar_name(_name) || ' %';
  IF _n = 1 THEN RETURN _id; END IF;
  RETURN NULL;
END $function$;

REVOKE EXECUTE ON FUNCTION public.employee_user_id(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employee_user_id(uuid) TO service_role;

-- attendance self-edit guards
CREATE POLICY no_self_attendance_log_insert ON public.attendance_logs AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id());
CREATE POLICY no_self_attendance_log_update ON public.attendance_logs AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id())
  WITH CHECK (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id());
CREATE POLICY no_self_attendance_log_delete ON public.attendance_logs AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id());

CREATE POLICY no_self_day_status_insert ON public.attendance_day_status AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id());
CREATE POLICY no_self_day_status_update ON public.attendance_day_status AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id())
  WITH CHECK (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id());
CREATE POLICY no_self_day_status_delete ON public.attendance_day_status AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM public.current_employee_id());

-- advance installments self guard
CREATE OR REPLACE FUNCTION public.is_own_advance(_advance_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM employee_advances a WHERE a.id = _advance_id AND a.employee_id = public.current_employee_id()) $$;
REVOKE EXECUTE ON FUNCTION public.is_own_advance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_advance(uuid) TO authenticated, service_role;

CREATE POLICY no_self_installment_insert ON public.employee_advance_installments AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_admin((select auth.uid())) OR NOT public.is_own_advance(advance_id));
CREATE POLICY no_self_installment_update ON public.employee_advance_installments AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_admin((select auth.uid())) OR NOT public.is_own_advance(advance_id))
  WITH CHECK (public.is_admin((select auth.uid())) OR NOT public.is_own_advance(advance_id));
CREATE POLICY no_self_installment_delete ON public.employee_advance_installments AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_admin((select auth.uid())) OR NOT public.is_own_advance(advance_id));

-- initial status guards
CREATE POLICY tickets_start_open ON public.department_tickets AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (status = 'open');
CREATE POLICY hse_reports_start_submitted ON public.hse_reports AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (status = 'submitted');

-- employee_tasks: drop email-matching branch
DROP POLICY "employees read own tasks" ON public.employee_tasks;
CREATE POLICY "employees read own tasks" ON public.employee_tasks FOR SELECT TO authenticated
  USING ((created_by = auth.uid()) OR has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'hr') OR has_role(auth.uid(), 'supervisor')
    OR ((department_id IS NOT NULL) AND can_access_department(auth.uid(), department_id)));
DROP POLICY "employees update own tasks" ON public.employee_tasks;
CREATE POLICY "employees update own tasks" ON public.employee_tasks FOR UPDATE TO authenticated
  USING ((created_by = auth.uid()) OR has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'hr') OR has_role(auth.uid(), 'supervisor')
    OR ((department_id IS NOT NULL) AND can_access_department(auth.uid(), department_id)))
  WITH CHECK ((created_by = auth.uid()) OR has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'hr') OR has_role(auth.uid(), 'supervisor')
    OR ((department_id IS NOT NULL) AND can_access_department(auth.uid(), department_id)));
