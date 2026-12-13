-- One existing site report per operating day. No new submission or payroll entries.
BEGIN;

CREATE TABLE public.daily_inventory_decisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  site_id uuid NOT NULL,
  operating_day date NOT NULL,
  report_id uuid NOT NULL,
  report_version text NOT NULL,
  source_version text NOT NULL,
  review_token text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('approved','returned')),
  reason text,
  actor_id uuid NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  amount_iqd numeric,
  snapshot jsonb NOT NULL,
  CHECK ((outcome='approved' AND amount_iqd IS NOT NULL AND amount_iqd>=0)
      OR (outcome='returned' AND amount_iqd IS NULL AND reason ~ '[^[:space:]]' AND reason IS NOT NULL)),
  UNIQUE (site_id,operating_day,review_token)
);
CREATE INDEX daily_inventory_latest ON public.daily_inventory_decisions(operating_day,site_id,id DESC);
ALTER TABLE public.daily_inventory_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_inventory_decisions FROM PUBLIC,anon,authenticated,service_role;

-- Match the existing ERP member boundary on sites and daily reports. The project key
-- is sites.id; no separate tenant, project assignment or shift is stored on a report.
CREATE FUNCTION public.daily_inventory_access(p_cost boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
  WITH account AS (
    SELECT array_agg(r.role::text) roles FROM public.user_roles r WHERE r.user_id=auth.uid()
  )
  SELECT coalesce(auth.uid() IS NOT NULL AND (public.is_admin(auth.uid()) OR roles IS NOT NULL)
    AND CASE WHEN p_cost THEN public.is_planning_department_member()
        AND (public.current_work_plan_permissions()->>'can_approve')::boolean
      ELSE public.is_admin(auth.uid()) OR (
        NOT ('engineer'=ANY(roles) OR roles=ARRAY['security_guard'])
        AND EXISTS (SELECT FROM public.profiles p WHERE p.id=auth.uid() AND (
          '/attendance'=ANY(p.allowed_sections) OR (p.allowed_sections IS NULL AND
          (NOT roles && ARRAY['planning_officer','warehouse_keeper','procurement_officer']
           OR roles && ARRAY['hr','supervisor','department_manager','site_admin']))))
      ) END,false)
  FROM account;
$$;
REVOKE ALL ON FUNCTION public.daily_inventory_access(boolean) FROM PUBLIC,anon,authenticated;

-- Set-based projection shared by the board, detail and decision. Not an exposed RPC.
-- A request belongs to the day. An issued plan remains effective until superseded,
-- as in project_verified_execution. None of the assigned names or punches are counted.
CREATE FUNCTION public.daily_inventory_source(p_day date, p_site uuid)
RETURNS TABLE(site_id uuid, site_name text, ctr_code text, location text, report_id uuid,
  uploaded_at timestamptz, actual_qty bigint, state text, cost numeric, requires_reason boolean,
  report_version text, source_version text, review_token text, snapshot jsonb)
LANGUAGE sql STABLE SET search_path='' SET timezone='UTC'
AS $$
WITH scope AS MATERIALIZED (
  SELECT s.id,s.name,s.ctr_code,s.location,s.start_date,s.end_date,
    r.id rid,r.updated_at,r.notes,r.created_at,r.created_by
  FROM public.sites s LEFT JOIN public.site_daily_reports r ON r.site_id=s.id AND r.report_date=p_day
  WHERE p_site IS NULL OR s.id=p_site
), report_lines AS MATERIALIZED (
  SELECT s.id sid,l.* FROM scope s JOIN public.site_daily_report_lines l ON l.report_id=s.rid
), reports AS (
  SELECT l.sid,
    jsonb_agg(to_jsonb(l) ORDER BY l.id) AS items,
    jsonb_agg(jsonb_build_object('name',l.item_name,'total',l.total_count,'working',l.working_count,'idle',l.idle_count)
      ORDER BY l.item_name,l.id) FILTER(WHERE l.kind='equipment_type') equipment
  FROM report_lines l GROUP BY l.sid
), requests AS MATERIALIZED (
  SELECT DISTINCT ON (p.site_id) p.* FROM public.site_work_plans p JOIN scope s ON s.id=p.site_id
  WHERE p.request_date=p_day ORDER BY p.site_id,p.created_at DESC,p.id DESC
), issued AS MATERIALIZED (
  SELECT DISTINCT ON (p.site_id) p.* FROM public.site_work_plans p JOIN scope s ON s.id=p.site_id
  WHERE p.request_date<=p_day AND p.status='finalized'
  ORDER BY p.site_id,p.request_date DESC,p.created_at DESC,p.id DESC
), approvals AS (
  SELECT DISTINCT ON (d.plan_id) d.plan_id,d.actor_id,d.decided_at
  FROM public.site_work_plan_decisions d JOIN requests p ON p.id=d.plan_id
  WHERE d.next_status='planning_approved' ORDER BY d.plan_id,d.id DESC
), refs AS (
  SELECT DISTINCT ON (q.site_id,q.catalog_item_id) q.*,
    count(*) OVER(PARTITION BY q.site_id,q.catalog_item_id,q.is_override) duplicates
  FROM public.project_ctr_quantities q JOIN scope s ON s.id=q.site_id
  WHERE p_day BETWEEN q.starts_on AND q.ends_on
  ORDER BY q.site_id,q.catalog_item_id,q.is_override DESC,q.starts_on DESC,q.ends_on
), plan_lists AS (
  SELECT site_id sid,'request' src,specialties items FROM requests
  UNION ALL SELECT site_id,'final',CASE WHEN jsonb_typeof(final_plan->'specialties')='array'
    THEN final_plan->'specialties' ELSE specialties END FROM issued
), inputs AS (
  SELECT p.sid,p.src,v->>'catalog_item_id' ref,coalesce(v->>'specialty',v->>'name') label,
    CASE WHEN jsonb_typeof(v->'quantity')='number' AND v->>'quantity' ~ '^[0-9]{1,9}$'
      THEN (v->>'quantity')::bigint END qty,
    NULL::int on_site,NULL::int workshop,NULL::text note,NULL::jsonb rule
  FROM plan_lists p CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(p.items)='array' THEN p.items ELSE '[{}]'::jsonb END) v
  UNION ALL SELECT l.sid,'report',l.catalog_item_id::text,l.item_name,l.total_count,
    l.site_count,l.workshop_count,l.workforce_notes,NULL FROM report_lines l WHERE kind='worker_specialty'
  UNION ALL SELECT q.site_id,'ctr',q.catalog_item_id::text,NULL,
    CASE WHEN q.duplicates=1 THEN q.quantity END,NULL,NULL,NULL,to_jsonb(q) FROM refs q
), keyed AS (
  SELECT i.*,c.id cid,coalesce(c.name,i.label,'تخصص غير معروف') specialty,
    c.id IS NULL OR i.qty IS NULL OR (i.ref IS NOT NULL AND i.label IS NOT NULL AND i.label<>c.name)
      AS invalid
  FROM inputs i LEFT JOIN public.report_catalog_items c ON c.kind='worker_specialty'
    AND (i.ref=c.id::text OR (i.ref IS NULL AND c.name=i.label))
), grouped AS (
  SELECT sid,cid,specialty,
    bool_or(invalid) OR count(*)<>count(DISTINCT src) conflict,
    max(qty) FILTER(WHERE src='ctr') ctr,
    max(qty) FILTER(WHERE src='request') requested,
    max(qty) FILTER(WHERE src='final') planned,
    CASE WHEN count(*) FILTER(WHERE src='report')=1 THEN max(qty) FILTER(WHERE src='report') END actual,
    max(on_site) on_site,max(workshop) workshop,max(note) note,
    (jsonb_agg(rule) FILTER(WHERE src='ctr'))->0 reference
  FROM keyed GROUP BY sid,cid,specialty
), wages AS (
  SELECT w.*,count(*) OVER(PARTITION BY lower(btrim(w.title))) matches
  FROM public.wage_rates w
), priced AS (
  SELECT g.*,w.id wage_id,w.updated_at wage_updated_at,
    CASE WHEN NOT g.conflict AND w.matches=1 AND w.currency='IQD' AND w.daily_rate>0
      AND w.daily_rate<'Infinity'::numeric
      AND (greatest(w.created_at,w.updated_at) AT TIME ZONE 'Asia/Baghdad')::date<=p_day
      THEN w.daily_rate END rate
  FROM grouped g LEFT JOIN wages w ON g.cid IS NOT NULL AND w.title=g.specialty
), evaluated AS (
  SELECT p.*,actual-ctr actual_delta,requested-ctr request_delta,
    actual*rate line_cost,ctr*rate reference_cost,
    CASE WHEN conflict THEN 'identity'
         WHEN actual IS NULL THEN 'missing_count'
         WHEN on_site IS NULL OR workshop IS NULL OR on_site::bigint+workshop<>actual THEN 'missing_split'
         WHEN ctr IS NULL THEN 'missing_ctr'
         WHEN rate IS NULL THEN 'missing_rate' END issue
  FROM priced p
), totals AS (
  SELECT e.sid,jsonb_agg(to_jsonb(e)-'sid' ORDER BY e.specialty,e.cid) items,
    bool_and(issue IS NULL) complete, bool_or(actual_delta>0) overrun,
    CASE WHEN bool_and(actual IS NOT NULL AND NOT conflict) THEN sum(actual)::bigint END workers,
    CASE WHEN bool_and(issue IS NULL) THEN sum(line_cost) END amount,
    CASE WHEN bool_and(issue IS NULL) THEN sum(reference_cost) END reference_amount
  FROM evaluated e GROUP BY e.sid
), contents AS (
  SELECT s.*,t.workers,t.amount,coalesce(t.overrun,false) overrun,
    coalesce(t.complete,false) AND s.rid IS NOT NULL AND
      (s.start_date IS NULL OR p_day>=s.start_date) AND (s.end_date IS NULL OR p_day<=s.end_date) complete,
    jsonb_build_object('id',s.rid,'day',p_day,'updated_at',s.updated_at,'created_at',s.created_at,
      'created_by',s.created_by,'notes',s.notes,'lines',coalesce(r.items,'[]'::jsonb)) report,
    jsonb_build_object('site_id',s.id,'site_name',s.name,'ctr_code',s.ctr_code,'day',p_day,
      'start_date',s.start_date,'end_date',s.end_date,'items',coalesce(t.items,'[]'::jsonb),
      'equipment',coalesce(r.equipment,'[]'::jsonb),'amount',t.amount,'reference_amount',t.reference_amount,
      'request_id',p.id,'request_status',p.status,'request_updated_at',p.updated_at,
      'request_reason',p.ctr_overrun_reason,'planning_notes',p.planning_notes,
      'approval_actor',a.actor_id,'approval_time',a.decided_at,
      'final_id',f.id,'final_date',f.request_date,'final_updated_at',f.updated_at) facts
  FROM scope s LEFT JOIN reports r ON r.sid=s.id LEFT JOIN totals t ON t.sid=s.id
  LEFT JOIN requests p ON p.site_id=s.id LEFT JOIN issued f ON f.site_id=s.id LEFT JOIN approvals a ON a.plan_id=p.id
), versions AS (
  SELECT c.*,encode(sha256(convert_to(c.report::text,'UTF8')),'hex') rv,
    encode(sha256(convert_to(jsonb_build_array(c.facts,c.report)::text,'UTF8')),'hex') sv
  FROM contents c
), latest AS (
  SELECT DISTINCT ON (d.site_id) d.site_id,d.id,d.outcome,d.source_version,d.report_version
  FROM public.daily_inventory_decisions d WHERE d.operating_day=p_day AND (p_site IS NULL OR d.site_id=p_site)
  ORDER BY d.site_id,d.id DESC
)
SELECT v.id,v.name,v.ctr_code,v.location,v.rid,v.updated_at,v.workers,
  CASE WHEN v.rid IS NULL THEN 'missing'
       WHEN d.outcome='returned' AND v.rv=d.report_version THEN 'returned'
       WHEN NOT v.complete THEN 'incomplete'
       WHEN d.outcome='approved' AND v.sv=d.source_version THEN 'approved'
       ELSE 'pending' END,
  v.amount,v.overrun,v.rv,v.sv,v.sv||':'||coalesce(d.id,0)::text,
  v.facts||jsonb_build_object('report',v.report)
