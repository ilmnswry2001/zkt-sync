BEGIN;
ALTER TABLE public.employee_certifications ADD COLUMN renewed_from_id uuid REFERENCES public.employee_certifications(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX employee_certifications_one_successor ON public.employee_certifications(renewed_from_id) WHERE renewed_from_id IS NOT NULL;

CREATE TABLE public.employee_certificate_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  certificate_id uuid NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  previous jsonb NOT NULL,
  current_value jsonb NOT NULL
);
ALTER TABLE public.employee_certificate_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_certificate_changes FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.record_employee_certificate_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.employee_certificate_changes(certificate_id, actor_id, previous, current_value)
  VALUES(OLD.id,auth.uid(),to_jsonb(OLD),to_jsonb(NEW));
  RETURN NEW;
END;
$$;
CREATE TRIGGER employee_certificate_change AFTER UPDATE ON public.employee_certifications
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION public.record_employee_certificate_change();

CREATE FUNCTION public.read_employee_certificate_changes(p_id uuid)
RETURNS TABLE(changed_at timestamptz, previous jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr') OR public.has_form_role(auth.uid(),'ceo'))
    THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT c.changed_at, c.previous - 'attachment_url' - 'created_by'
  FROM public.employee_certificate_changes c WHERE c.certificate_id = p_id ORDER BY c.id DESC LIMIT 50;
END;
$$;

CREATE FUNCTION public.save_employee_certificate(
  p_mode text, p_id uuid, p_expected timestamptz, p_employee uuid, p_course uuid,
  p_number text, p_issue date, p_expiry date, p_attachment text
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE source public.employee_certifications;
DECLARE saved uuid;
DECLARE resolved_status text;
DECLARE today date := (now() AT TIME ZONE 'Asia/Baghdad')::date;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr') OR public.has_form_role(auth.uid(),'ceo'))
    THEN RAISE insufficient_privilege; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('add','edit','renew')
     OR (p_issue IS NOT NULL AND NOT isfinite(p_issue))
     OR (p_expiry IS NOT NULL AND (NOT isfinite(p_expiry) OR p_expiry < p_issue))
     OR (p_mode <> 'edit' AND p_issue IS NULL)
     OR length(coalesce(p_number,'')) > 160
     OR (p_attachment IS NOT NULL AND (length(p_attachment) > 2048 OR p_attachment !~* '^https://[^[:space:]]+$')) THEN
    RAISE EXCEPTION 'تحقق من رقم الشهادة والتواريخ ورابط HTTPS';
  END IF;
  IF p_mode <> 'add' THEN
    SELECT * INTO source FROM public.employee_certifications WHERE id=p_id FOR UPDATE;
    IF NOT FOUND OR source.updated_at IS DISTINCT FROM p_expected THEN
      RAISE EXCEPTION 'تغيّرت الشهادة؛ حدّث السجل ثم أعد المحاولة' USING ERRCODE='40001';
    END IF;
    p_employee := source.employee_id; p_course := source.course_type_id;
  ELSE
    IF NOT EXISTS (SELECT FROM public.employees WHERE id=p_employee AND status='active')
      OR NOT EXISTS (SELECT FROM public.training_course_types WHERE id=p_course AND is_active) THEN
      RAISE EXCEPTION 'اختر موظفاً ودورة نشطين';
    END IF;
  END IF;
  IF p_employee IS NOT DISTINCT FROM public.current_employee_id() THEN RAISE insufficient_privilege; END IF;
  resolved_status := CASE WHEN p_expiry < today THEN 'expired' WHEN p_expiry <= today + 30 THEN 'expiring_soon' ELSE 'active' END;
  IF p_mode = 'edit' THEN
    UPDATE public.employee_certifications
    SET certificate_no=nullif(btrim(p_number),''), issue_date=p_issue, expiry_date=p_expiry,
      attachment_url=p_attachment, status=resolved_status
    WHERE id=source.id RETURNING id INTO saved;
  ELSE
    IF p_mode = 'renew' AND (source.issue_date IS NOT NULL AND p_issue <= source.issue_date) THEN
      RAISE EXCEPTION 'تاريخ التجديد يجب أن يأتي بعد إصدار الشهادة السابقة';
    END IF;
    INSERT INTO public.employee_certifications(employee_id,course_type_id,certificate_no,issue_date,expiry_date,attachment_url,status,renewal_date,renewed_from_id,created_by)
    VALUES(p_employee,p_course,nullif(btrim(p_number),''),p_issue,p_expiry,p_attachment,resolved_status,
      CASE WHEN p_mode='renew' THEN p_issue END, CASE WHEN p_mode='renew' THEN source.id END, auth.uid())
    RETURNING id INTO saved;
  END IF;
  IF saved IS NULL THEN RAISE insufficient_privilege; END IF;
  RETURN saved;
END;
$$;
REVOKE ALL ON FUNCTION public.save_employee_certificate(text,uuid,timestamptz,uuid,uuid,text,date,date,text),
  public.read_employee_certificate_changes(uuid), public.record_employee_certificate_change() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_employee_certificate(text,uuid,timestamptz,uuid,uuid,text,date,date,text),
  public.read_employee_certificate_changes(uuid) TO authenticated;

-- The request owner can submit for their own employee record; authorized HR staff can submit for others.
ALTER POLICY "training requests employee create own" ON public.training_requests
WITH CHECK (requested_by = auth.uid() AND status='pending_approval' AND approved_by IS NULL AND approved_at IS NULL
  AND (employee_id=public.current_employee_id() OR public.is_admin(auth.uid())
    OR public.has_role(auth.uid(),'hr') OR public.has_form_role(auth.uid(),'ceo')));

CREATE FUNCTION public.guard_training_request_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF OLD.employee_id IS NOT DISTINCT FROM public.current_employee_id() THEN RAISE insufficient_privilege; END IF;
  IF OLD.status='pending_approval' AND NEW.status IN ('approved','rejected')
    AND (to_jsonb(NEW) - ARRAY['status','approved_by','approved_at','rejection_reason']) IS NOT DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['status','approved_by','approved_at','rejection_reason']) THEN
    NEW.approved_by := auth.uid();
    NEW.approved_at := now();
    IF NEW.status='approved' THEN NEW.rejection_reason := NULL; END IF;
    RETURN NEW;
  END IF;
  IF OLD.status='approved' AND NEW.status='completed'
    AND (to_jsonb(NEW) - 'status') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'status')
    AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr') OR public.has_form_role(auth.uid(),'ceo')) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'انتقال طلب التدريب أو تعديل بياناته غير مسموح' USING ERRCODE='42501';
