BEGIN;

-- Account ownership comes from verified Auth data and an unambiguous employee email.
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.erp_own_employee_id()
$$;
REVOKE ALL ON FUNCTION public.current_employee_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated, service_role;

-- Internal callers (including HSE and goal notifications) run as their function owner.
CREATE OR REPLACE FUNCTION public.employee_user_id(_employee_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN count(*) = 1 THEN min(u.id::text)::uuid END
  FROM public.employees e
  JOIN auth.users u ON lower(u.email) = lower(e.email)
  WHERE e.id = _employee_id AND u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.employees x
      WHERE x.id <> e.id AND lower(x.email) = lower(e.email))
$$;
REVOKE EXECUTE ON FUNCTION public.employee_user_id(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employee_user_id(uuid) TO service_role;

CREATE FUNCTION public.guard_profile_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE verified_email text;
BEGIN
  IF auth.uid() IS NULL OR auth.role() = 'service_role' THEN RETURN NEW; END IF;
  SELECT u.email INTO verified_email FROM auth.users u WHERE u.id = NEW.id;
  IF TG_OP = 'INSERT' OR NEW.email IS DISTINCT FROM OLD.email THEN
    IF NEW.email IS DISTINCT FROM verified_email THEN
      RAISE EXCEPTION 'يجب تغيير البريد عبر خدمة التوثيق' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.email := verified_email;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_profile_email() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_profile_email BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_email();

CREATE OR REPLACE FUNCTION public.submit_employee_monthly_evaluation(
  _employee_id uuid,
  _evaluation_month date,
  _score integer
)
RETURNS TABLE (evaluation_id uuid, bonus_added numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user uuid := auth.uid();
  _department_id uuid;
  _evaluation_id uuid;
  _bonus numeric := 0;
  _month date := date_trunc('month', _evaluation_month)::date;
BEGIN
  IF _user IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول أولاً'; END IF;
  IF _employee_id = public.current_employee_id() THEN
    RAISE EXCEPTION 'لا يمكن للمدير تقييم نفسه أو منح مكافأة ذاتية' USING ERRCODE = '42501';
  END IF;
  IF _score IS NULL OR _score < 0 OR _score > 100 THEN RAISE EXCEPTION 'الدرجة يجب أن تكون بين 0 و100'; END IF;
  SELECT department_id INTO _department_id FROM public.employees WHERE id = _employee_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود أو غير نشط'; END IF;
  IF NOT (
    public.has_role(_user, 'admin') OR public.has_role(_user, 'hr') OR
    (public.has_role(_user, 'department_manager') AND public.can_access_department(_user, _department_id))
  ) THEN RAISE EXCEPTION 'لا تملك صلاحية تقييم هذا الموظف'; END IF;
  IF EXISTS (SELECT 1 FROM public.employee_monthly_evaluations WHERE employee_id = _employee_id AND evaluation_month = _month) THEN
    RAISE EXCEPTION 'تم تقييم هذا الموظف هذا الشهر بالفعل';
  END IF;
  INSERT INTO public.employee_monthly_evaluations(employee_id, evaluation_month, score, created_by)
    VALUES (_employee_id, _month, _score, _user)
    RETURNING id INTO _evaluation_id;
  IF _score > 90 THEN
    _bonus := 100000;
    INSERT INTO public.salary_additions(employee_id, month, kind, description, amount, created_by)
      VALUES (_employee_id, _month, 'bonus', 'مكافأة تقييم شهري بدرجة ' || _score, _bonus, _user);
  END IF;
  RETURN QUERY SELECT _evaluation_id, _bonus;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.submit_employee_monthly_evaluation(uuid, date, integer) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.record_mobile_self_attendance(
  p_event_type text,
  p_latitude numeric,
  p_longitude numeric,
  p_device_info jsonb DEFAULT '{}'::jsonb,
  p_accuracy_meters numeric DEFAULT 1000,
  p_client_recorded_at timestamptz DEFAULT NULL,
  p_selfie_path text DEFAULT NULL,
  p_submitted_offline boolean DEFAULT false,
  p_client_event_id uuid DEFAULT NULL,
  p_face_score double precision DEFAULT NULL,
  p_liveness_verified boolean DEFAULT false
)
RETURNS TABLE(id uuid, employee_id uuid, recorded_at timestamptz, event_type text, distance_meters numeric, site_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_employee public.employees%ROWTYPE;
  v_site_id uuid;
  v_site_name text;
  v_site_geofence_radius_meters numeric;
  v_distance numeric;
  v_now timestamptz := clock_timestamp();
  v_recorded_at timestamptz;
  v_id uuid;
  v_previous record;
  v_speed numeric;
  v_existing record;
  v_allow_all_sites boolean := false;
  v_has_site_assignments boolean := false;
  v_latest_check_in_time time;
  v_check_in_grace_hours numeric := 0;
BEGIN
  v_recorded_at := CASE
    WHEN coalesce(p_submitted_offline, false) AND p_client_recorded_at IS NOT NULL THEN p_client_recorded_at
    ELSE v_now
  END;
  IF p_event_type NOT IN ('check_in', 'check_out') THEN RAISE EXCEPTION 'نوع حركة الحضور غير صالح'; END IF;
  IF p_accuracy_meters IS NULL OR p_accuracy_meters < 0 OR p_accuracy_meters > 100 THEN
    RAISE EXCEPTION 'دقة GPS أضعف من 100 متر';
  END IF;
  IF p_face_score IS NULL OR p_face_score < 75 OR p_face_score > 100 OR NOT coalesce(p_liveness_verified, false) THEN
    RAISE EXCEPTION 'يجب اجتياز مطابقة الوجه والتحقق من الحيوية قبل تسجيل الحركة';
  END IF;
  IF p_selfie_path IS NULL OR length(trim(p_selfie_path)) = 0 THEN RAISE EXCEPTION 'صورة التحقق مطلوبة'; END IF;
  IF p_latitude IS NULL OR p_longitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'إحداثيات GPS غير صالحة';
  END IF;

  SELECT e.* INTO v_employee
  FROM public.employees e
  WHERE e.id = public.current_employee_id() AND e.status = 'active'
    AND EXISTS (
      SELECT 1 FROM auth.users u WHERE u.id = auth.uid()
        AND u.email_confirmed_at IS NOT NULL
        AND lower(u.email) = lower(auth.jwt() ->> 'email')
    );
  IF v_employee.id IS NULL THEN RAISE EXCEPTION 'لا يوجد سجل موظف نشط مرتبط بهذا الحساب'; END IF;
  IF v_employee.face_descriptor IS NULL THEN RAISE EXCEPTION 'بصمة الوجه غير مسجلة لهذا الموظف'; END IF;

  IF p_client_event_id IS NOT NULL THEN
    SELECT l.id, l.verify_time, l.self_event_type, l.distance_meters INTO v_existing
    FROM public.attendance_logs l WHERE l.client_event_id = p_client_event_id LIMIT 1;
    IF v_existing.id IS NOT NULL THEN
      RETURN QUERY SELECT v_existing.id, v_employee.id, v_existing.verify_time,
        coalesce(v_existing.self_event_type, p_event_type), v_existing.distance_meters, NULL::text;
      RETURN;
    END IF;
  END IF;

  SELECT coalesce(a.allow_all_sites, false), coalesce(a.check_in_grace_hours, 0)
    INTO v_allow_all_sites, v_check_in_grace_hours
  FROM public.employee_self_attendance_access a WHERE a.employee_id = v_employee.id;
  v_allow_all_sites := coalesce(v_allow_all_sites, false);
  SELECT EXISTS (SELECT 1 FROM public.employee_self_attendance_sites eas WHERE eas.employee_id = v_employee.id)
    INTO v_has_site_assignments;
  SELECT c.latest_check_in_time
    INTO v_latest_check_in_time
  FROM public.self_attendance_settings c WHERE c.id = true;

  IF p_event_type = 'check_in' AND v_latest_check_in_time IS NOT NULL
     AND (v_recorded_at AT TIME ZONE 'Asia/Baghdad') >
       ((v_recorded_at AT TIME ZONE 'Asia/Baghdad')::date + v_latest_check_in_time + v_check_in_grace_hours * interval '1 hour') THEN
    RAISE EXCEPTION 'انتهى وقت تسجيل الدخول المسموح، بما في ذلك مهلة الموظف البالغة % ساعة', v_check_in_grace_hours;
  END IF;

  SELECT candidate.id, candidate.name, candidate.geofence_radius_meters,
    candidate.calculated_distance
  INTO v_site_id, v_site_name, v_site_geofence_radius_meters, v_distance
  FROM (
    SELECT s.id, s.name, s.geofence_radius_meters,
      6371000 * 2 * asin(sqrt(
        power(sin(radians(p_latitude - s.latitude) / 2), 2)
        + cos(radians(s.latitude)) * cos(radians(p_latitude))
        * power(sin(radians(p_longitude - s.longitude) / 2), 2)
      )) AS calculated_distance
    FROM public.sites s
    WHERE s.latitude IS NOT NULL AND s.longitude IS NOT NULL
      AND (
        v_allow_all_sites
        OR EXISTS (
          SELECT 1 FROM public.employee_self_attendance_sites eas
          WHERE eas.employee_id = v_employee.id AND eas.site_id = s.id
        )
        OR (NOT v_has_site_assignments AND s.id = v_employee.site_id)
      )
  ) AS candidate
  ORDER BY (candidate.calculated_distance <= candidate.geofence_radius_meters) DESC,
    candidate.calculated_distance ASC
  LIMIT 1;
  IF v_site_id IS NULL THEN RAISE EXCEPTION 'لا يوجد موقع حضور مسموح لهذا الموظف'; END IF;
  IF v_distance > v_site_geofence_radius_meters THEN
    RAISE EXCEPTION 'خارج نطاق المواقع المسموحة؛ أقرب موقع هو % ويبعد % متراً', v_site_name, round(v_distance);
  END IF;

  SELECT l.latitude, l.longitude, l.verify_time INTO v_previous
  FROM public.attendance_logs l
  WHERE l.employee_id = v_employee.id AND l.latitude IS NOT NULL AND l.longitude IS NOT NULL
  ORDER BY l.verify_time DESC LIMIT 1;
  IF v_previous.verify_time IS NOT NULL THEN
    IF v_now <= v_previous.verify_time THEN RAISE EXCEPTION 'وقت الحركة غير صالح'; END IF;
    v_speed := (6371000 * 2 * asin(sqrt(
      power(sin(radians(p_latitude - v_previous.latitude) / 2), 2)
      + cos(radians(v_previous.latitude)) * cos(radians(p_latitude))
      * power(sin(radians(p_longitude - v_previous.longitude) / 2), 2)
    ))) / extract(epoch FROM (v_now - v_previous.verify_time)) * 3.6;
    IF v_speed > 200 THEN
      INSERT INTO public.attendance_suspicious_attempts(employee_id, client_recorded_at, latitude, longitude, selfie_path, reason)
      VALUES (v_employee.id, p_client_recorded_at, p_latitude, p_longitude, p_selfie_path,
        format('سرعة انتقال غير منطقية: %s كم/ساعة', round(v_speed, 1)));
      RETURN QUERY SELECT NULL::uuid, v_employee.id, v_now, p_event_type, round(v_distance, 2), v_site_name;
      RETURN;
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.attendance_logs l
    WHERE l.employee_id = v_employee.id AND l.verify_time >= v_now - interval '5 minutes'
  ) THEN RAISE EXCEPTION 'يجب الانتظار 5 دقائق بين حركتي الحضور والانصراف'; END IF;
  IF p_event_type = 'check_out' AND NOT EXISTS (
    SELECT 1 FROM public.attendance_logs l
    WHERE l.employee_id = v_employee.id
      AND (l.verify_time AT TIME ZONE 'Asia/Baghdad')::date = (v_recorded_at AT TIME ZONE 'Asia/Baghdad')::date
      AND (l.self_event_type = 'check_in' OR l.verify_type = 0)
  ) THEN RAISE EXCEPTION 'لا يمكن تسجيل الانصراف قبل تسجيل الحضور'; END IF;

  INSERT INTO public.attendance_logs(
    employee_no, employee_id, site_id, device_id, upload_id, verify_time, verify_type,
    source, latitude, longitude, distance_meters, gps_accuracy_meters, device_info, self_event_type,
    selfie_path, client_recorded_at, submitted_offline, client_event_id, face_match_score, is_liveness_verified
  ) VALUES (
    v_employee.employee_no, v_employee.id, v_site_id, NULL, NULL, v_recorded_at,
    CASE WHEN p_event_type = 'check_in' THEN 0 ELSE 1 END,
    'mobile_self', p_latitude, p_longitude, round(v_distance, 2), p_accuracy_meters,
    p_device_info, p_event_type, p_selfie_path, p_client_recorded_at, p_submitted_offline,
    p_client_event_id, round(p_face_score::numeric, 2), coalesce(p_liveness_verified, false)
  ) RETURNING attendance_logs.id INTO v_id;
  RETURN QUERY SELECT v_id, v_employee.id, v_recorded_at, p_event_type, round(v_distance, 2), v_site_name;
END;
$$;

-- Restrictive policies intersect with every existing permissive write policy.
DO $$
DECLARE
  t text;
  condition text;
BEGIN
  FOREACH t IN ARRAY ARRAY['salary_additions', 'attendance_day_status', 'attendance_logs', 'employee_advances']
  LOOP
    condition := '(public.is_admin((select auth.uid())) OR employee_id IS DISTINCT FROM (select public.current_employee_id()))';
    IF t = 'attendance_logs' THEN
      condition := '(public.is_admin((select auth.uid())) OR NOT EXISTS (
        SELECT 1 FROM public.employees e WHERE e.id = (select public.current_employee_id())
          AND (e.id = attendance_logs.employee_id OR e.employee_no = attendance_logs.employee_no)
      ))';
    END IF;
    EXECUTE format('CREATE POLICY independent_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)', t, condition);
    EXECUTE format('CREATE POLICY independent_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', t, condition, condition);
    EXECUTE format('CREATE POLICY independent_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (%s)', t, condition);
  END LOOP;