FROM versions v LEFT JOIN latest d ON d.site_id=v.id;
$$;
REVOKE ALL ON FUNCTION public.daily_inventory_source(date,uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.daily_inventory_board(
  p_day date,p_cost boolean DEFAULT false,p_project text DEFAULT '',p_location text DEFAULT '',
  p_state text DEFAULT 'all',p_page int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE result jsonb;
BEGIN
  IF p_cost IS NULL OR NOT public.daily_inventory_access(p_cost) THEN RAISE insufficient_privilege; END IF;
  IF p_day IS NULL OR NOT isfinite(p_day) OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 100000
     OR length(p_project)>120 OR length(p_location)>120
     OR p_state NOT IN ('all','uploaded','missing','incomplete','pending','returned','approved') THEN
    RAISE EXCEPTION 'تحقق من التاريخ والفلاتر';
  END IF;
  WITH base AS MATERIALIZED (
    SELECT site_id,site_name,ctr_code,location,report_id,uploaded_at,actual_qty,state,
      CASE WHEN p_cost THEN cost END amount,
      CASE WHEN p_cost THEN requires_reason END overrun
    FROM public.daily_inventory_source(p_day,NULL)
    WHERE strpos(lower(concat_ws(' ',site_name,ctr_code)),lower(btrim(p_project)))>0
      AND strpos(lower(concat_ws(' ',site_name,location)),lower(btrim(p_location)))>0
  ), filtered AS (
    SELECT * FROM base WHERE p_state='all' OR state=p_state OR (p_state='uploaded' AND report_id IS NOT NULL)
  ), page AS (
    SELECT * FROM filtered ORDER BY CASE state WHEN 'pending' THEN 1 WHEN 'returned' THEN 2
      WHEN 'incomplete' THEN 3 WHEN 'missing' THEN 4 ELSE 5 END,site_name,site_id
    LIMIT 20 OFFSET p_page*20
  )
  SELECT jsonb_build_object(
    'counts',jsonb_build_object('all',count(*),'uploaded',count(report_id),
      'missing',count(*) FILTER(WHERE state='missing'),'pending',count(*) FILTER(WHERE state='pending'),
      'incomplete',count(*) FILTER(WHERE state='incomplete'),'approved',count(*) FILTER(WHERE state='approved'),
      'returned',count(*) FILTER(WHERE state='returned')),
    'total',(SELECT count(*) FROM filtered),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(page)) FROM page),'[]'::jsonb))
  INTO result FROM base;
  RETURN result;
