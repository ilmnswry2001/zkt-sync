CREATE OR REPLACE FUNCTION public.guard_profile_employee_link() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $f$
BEGIN
  IF auth.uid() IS NOT NULL AND public.is_admin(auth.uid()) IS NOT TRUE AND NOT public.has_role(auth.uid(),'hr') THEN
    IF (TG_OP='INSERT' AND NEW.employee_id IS NOT NULL) OR (TG_OP='UPDATE' AND NEW.employee_id IS DISTINCT FROM OLD.employee_id) THEN
      RAISE EXCEPTION 'ربط الحساب بملف موظف متاح للإدارة فقط' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
DROP TRIGGER IF EXISTS guard_profile_employee_link ON public.profiles;
CREATE TRIGGER guard_profile_employee_link BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_employee_link();

CREATE OR REPLACE FUNCTION public.current_employee_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT p.employee_id FROM public.profiles p WHERE p.id = auth.uid() AND auth.uid() IS NOT NULL
$f$;
CREATE OR REPLACE FUNCTION public.erp_own_employee_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $f$
  SELECT p.employee_id FROM public.profiles p WHERE p.id = auth.uid() AND auth.uid() IS NOT NULL
$f$;
CREATE OR REPLACE FUNCTION public.can_read_self_attendance_employee(p_employee_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND (public.is_admin(auth.uid()) OR p_employee_id = public.current_employee_id())
$f$;

DROP POLICY IF EXISTS hse_reports_no_self_review ON public.hse_reports;
CREATE POLICY hse_reports_no_self_review ON public.hse_reports AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (created_by IS DISTINCT FROM auth.uid() AND employee_id IS DISTINCT FROM public.current_employee_id())
  WITH CHECK (created_by IS DISTINCT FROM auth.uid() AND employee_id IS DISTINCT FROM public.current_employee_id());

DROP POLICY IF EXISTS "admin hr manage leave types" ON public.leave_types;
CREATE POLICY "admin manage leave types" ON public.leave_types FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS no_self_installment_delete ON public.employee_advance_installments;
DROP POLICY IF EXISTS no_self_installment_insert ON public.employee_advance_installments;
DROP POLICY IF EXISTS no_self_installment_update ON public.employee_advance_installments;
CREATE POLICY no_self_installment_delete ON public.employee_advance_installments AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.is_own_advance(advance_id));
CREATE POLICY no_self_installment_insert ON public.employee_advance_installments AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_own_advance(advance_id));
CREATE POLICY no_self_installment_update ON public.employee_advance_installments AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.is_own_advance(advance_id)) WITH CHECK (NOT public.is_own_advance(advance_id));

DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['employee_advances','employee_clearances','employee_certifications','daily_workshop_members','daily_workshop_report_lines'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS no_self_write_ins ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS no_self_write_upd ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS no_self_write_del ON public.%I', t);
    EXECUTE format('CREATE POLICY no_self_write_ins ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (employee_id IS DISTINCT FROM public.current_employee_id())', t);
    EXECUTE format('CREATE POLICY no_self_write_upd ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (employee_id IS DISTINCT FROM public.current_employee_id()) WITH CHECK (employee_id IS DISTINCT FROM public.current_employee_id())', t);
    EXECUTE format('CREATE POLICY no_self_write_del ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (employee_id IS DISTINCT FROM public.current_employee_id())', t);
  END LOOP;
END $do$;

DO $do$
DECLARE d text; o text; n text;
BEGIN
  d := pg_get_functiondef('public.record_mobile_self_attendance(text,numeric,numeric,jsonb,numeric,timestamptz,text,boolean,uuid,double precision,boolean)'::regprocedure);
  o := E'  FROM public.employees e\n  JOIN auth.users u ON lower(u.email) = lower(e.email)\n  WHERE u.id = auth.uid() AND e.status = ''active''';
  n := E'  FROM public.employees e\n  WHERE e.id = public.current_employee_id() AND e.status = ''active''';
  IF position(o IN d) = 0 THEN RAISE EXCEPTION 'record_mobile_self_attendance identity block not found'; END IF;
  d := replace(d, o, n);
  o := 'round(p_face_score::numeric, 2), coalesce(p_liveness_verified, false)';
  IF position(o IN d) = 0 THEN RAISE EXCEPTION 'record_mobile_self_attendance liveness block not found'; END IF;
  d := replace(d, o, 'round(p_face_score::numeric, 2), false');
  EXECUTE d;

  d := pg_get_functiondef('public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)'::regprocedure);
  o := E'v_approval := nullif(v_line->>''approved_by'','''')::uuid;';
  IF position(o IN d) = 0 THEN RAISE EXCEPTION 'receive batch approval block not found'; END IF;
  d := replace(d, o, E'v_approval := CASE WHEN v_exclusion_reason IS NULL THEN NULL ELSE auth.uid() END;');
  EXECUTE d;

  d := pg_get_functiondef('public.create_work_task_assignments(uuid,uuid[],date,date,text,text,text,text,text,boolean,text[])'::regprocedure);
  o := 'OR public.can_access_department(auth.uid(), _department_id)';
  IF position(o IN d) = 0 THEN RAISE EXCEPTION 'task assignment check not found'; END IF;
  d := replace(d, o, E'OR (public.has_role(auth.uid(), ''department_manager'') AND public.can_access_department(auth.uid(), _department_id))');
  EXECUTE d;

  d := pg_get_functiondef('public.project_verified_execution(date)'::regprocedure);
  o := E'l.is_suspicious IS NOT TRUE\n';
  IF position(o IN d) = 0 THEN RAISE EXCEPTION 'verified execution filter not found'; END IF;
  d := regexp_replace(d, E'l\\.is_suspicious IS NOT TRUE\\n', E'l.is_suspicious IS NOT TRUE\n    AND l.source IS DISTINCT FROM ''mobile_self''\n');
  EXECUTE d;
END $do$;