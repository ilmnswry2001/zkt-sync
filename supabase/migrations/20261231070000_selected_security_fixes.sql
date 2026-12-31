-- Selected security findings only. No existing application rows are changed.
-- Self checks remain available; only administrators may inspect other accounts.
CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((auth.uid() = _user_id OR public.has_role(auth.uid(),'admin') OR auth.role()='service_role')
   AND public.has_role(_user_id,'admin'),false)
$$;
CREATE OR REPLACE FUNCTION public.can_approve_plans_by_grant(_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((auth.uid()=_user_id OR public.has_role(auth.uid(),'admin') OR auth.role()='service_role')
 AND EXISTS(SELECT 1 FROM public.plan_staffing_permissions p WHERE p.user_id=_user_id AND p.can_approve),false)
$$;
CREATE OR REPLACE FUNCTION public.can_approve_site_work_plans(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((auth.uid()=_user_id OR public.has_role(auth.uid(),'admin') OR auth.role()='service_role') AND
 (public.has_role(_user_id,'admin') OR public.has_role(_user_id,'hr') OR public.has_role(_user_id,'supervisor') OR public.has_role(_user_id,'department_manager')),false)
$$;
CREATE OR REPLACE FUNCTION public.can_operate_site_work_plans(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((auth.uid()=_user_id OR public.has_role(auth.uid(),'admin') OR auth.role()='service_role') AND
 (public.can_approve_site_work_plans(_user_id) OR public.has_role(_user_id,'engineer') OR public.has_role(_user_id,'site_admin')),false)
$$;
CREATE OR REPLACE FUNCTION public.can_manage_stock(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((auth.uid()=_uid OR public.has_role(auth.uid(),'admin') OR auth.role()='service_role') AND
 (public.has_role(_uid,'admin') OR public.has_role(_uid,'hr') OR public.has_role(_uid,'data_entry') OR public.has_role(_uid,'site_admin') OR public.has_role(_uid,'warehouse_keeper')),false)
$$;
CREATE OR REPLACE FUNCTION public.can_access_department(_user_id uuid,_department_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((auth.uid()=_user_id OR public.has_role(auth.uid(),'admin') OR auth.role()='service_role') AND
 (public.has_role(_user_id,'admin') OR EXISTS(SELECT 1 FROM public.user_departments ud WHERE ud.user_id=_user_id AND ud.department_id=_department_id)
 OR EXISTS(SELECT 1 FROM public.department_managers dm WHERE dm.user_id=_user_id AND dm.department_id=_department_id)),false)
$$;
REVOKE EXECUTE ON FUNCTION public.is_admin(uuid),public.can_approve_plans_by_grant(uuid),public.can_approve_site_work_plans(uuid),public.can_operate_site_work_plans(uuid),public.can_manage_stock(uuid),public.can_access_department(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid),public.can_approve_plans_by_grant(uuid),public.can_approve_site_work_plans(uuid),public.can_operate_site_work_plans(uuid),public.can_manage_stock(uuid),public.can_access_department(uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.preview_account_inactivity(p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid,email text,last_sign_in_at timestamptz,starts_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE insufficient_privilege; END IF;
 RETURN QUERY SELECT u.id,u.email::text,u.last_sign_in_at,coalesce(u.last_sign_in_at,u.created_at)
 FROM auth.users u JOIN public.profiles p ON p.id=u.id JOIN public.employees e ON e.id=p.employee_id
 WHERE u.id<>auth.uid() AND NOT public.has_role(u.id,'admin') AND u.email_confirmed_at IS NOT NULL
 AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND coalesce(u.last_sign_in_at,u.created_at)<=now()-interval '720 hours'
 ORDER BY coalesce(u.last_sign_in_at,u.created_at),u.id OFFSET greatest(p_offset,0) LIMIT 51;
END $$;

-- Account-email edits must never grant department access.
CREATE OR REPLACE FUNCTION public.material_request_can_request(_user_id uuid,_department_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.material_request_is_company_manager(_user_id) OR (
 (public.has_role(_user_id,'engineer') OR public.has_role(_user_id,'supervisor') OR public.has_role(_user_id,'site_admin') OR public.has_role(_user_id,'department_manager'))
 AND (public.can_access_department(_user_id,_department_id)
 OR EXISTS(SELECT 1 FROM public.department_managers m WHERE m.user_id=_user_id AND m.department_id=_department_id)
 OR EXISTS(SELECT 1 FROM public.profiles p JOIN public.employees e ON e.id=p.employee_id
 WHERE p.id=_user_id AND e.status='active' AND e.department_id=_department_id)))
$$;

CREATE OR REPLACE FUNCTION public.set_department_manager(_department_id uuid,_employee_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_user_id uuid; v_old_user_id uuid; v_profile_count integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'يجب أن تكون مدير نظام لتعيين مسؤول القسم'; END IF;
 SELECT manager_user_id INTO v_old_user_id FROM public.departments WHERE id=_department_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'القسم غير موجود'; END IF;
 IF _employee_id IS NOT NULL THEN
  PERFORM 1 FROM public.employees WHERE id=_employee_id AND department_id=_department_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'يجب أن يكون مسؤول القسم من موظفي القسم'; END IF;
  SELECT count(*),min(id::text)::uuid INTO v_profile_count,v_user_id FROM public.profiles WHERE employee_id=_employee_id;
  IF v_profile_count<>1 THEN RAISE EXCEPTION 'اربط الموظف بحساب دخول واحد قبل تعيينه مسؤولاً للقسم'; END IF;
 END IF;
 DELETE FROM public.department_managers WHERE department_id=_department_id;
 UPDATE public.departments SET manager_user_id=v_user_id WHERE id=_department_id;
 IF v_user_id IS NOT NULL THEN
  INSERT INTO public.department_managers(department_id,user_id) VALUES(_department_id,v_user_id) ON CONFLICT(department_id,user_id) DO NOTHING;
  INSERT INTO public.user_departments(user_id,department_id) VALUES(v_user_id,_department_id) ON CONFLICT(user_id,department_id) DO NOTHING;
  INSERT INTO public.user_roles(user_id,role) VALUES(v_user_id,'department_manager') ON CONFLICT(user_id,role) DO NOTHING;
 END IF;
 IF v_old_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.department_managers WHERE user_id=v_old_user_id) THEN
  DELETE FROM public.user_roles WHERE user_id=v_old_user_id AND role='department_manager';
 END IF;
 RETURN v_user_id;
END $$;

CREATE OR REPLACE FUNCTION public.guard_planning_department_flag()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) AND (
 (TG_OP='INSERT' AND (NEW.is_planning_department OR NEW.manager_user_id IS NOT NULL)) OR
 (TG_OP='UPDATE' AND (NEW.is_planning_department IS DISTINCT FROM OLD.is_planning_department OR NEW.manager_user_id IS DISTINCT FROM OLD.manager_user_id)))
 THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.guard_selected_record_integrity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='daily_workshop_report_lines' THEN
  IF (TG_OP='INSERT' OR NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.report_id IS DISTINCT FROM OLD.report_id OR NEW.attended IS DISTINCT FROM OLD.attended)
   AND NEW.attended AND NOT EXISTS(SELECT 1 FROM public.daily_workshop_reports r JOIN public.daily_workshop_members m ON m.workshop_id=r.workshop_id
    WHERE r.id=NEW.report_id AND m.employee_id=NEW.employee_id AND m.is_active)
  THEN RAISE EXCEPTION 'الموظف غير موجود في كادر الورشة النشط' USING ERRCODE='42501'; END IF;
 ELSIF TG_TABLE_NAME='department_ticket_messages' THEN
  NEW.created_at:=statement_timestamp();
 ELSIF TG_TABLE_NAME='attendance_day_status' THEN
  IF auth.uid() IS NOT NULL THEN NEW.updated_by:=auth.uid(); END IF;
 ELSIF TG_TABLE_NAME='department_tickets' THEN
  IF auth.uid() IS NOT NULL AND (TG_OP='INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to)
   AND NEW.assigned_to IS NOT NULL AND NOT public.hse_can_manage_department(auth.uid(),NEW.target_department_id)
  THEN RAISE insufficient_privilege; END IF;
 ELSIF TG_TABLE_NAME='hse_reports' THEN
  IF auth.uid() IS NOT NULL THEN
   IF TG_OP='INSERT' THEN NEW.created_by:=auth.uid(); NEW.reviewed_by:=NULL; NEW.reviewed_at:=NULL;
   ELSE
    NEW.created_by:=OLD.created_by; NEW.employee_id:=OLD.employee_id; NEW.created_at:=OLD.created_at;
    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
     NEW.reviewed_by:=auth.uid(); NEW.reviewed_at:=statement_timestamp();
    END IF;
   END IF;
  END IF;
 ELSIF TG_TABLE_NAME='digital_form_submissions' THEN
  IF auth.uid() IS NOT NULL THEN
   IF TG_OP='INSERT' THEN NEW.reviewer_id:=NULL; NEW.reviewed_at:=NULL;
   ELSE
    IF OLD.employee_id=public.current_employee_id() THEN RAISE EXCEPTION 'لا يمكن مراجعة استمارتك الشخصية' USING ERRCODE='42501'; END IF;
    NEW.employee_id:=OLD.employee_id; NEW.template_id:=OLD.template_id; NEW.submitted_at:=OLD.submitted_at;
    NEW.reviewer_id:=auth.uid(); NEW.reviewed_at:=statement_timestamp();
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_selected_record_integrity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER selected_roster_integrity BEFORE INSERT OR UPDATE ON public.daily_workshop_report_lines FOR EACH ROW EXECUTE FUNCTION public.guard_selected_record_integrity();
CREATE TRIGGER selected_message_time BEFORE INSERT ON public.department_ticket_messages FOR EACH ROW EXECUTE FUNCTION public.guard_selected_record_integrity();
CREATE TRIGGER selected_status_actor BEFORE INSERT OR UPDATE ON public.attendance_day_status FOR EACH ROW EXECUTE FUNCTION public.guard_selected_record_integrity();
CREATE TRIGGER selected_ticket_assignment BEFORE INSERT OR UPDATE ON public.department_tickets FOR EACH ROW EXECUTE FUNCTION public.guard_selected_record_integrity();
CREATE TRIGGER selected_safety_review BEFORE INSERT OR UPDATE ON public.hse_reports FOR EACH ROW EXECUTE FUNCTION public.guard_selected_record_integrity();
CREATE TRIGGER selected_digital_review BEFORE INSERT OR UPDATE ON public.digital_form_submissions FOR EACH ROW EXECUTE FUNCTION public.guard_selected_record_integrity();

-- Creator/assignee identity alone must not defeat revoked department access.
ALTER POLICY department_tickets_read ON public.department_tickets USING (
 public.can_access_department((SELECT auth.uid()),target_department_id)
 OR ((created_by=(SELECT auth.uid()) OR assigned_to=(SELECT auth.uid())) AND source_department_id IS NOT NULL
 AND public.can_access_department((SELECT auth.uid()),source_department_id)));