END;
$$;

-- The attendance and penalty RPCs may write day status outside RLS.
CREATE FUNCTION public.guard_attendance_day_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE own_id uuid := public.current_employee_id();
BEGIN
  IF own_id IS NOT NULL AND NOT public.is_admin(auth.uid()) AND (
    (TG_OP <> 'INSERT' AND OLD.employee_id = own_id)
    OR (TG_OP <> 'DELETE' AND NEW.employee_id = own_id)
  ) THEN
    RAISE EXCEPTION 'يتطلب تعديل الحضور مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_attendance_day_owner() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_attendance_day_owner BEFORE INSERT OR UPDATE OR DELETE ON public.attendance_day_status
FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_day_owner();

-- Identify self-written attendance even when an authenticated RPC bypasses RLS.
CREATE FUNCTION public.guard_attendance_log_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE own_id uuid := public.current_employee_id();
        own_no text;
BEGIN
  IF own_id IS NULL OR public.is_admin(auth.uid()) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  SELECT e.employee_no INTO own_no FROM public.employees e WHERE e.id = own_id;
  IF (TG_OP <> 'INSERT' AND (OLD.employee_id = own_id OR OLD.employee_no = own_no))
     OR (TG_OP <> 'DELETE' AND (NEW.employee_id = own_id OR NEW.employee_no = own_no)
       AND NOT (TG_OP = 'INSERT' AND current_user NOT IN ('authenticated', 'anon')
         AND NEW.employee_id IS NOT DISTINCT FROM own_id
         AND NEW.source IS NOT DISTINCT FROM 'mobile_self')) THEN
    RAISE EXCEPTION 'يتطلب تعديل الحضور مستخدماً مستقلاً' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_attendance_log_owner() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_attendance_log_owner BEFORE INSERT OR UPDATE OR DELETE ON public.attendance_logs
FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_log_owner();

CREATE OR REPLACE FUNCTION public.ingest_uploaded_attendance_chunk(p_upload_id uuid, p_offset integer, p_logs jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f public.uploaded_files%ROWTYPE;
  r jsonb;
  emp_id uuid;
  emp_no text;
  pin text;
  log_id uuid;
  outcome text;
  ordinal integer := p_offset;
  n_inserted integer := 0;
  n_duplicate integer := 0;
  n_unmatched integer := 0;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'data_entry')) THEN
    RAISE EXCEPTION 'غير مصرح بمعالجة ملفات الحضور' USING ERRCODE = '42501';
  END IF;
  IF p_offset < 0 OR jsonb_typeof(p_logs) <> 'array' OR jsonb_array_length(p_logs) > 1000 THEN
    RAISE EXCEPTION 'دفعة حركات غير صالحة';
  END IF;
  SELECT * INTO f FROM public.uploaded_files WHERE id = p_upload_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الملف غير موجود'; END IF;
  INSERT INTO public.sync_batches(id, device_id) VALUES (f.id, f.device_id) ON CONFLICT (id) DO NOTHING;
  FOR r IN SELECT value FROM jsonb_array_elements(p_logs) LOOP
    outcome := NULL;
    SELECT processing_status INTO outcome FROM public.device_sync_records WHERE upload_id = f.id AND upload_row_index = ordinal;
    IF outcome IS NULL THEN
      pin := btrim(coalesce(r->>'user_pin', ''));
      emp_id := NULL; emp_no := NULL; log_id := NULL;
      SELECT e.id, e.employee_no INTO emp_id, emp_no FROM public.employees e
        WHERE e.attendance_device_id = pin AND pin <> ''
        AND (SELECT count(*) FROM public.employees x WHERE x.attendance_device_id = pin) = 1;
      outcome := 'unmatched';
      IF emp_id = public.current_employee_id() AND NOT public.is_admin(auth.uid()) THEN
        outcome := 'unmatched';
      ELSIF emp_id IS NOT NULL THEN
        INSERT INTO public.attendance_logs(employee_no, employee_id, device_id, upload_id, verify_time, verify_type, status, external_log_id, source)
        VALUES(emp_no, emp_id, f.device_id, f.id, (r->>'verify_time')::timestamptz, (r->>'verify_type')::integer, (r->>'status')::integer, (r->>'external_id')::integer, 'device')
        ON CONFLICT DO NOTHING RETURNING id INTO log_id;
        IF log_id IS NOT NULL THEN outcome := 'inserted';
        ELSE
          outcome := 'duplicate';
          log_id := NULL;
        END IF;
      END IF;
      INSERT INTO public.device_sync_records(sync_batch_id, device_id, upload_id, upload_row_index, user_pin, employee_no, employee_id, attendance_log_id, verify_time, verify_type, status, external_log_id, processing_status, error_message)
      VALUES(f.id, f.device_id, f.id, ordinal, pin, emp_no, emp_id, log_id, (r->>'verify_time')::timestamptz, (r->>'verify_type')::integer, (r->>'status')::integer, (r->>'external_id')::integer, outcome,
        CASE WHEN outcome = 'unmatched' AND emp_id IS NOT NULL THEN 'تتطلب الحركة رفع الملف من مستخدم مستقل'
             WHEN outcome = 'unmatched' THEN 'معرف بصمة فارغ أو غير مرتبط بموظف واحد' ELSE NULL END);
    END IF;
    IF outcome = 'inserted' THEN n_inserted := n_inserted + 1;
    ELSIF outcome = 'duplicate' THEN n_duplicate := n_duplicate + 1;
    ELSIF outcome = 'unmatched' THEN n_unmatched := n_unmatched + 1;
    END IF;
    ordinal := ordinal + 1;
  END LOOP;
  UPDATE public.sync_batches SET
    record_count = a.total, inserted_count = a.ins, duplicate_count = a.dup, unmatched_count = a.unm
  FROM (SELECT count(*) AS total, count(*) FILTER(WHERE processing_status = 'inserted') AS ins,
    count(*) FILTER(WHERE processing_status = 'duplicate') AS dup, count(*) FILTER(WHERE processing_status = 'unmatched') AS unm
    FROM public.device_sync_records WHERE sync_batch_id = f.id) a WHERE id = f.id;
  RETURN jsonb_build_object('inserted', n_inserted, 'duplicates', n_duplicate, 'unmatched', n_unmatched);
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_attendance_day_overtime(
  p_employee_id uuid,
  p_work_date date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shift_end time;
  v_grace_minutes integer := 0;
  v_check_in_exists boolean;
  v_check_out timestamptz;
  v_overtime numeric(6,2) := 0;
BEGIN
  IF p_employee_id IS NULL OR p_work_date IS NULL THEN RETURN; END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.attendance_logs l
    WHERE l.employee_id = p_employee_id
      AND (l.verify_time AT TIME ZONE 'Asia/Baghdad')::date = p_work_date
      AND (l.self_event_type = 'check_in' OR (l.self_event_type IS NULL AND
        (l.status = 0 OR (l.status IS NULL AND l.verify_type = 0))))
  ) INTO v_check_in_exists;

  SELECT max(l.verify_time) INTO v_check_out
  FROM public.attendance_logs l
  WHERE l.employee_id = p_employee_id
    AND (l.verify_time AT TIME ZONE 'Asia/Baghdad')::date = p_work_date
    AND l.source IS DISTINCT FROM 'mobile_self'
    AND (l.self_event_type = 'check_out' OR (l.self_event_type IS NULL AND
      (l.status = 1 OR (l.status IS NULL AND l.verify_type = 1))));

  IF v_check_in_exists AND v_check_out IS NOT NULL THEN
    SELECT ws.end_time, ws.grace_minutes
      INTO v_shift_end, v_grace_minutes
    FROM public.employee_weekly_schedules ws
    WHERE ws.employee_id = p_employee_id
      AND ws.weekday = extract(dow FROM p_work_date)::smallint
      AND ws.effective_from <= p_work_date
      AND (ws.effective_until IS NULL OR ws.effective_until >= p_work_date)
    ORDER BY ws.effective_from DESC
    LIMIT 1;

    IF NOT FOUND OR v_shift_end IS NULL THEN
      SELECT s.end_time, coalesce(s.grace_minutes, 0)
        INTO v_shift_end, v_grace_minutes
      FROM public.employees e
      LEFT JOIN public.shifts s ON s.id = e.shift_id
      WHERE e.id = p_employee_id;
    END IF;

    IF v_shift_end IS NOT NULL THEN
      v_overtime := round(greatest(
        0,
        extract(epoch FROM (
          v_check_out - ((p_work_date + v_shift_end) AT TIME ZONE 'Asia/Baghdad')
        )) / 3600 - greatest(coalesce(v_grace_minutes, 0), 0)::numeric / 60
      )::numeric, 2);
    END IF;
  END IF;

  IF v_check_in_exists AND v_check_out IS NOT NULL THEN
    INSERT INTO public.attendance_daily_overtime(employee_id, work_date, overtime_hours)
    VALUES (p_employee_id, p_work_date, v_overtime)
    ON CONFLICT (employee_id, work_date) DO UPDATE
      SET overtime_hours = EXCLUDED.overtime_hours, updated_at = now();
  ELSE
    UPDATE public.attendance_daily_overtime
      SET overtime_hours = 0, updated_at = now()
    WHERE employee_id = p_employee_id AND work_date = p_work_date;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_attendance_day_overtime_from_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.refresh_attendance_day_overtime(
      OLD.employee_id, (OLD.verify_time AT TIME ZONE 'Asia/Baghdad')::date
    );
  END IF;
  IF (TG_OP = 'INSERT' AND (
    NEW.self_event_type = 'check_out' OR (NEW.self_event_type IS NULL AND
      (NEW.status = 1 OR (NEW.status IS NULL AND NEW.verify_type = 1)))
  )) OR (TG_OP = 'UPDATE' AND (
    NEW.employee_id IS DISTINCT FROM OLD.employee_id
    OR (NEW.verify_time AT TIME ZONE 'Asia/Baghdad')::date
       IS DISTINCT FROM (OLD.verify_time AT TIME ZONE 'Asia/Baghdad')::date
  )) THEN
    PERFORM public.refresh_attendance_day_overtime(
      NEW.employee_id, (NEW.verify_time AT TIME ZONE 'Asia/Baghdad')::date
    );
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER trg_attendance_day_overtime_from_log ON public.attendance_logs;
CREATE TRIGGER trg_attendance_day_overtime_from_log AFTER INSERT OR UPDATE OR DELETE ON public.attendance_logs
FOR EACH ROW EXECUTE FUNCTION public.sync_attendance_day_overtime_from_log();