END;
$$;

CREATE FUNCTION public.daily_inventory_detail(p_day date,p_site uuid,p_cost boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE x record; history jsonb;
BEGIN
  IF p_cost IS NULL OR NOT public.daily_inventory_access(p_cost) THEN RAISE insufficient_privilege; END IF;
  IF p_day IS NULL OR NOT isfinite(p_day) OR p_site IS NULL THEN RAISE EXCEPTION 'اختر تاريخاً وموقعاً'; END IF;
  SELECT * INTO x FROM public.daily_inventory_source(p_day,p_site);
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  IF NOT p_cost THEN
    RETURN jsonb_build_object('site_name',x.site_name,'ctr_code',x.ctr_code,'day',p_day,'state',x.state,
      'return_reason',CASE WHEN x.state='returned' AND (
        public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr')
        OR public.has_role(auth.uid(),'supervisor') OR public.has_role(auth.uid(),'data_entry'))
      THEN (SELECT d.reason FROM public.daily_inventory_decisions d WHERE d.site_id=p_site
        AND d.operating_day=p_day AND d.report_version=x.report_version AND d.outcome='returned'
        ORDER BY d.id DESC LIMIT 1) END,
      'report',(x.snapshot->'report')-'created_by'-'lines','equipment',x.snapshot->'equipment',
      'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'specialty',l->>'item_name','on_site',l->'site_count','workshop',l->'workshop_count',
        'actual',l->'total_count','note',l->>'workforce_notes') ORDER BY l->>'item_name')
        FROM jsonb_array_elements(x.snapshot->'report'->'lines') l WHERE l->>'kind'='worker_specialty'),'[]'::jsonb));
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'outcome',d.outcome,'reason',d.reason,
    'amount',d.amount_iqd,'actor',d.actor_id,'at',d.decided_at,'version',d.source_version) ORDER BY d.id DESC),'[]'::jsonb)
    INTO history FROM public.daily_inventory_decisions d WHERE d.site_id=p_site AND d.operating_day=p_day;
  RETURN x.snapshot||jsonb_build_object('state',x.state,'token',x.review_token,'history',history,
    'report_version',x.report_version,'version',x.source_version,'overrun',x.requires_reason,
    'report',(x.snapshot->'report')-'lines');