END;
$$;
CREATE TRIGGER guard_training_request_transition BEFORE UPDATE ON public.training_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_training_request_transition();

CREATE OR REPLACE FUNCTION public.complete_training_request(
  p_request uuid, p_number text, p_issue date, p_expiry date, p_renewal date, p_attachment text
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE request public.training_requests;
DECLARE today date := (now() AT TIME ZONE 'Asia/Baghdad')::date;
BEGIN
  IF p_issue IS NULL OR NOT isfinite(p_issue)
    OR (p_expiry IS NOT NULL AND (NOT isfinite(p_expiry) OR p_expiry < p_issue))
    OR (p_attachment IS NOT NULL AND (length(p_attachment)>2048 OR p_attachment !~* '^https://[^[:space:]]+$'))
    THEN RAISE EXCEPTION 'تحقق من التواريخ ورابط HTTPS'; END IF;
  UPDATE public.training_requests SET status='completed'
  WHERE id=p_request AND status='approved' RETURNING * INTO request;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير معتمد أو تمت معالجته'; END IF;
  INSERT INTO public.employee_certifications(employee_id,course_type_id,request_id,certificate_no,issue_date,expiry_date,renewal_date,attachment_url,created_by,status)
  VALUES (request.employee_id,request.course_type_id,request.id,nullif(btrim(p_number),''),p_issue,p_expiry,
    CASE WHEN request.request_type='renewal' THEN p_issue END,p_attachment,auth.uid(),
    CASE WHEN p_expiry<today THEN 'expired' WHEN p_expiry<=today+30 THEN 'expiring_soon' ELSE 'active' END);
END;
$$;
REVOKE ALL ON FUNCTION public.complete_training_request(uuid,text,date,date,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.complete_training_request(uuid,text,date,date,date,text) TO authenticated;
COMMIT;