-- Accountants are the finance role in the existing schema.
CREATE FUNCTION public.guard_advance_self_dealing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE own_id uuid := public.current_employee_id();
        owner_id uuid;
        former_owner uuid;
        is_admin boolean := public.is_admin(auth.uid());
BEGIN
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'employee_advances' THEN
    IF TG_OP = 'UPDATE' AND NOT is_admin
      AND (OLD.employee_id = own_id OR NEW.employee_id = own_id)
      AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.amount IS DISTINCT FROM OLD.amount
        OR NEW.employee_id IS DISTINCT FROM OLD.employee_id) THEN
      -- Payroll can settle a fully deducted advance through its existing RPC.
      IF NOT (NEW.status = 'settled' AND OLD.status = 'active'
        AND NEW.employee_id = OLD.employee_id AND NEW.amount = OLD.amount
        AND NOT EXISTS (SELECT 1 FROM public.employee_advance_installments i
          WHERE i.advance_id = OLD.id AND i.deducted_amount < i.amount)) THEN
        RAISE EXCEPTION 'لا يمكنك إغلاق سلفتك أو تعديل مبلغها' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    IF TG_OP <> 'DELETE' THEN
      SELECT employee_id INTO owner_id FROM public.employee_advances WHERE id = NEW.advance_id;
    END IF;
    IF TG_OP <> 'INSERT' THEN
      SELECT employee_id INTO former_owner FROM public.employee_advances WHERE id = OLD.advance_id;
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.status IN ('waived', 'settled_outside_payroll') THEN
      IF owner_id = own_id OR former_owner = own_id
        OR (NEW.status = 'waived' AND NOT (is_admin OR public.has_role(auth.uid(), 'accountant'))) THEN
        RAISE EXCEPTION 'يتطلب إسقاط القسط مسؤولاً مالياً مستقلاً' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_advance_self_dealing() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_advance_self_dealing BEFORE UPDATE ON public.employee_advances