END;
$$;

CREATE FUNCTION public.decide_daily_inventory(
  p_day date,p_site uuid,p_token text,p_outcome text,p_reason text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $$
DECLARE x record; decision_id bigint;
  explanation text := nullif(regexp_replace(p_reason,'^[[:space:]]+|[[:space:]]+$','','g'),'');
BEGIN
  IF NOT public.daily_inventory_access(true) THEN RAISE insufficient_privilege; END IF;
  IF p_day IS NULL OR NOT isfinite(p_day) OR p_site IS NULL OR p_outcome IS NULL
    OR p_outcome NOT IN ('approved','returned') OR p_token IS NULL OR length(p_token)>90
    OR char_length(explanation)>1000 THEN RAISE EXCEPTION 'تحقق من بيانات المراجعة'; END IF;

  -- Serialize only this site/day. Lock the report before its lines, matching inventory save.
  PERFORM pg_advisory_xact_lock(hashtextextended('inventory:'||p_site::text||':'||(p_day-date '2000-01-01')::text,0));
  PERFORM 1 FROM public.site_daily_reports r WHERE r.site_id=p_site AND r.report_date=p_day FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'لا يوجد تقرير مرفوع لهذا الموقع واليوم'; END IF;
  PERFORM 1 FROM public.site_daily_report_lines l JOIN public.site_daily_reports r ON r.id=l.report_id
    WHERE r.site_id=p_site AND r.report_date=p_day ORDER BY l.id FOR SHARE OF l;
  IF NOT public.daily_inventory_access(true) THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO x FROM public.daily_inventory_source(p_day,p_site);
  IF NOT FOUND OR x.report_id IS NULL OR x.review_token IS DISTINCT FROM p_token THEN
    RAISE EXCEPTION 'تغيّر التقرير أو مرجعه أو قرار المراجعة. حدّث التفاصيل قبل المتابعة' USING ERRCODE='40001';
  END IF;
  IF x.state NOT IN ('pending','incomplete') THEN RAISE EXCEPTION 'صدر قرار لهذا الإصدار بالفعل'; END IF;
  IF p_outcome='approved' AND (x.state<>'pending' OR x.cost IS NULL) THEN
    RAISE EXCEPTION 'الجرد أو المرجع أو التسعير غير مكتمل';
  END IF;
  IF (p_outcome='returned' OR x.requires_reason) AND explanation IS NULL THEN
    RAISE EXCEPTION 'اكتب سبب الإعادة أو اعتماد تجاوز الفعلي لمرجع CTR';
  END IF;
  INSERT INTO public.daily_inventory_decisions(site_id,operating_day,report_id,report_version,source_version,
    review_token,outcome,reason,actor_id,amount_iqd,snapshot)
  VALUES (p_site,p_day,x.report_id,x.report_version,x.source_version,p_token,p_outcome,explanation,auth.uid(),
    CASE WHEN p_outcome='approved' THEN x.cost END,x.snapshot)
  RETURNING id INTO decision_id;
  RETURN decision_id;
END;
$$;

-- Material issues/returns are separate from workforce and remain subject to stock RLS.
CREATE FUNCTION public.daily_inventory_materials(p_day date,p_site uuid)
RETURNS TABLE(item_id uuid,item_name text,unit text,issued numeric,returned numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
  SELECT i.id,i.name,i.unit,-sum(m.qty_delta) FILTER(WHERE m.movement_type='issue'),
    sum(m.qty_delta) FILTER(WHERE m.movement_type='return')
  FROM public.stock_movements m JOIN public.warehouse_items i ON i.id=m.item_id
  WHERE m.site_id=p_site AND m.movement_date=p_day AND m.movement_type IN ('issue','return')
    AND i.kind='material' AND public.is_planning_department_member()
    AND (public.current_work_plan_permissions()->>'can_approve')::boolean
  GROUP BY i.id,i.name,i.unit ORDER BY i.name,i.id;
$$;

REVOKE ALL ON FUNCTION public.daily_inventory_board(date,boolean,text,text,text,int),
  public.daily_inventory_detail(date,uuid,boolean),public.decide_daily_inventory(date,uuid,text,text,text),
  public.daily_inventory_materials(date,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.daily_inventory_board(date,boolean,text,text,text,int),
  public.daily_inventory_detail(date,uuid,boolean),public.decide_daily_inventory(date,uuid,text,text,text),
  public.daily_inventory_materials(date,uuid) TO authenticated;
COMMIT;
