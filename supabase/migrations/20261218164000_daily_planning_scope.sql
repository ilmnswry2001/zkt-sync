BEGIN;
-- Change only the issued-plan day predicate. Keep all decision snapshots intact.
DO $$
DECLARE body text; ddl text;
BEGIN
 SELECT prosrc,pg_get_functiondef(oid) INTO STRICT body,ddl FROM pg_proc
 WHERE oid='public.daily_inventory_source(date,uuid)'::regprocedure;
 IF strpos(body,'WHERE p.request_date<=p_day AND p.status=''finalized''')>0 THEN
   EXECUTE replace(ddl,'WHERE p.request_date<=p_day AND p.status=''finalized''','WHERE p.request_date=p_day AND p.status=''finalized''');
 ELSIF strpos(body,'WHERE p.request_date=p_day AND p.status=''finalized''')=0 THEN
   RAISE EXCEPTION 'Review daily_inventory_source version';
 END IF;
END $$;

-- Forecast only future CTR worker quantities. Do not combine this with booked costs.
CREATE FUNCTION public.inventory_cost_context(p_site uuid,p_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; finish date; first_day date;
BEGIN
 IF auth.uid() IS NULL OR public.daily_inventory_access(true) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF p_day IS NULL OR NOT isfinite(p_day) THEN RAISE EXCEPTION 'تاريخ غير صالح'; END IF;
 SELECT end_date,greatest(start_date,p_day+1,(now() AT TIME ZONE 'Asia/Baghdad')::date+1)
 INTO STRICT finish,first_day FROM public.sites WHERE id=p_site;
 IF finish IS NOT NULL AND (NOT isfinite(finish) OR finish-first_day>3660) THEN RAISE EXCEPTION 'راجع مدة المشروع'; END IF;
 WITH days AS (SELECT first_day+n AS day FROM generate_series(0,finish-first_day) n),
 refs AS (
   SELECT DISTINCT ON (d.day,q.catalog_item_id) d.day,q.catalog_item_id,q.quantity,
     count(*) OVER(PARTITION BY d.day,q.catalog_item_id,q.is_override) matches
   FROM days d JOIN public.project_ctr_quantities q ON q.site_id=p_site AND d.day BETWEEN q.starts_on AND q.ends_on
   ORDER BY d.day,q.catalog_item_id,q.is_override DESC,q.starts_on DESC
 ), priced AS (
   SELECT d.day,r.catalog_item_id,r.quantity,CASE WHEN r.matches=1 AND w.n=1 THEN w.price END price
   FROM days d LEFT JOIN refs r ON r.day=d.day
   LEFT JOIN public.report_catalog_items c ON c.id=r.catalog_item_id AND c.kind='worker_specialty'
   LEFT JOIN LATERAL (
     SELECT count(*) n,max(v.daily_rate) FILTER(WHERE v.currency='IQD' AND v.daily_rate>0 AND v.daily_rate<'Infinity'::numeric
       AND (EXISTS (SELECT FROM public.wage_approval_versions a WHERE a.rate_id=v.id AND a.approved_data=to_jsonb(v) AND a.effective_date<=d.day)
         OR EXISTS (SELECT FROM public.erp_quality_changes a WHERE a.entity_kind='wage_rate' AND a.entity_id=v.id
           AND a.specialty_id=c.id AND a.effective_date<=d.day AND (a.current_value->>'daily')::numeric=v.daily_rate))) price
     FROM public.wage_rates v WHERE btrim(v.title)=c.name
   ) w ON true
 )
 SELECT jsonb_build_object('start',first_day,'finish',finish,
   'missing_days',count(*) FILTER(WHERE catalog_item_id IS NULL),
   'missing_prices',count(*) FILTER(WHERE catalog_item_id IS NOT NULL AND price IS NULL),
   'remaining',CASE WHEN finish IS NULL THEN NULL WHEN finish<first_day THEN 0
     WHEN bool_and(price IS NOT NULL AND quantity IS NOT NULL) THEN sum(quantity*price) END,
   'approved',(SELECT x.amount_iqd FROM public.daily_inventory_decisions x WHERE x.site_id=p_site
     AND x.operating_day=p_day AND x.outcome='approved' ORDER BY x.id DESC LIMIT 1))
 INTO result FROM priced;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.inventory_cost_context(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.inventory_cost_context(uuid,date) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