FOR EACH ROW EXECUTE FUNCTION public.guard_advance_self_dealing();
CREATE TRIGGER guard_installment_waiver BEFORE INSERT OR UPDATE ON public.employee_advance_installments
FOR EACH ROW EXECUTE FUNCTION public.guard_advance_self_dealing();

-- Protect both sides of direct changes, while leaving the trusted payroll payment RPC available.
CREATE POLICY independent_installment_update ON public.employee_advance_installments
AS RESTRICTIVE FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.employee_advances a WHERE a.id = advance_id
  AND a.employee_id IS DISTINCT FROM (SELECT public.current_employee_id())))
WITH CHECK (EXISTS (SELECT 1 FROM public.employee_advances a WHERE a.id = advance_id
  AND a.employee_id IS DISTINCT FROM (SELECT public.current_employee_id())));
CREATE POLICY independent_installment_delete ON public.employee_advance_installments
AS RESTRICTIVE FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.employee_advances a WHERE a.id = advance_id
  AND a.employee_id IS DISTINCT FROM (SELECT public.current_employee_id())));
CREATE POLICY independent_installment_insert ON public.employee_advance_installments
AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.employee_advances a WHERE a.id = advance_id
  AND a.employee_id IS DISTINCT FROM (SELECT public.current_employee_id())));

