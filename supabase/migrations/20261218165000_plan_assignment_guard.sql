BEGIN;
-- Empty until the business supplies an explicit specialty/course mapping.
CREATE TABLE public.plan_required_courses(
 specialty_id uuid REFERENCES public.report_catalog_items(id),
 course_type_id uuid REFERENCES public.training_course_types(id),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(specialty_id,course_type_id));
ALTER TABLE public.plan_required_courses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_required_courses FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT(specialty_id,course_type_id) ON public.plan_required_courses TO authenticated;
CREATE POLICY course_rules_read ON public.plan_required_courses FOR SELECT TO authenticated
 USING(public.daily_inventory_access(true));
CREATE POLICY course_rules_add ON public.plan_required_courses FOR INSERT TO authenticated
 WITH CHECK(public.daily_inventory_access(true) AND created_by=auth.uid()
 AND EXISTS(SELECT FROM public.report_catalog_items i WHERE i.id=specialty_id AND i.kind='worker_specialty' AND NOT i.is_archived)
 AND EXISTS(SELECT FROM public.training_course_types t WHERE t.id=course_type_id AND t.is_active));
-- Do not infer a shift or employee identity from a display name.
CREATE TABLE public.plan_staff_changes(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, plan_id uuid NOT NULL,
 actor uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(), previous_staff jsonb, next_staff jsonb);
ALTER TABLE public.plan_staff_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_staff_changes FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.plan_staff_changes TO authenticated;
CREATE POLICY planning_staff_history ON public.plan_staff_changes FOR SELECT TO authenticated
 USING(public.can_approve_site_work_plans(auth.uid()) AND EXISTS(SELECT FROM public.site_work_plans p WHERE p.id=plan_staff_changes.plan_id));

CREATE FUNCTION public.check_plan_staff_scope() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target uuid; p public.site_work_plans; ids text[];
BEGIN
 IF TG_TABLE_NAME='site_work_plans' THEN
   target:=NEW.id;
   IF TG_OP='UPDATE' AND OLD.assigned_staff IS DISTINCT FROM NEW.assigned_staff AND OLD.status IN ('planning_approved','management_review','finalized') THEN
     INSERT INTO public.plan_staff_changes(plan_id,actor,previous_staff,next_staff)
       VALUES(target,auth.uid(),OLD.assigned_staff,NEW.assigned_staff);
   END IF;
 ELSE
   target:=NEW.plan_id;
 END IF;
 SELECT * INTO STRICT p FROM public.site_work_plans WHERE id=target FOR UPDATE;
 IF p.status NOT IN ('planning_approved','management_review','finalized') THEN RETURN NEW; END IF;
 IF EXISTS (
   SELECT FROM jsonb_array_elements(p.assigned_staff) g
   JOIN public.report_catalog_items i ON i.kind='worker_specialty' AND i.name=btrim(g->>'specialty')
   JOIN public.plan_required_courses req ON req.specialty_id=i.id
   CROSS JOIN LATERAL jsonb_array_elements(g->'employees') e
   WHERE NOT EXISTS (SELECT FROM public.employee_certifications cert
     WHERE cert.employee_id::text=lower(trim(e->>'id')) AND cert.course_type_id=req.course_type_id
       AND cert.issue_date<=p.request_date AND cert.expiry_date>=p.request_date)
 ) THEN RAISE EXCEPTION 'تعذّر إثبات صلاحية المؤهل المطلوب بتاريخ الوردية'; END IF;
 SELECT array_agg(lower(trim(e->>'id')) ORDER BY lower(trim(e->>'id'))) INTO ids
 FROM jsonb_array_elements(p.assigned_staff) g CROSS JOIN LATERAL jsonb_array_elements(g->'employees') e
 WHERE nullif(trim(e->>'id'),'') IS NOT NULL;
 IF ids IS NULL THEN RETURN NEW; END IF;
 IF cardinality(ids)<>(SELECT count(DISTINCT x) FROM unnest(ids) x) THEN
   RAISE EXCEPTION 'لا يجوز تكليف الموظف مرتين في الخطة نفسها';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('plan-staff:'||x,0)) FROM unnest(ids) x ORDER BY x;
 IF EXISTS(
   SELECT FROM public.published_plan_shifts b JOIN public.shifts s ON s.id=b.shift_id
   JOIN public.site_work_plans other ON other.id<>p.id AND other.request_date BETWEEN p.request_date-1 AND p.request_date+1
     AND other.status IN ('planning_approved','management_review','finalized')
   JOIN public.published_plan_shifts ob ON ob.plan_id=other.id JOIN public.shifts os ON os.id=ob.shift_id
   WHERE b.plan_id=p.id AND (
     (p.request_date=other.request_date AND b.shift_id=ob.shift_id) OR
     (p.request_date+s.start_time, p.request_date+s.end_time+CASE WHEN s.end_time<=s.start_time THEN interval '1 day' ELSE interval '0' END)
     OVERLAPS
     (other.request_date+os.start_time, other.request_date+os.end_time+CASE WHEN os.end_time<=os.start_time THEN interval '1 day' ELSE interval '0' END))
   AND EXISTS(SELECT FROM jsonb_array_elements(other.assigned_staff) g CROSS JOIN LATERAL jsonb_array_elements(g->'employees') e
     WHERE lower(trim(e->>'id'))=ANY(ids))
 ) THEN RAISE EXCEPTION 'يوجد تكليف آخر للموظف في وردية متداخلة'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_plan_staff_scope() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_plan_assignment AFTER INSERT OR UPDATE OF assigned_staff,status,request_date ON public.site_work_plans
 FOR EACH ROW EXECUTE FUNCTION public.check_plan_staff_scope();
CREATE TRIGGER guard_plan_shift AFTER INSERT OR UPDATE ON public.published_plan_shifts
 FOR EACH ROW EXECUTE FUNCTION public.check_plan_staff_scope();
COMMIT;