CREATE FUNCTION public.can_submit_employee_form(p_employee uuid, p_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.employees e WHERE e.id = p_employee AND e.status = 'active'
      AND (
        e.id = public.current_employee_id()
        OR (p_kind = 'leave' AND (
          public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr')
          OR public.has_role(auth.uid(), 'data_entry')
        ))
        OR (p_kind IN ('attendance', 'overtime') AND (
          public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr')
          OR (public.has_role(auth.uid(), 'department_manager') AND EXISTS (SELECT 1 FROM public.department_managers m
            WHERE m.user_id = auth.uid() AND m.department_id = e.department_id))
          OR (public.has_role(auth.uid(), 'supervisor') AND public.can_access_department(auth.uid(), e.department_id))
        ))
      )
  )
$$;
REVOKE ALL ON FUNCTION public.can_submit_employee_form(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_submit_employee_form(uuid, text) TO authenticated;
-- The submitted form always enters the target employee's real department.
CREATE FUNCTION public.set_new_form_department()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  SELECT e.department_id INTO NEW.department_id FROM public.employees e WHERE e.id = NEW.employee_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_new_form_department() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER set_new_form_department BEFORE INSERT ON public.forms
FOR EACH ROW EXECUTE FUNCTION public.set_new_form_department();

DROP POLICY "create forms" ON public.forms;
CREATE POLICY "create forms" ON public.forms FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid() AND public.can_submit_employee_form(employee_id, kind::text)
  AND CASE WHEN kind IN ('leave', 'early_exit') OR employee_id = (SELECT public.current_employee_id())
      THEN status = 'pending_manager' ELSE status = 'pending_execution' END
);

CREATE FUNCTION public.guard_form_self_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE own_id uuid := public.current_employee_id();
BEGIN
  IF auth.uid() IS NOT NULL AND OLD.kind IN ('attendance', 'early_exit', 'overtime')
    AND (NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.kind IS DISTINCT FROM OLD.kind
      OR NEW.department_id IS DISTINCT FROM OLD.department_id
      OR (OLD.employee_id = own_id AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'rejected')) THEN
    RAISE EXCEPTION 'يتطلب اعتماد الاستمارة مسؤولاً مستقلاً' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_form_self_approval() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_form_self_approval BEFORE UPDATE ON public.forms
FOR EACH ROW EXECUTE FUNCTION public.guard_form_self_approval();

ALTER POLICY "withdraw own pending leave" ON public.forms
USING (created_by = auth.uid() AND kind = 'leave'
  AND status IN ('pending_manager', 'pending_ceo', 'pending_execution')
  AND employee_id = (SELECT public.current_employee_id()))
WITH CHECK (created_by = auth.uid() AND kind = 'leave' AND status = 'rejected'
  AND rejection_reason = 'تم سحب الطلب من مقدم الطلب' AND rejected_by = auth.uid()
  AND employee_id = (SELECT public.current_employee_id()));

CREATE POLICY own_salary_additions ON public.salary_additions FOR SELECT TO authenticated
USING (employee_id = (SELECT public.current_employee_id()));
CREATE POLICY own_employee_penalties ON public.employee_penalties FOR SELECT TO authenticated
USING (employee_id = (SELECT public.current_employee_id()));

-- Preserve the narrow payroll projection for accounting users without directory access.
CREATE FUNCTION public.monthly_employee_report_identity(p_employee uuid)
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
GRANT EXECUTE ON FUNCTION public.monthly_employee_report_identity(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
