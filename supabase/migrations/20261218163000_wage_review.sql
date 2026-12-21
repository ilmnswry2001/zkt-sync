BEGIN;
-- Preserve existing rates. Only new explicit approvals create a version.
CREATE TABLE public.wage_approval_versions(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, rate_id uuid NOT NULL,
 actor uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 effective_date date NOT NULL, previous_data jsonb, approved_data jsonb NOT NULL);
CREATE INDEX wage_approval_rate ON public.wage_approval_versions(rate_id,id DESC);
ALTER TABLE public.wage_approval_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wage_approval_versions FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.capture_wage_approval() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND current_setting('erp.wage_review',true)=NEW.id::text THEN
   INSERT INTO public.wage_approval_versions(rate_id,actor,effective_date,previous_data,approved_data)
   VALUES(NEW.id,auth.uid(),(now() AT TIME ZONE 'Asia/Baghdad')::date,to_jsonb(OLD),to_jsonb(NEW));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER wage_approval_capture AFTER INSERT OR UPDATE ON public.wage_rates
 FOR EACH ROW EXECUTE FUNCTION public.capture_wage_approval();

CREATE FUNCTION public.approve_wage_rate(p_id uuid,p_version timestamptz,p_day date,p_values jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE w public.wage_rates; saved uuid; target uuid:=coalesce(p_id,gen_random_uuid());
BEGIN
 IF auth.uid() IS NULL THEN RAISE insufficient_privilege; END IF;
 IF p_day IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Baghdad')::date THEN RAISE EXCEPTION 'اعتماد الأجر يسري من اليوم فقط'; END IF;
 w:=jsonb_populate_record(NULL::public.wage_rates,p_values);
 IF coalesce(btrim(w.title),'')='' OR w.currency IS NULL OR w.currency NOT IN ('IQD','USD')
    OR NOT coalesce(w.daily_rate>=0 AND w.monthly_rate>=0 AND w.overtime_hour_rate>=0
      AND greatest(w.daily_rate,w.monthly_rate,w.overtime_hour_rate)<'Infinity'::numeric,false)
    THEN RAISE EXCEPTION 'تحقق من بيانات الأجر'; END IF;
 PERFORM set_config('erp.wage_review',target::text,true);
 IF p_id IS NULL AND p_version IS NULL THEN
   INSERT INTO public.wage_rates(id,title,daily_rate,monthly_rate,overtime_hour_rate,currency,notes)
   VALUES(target,btrim(w.title),w.daily_rate,w.monthly_rate,w.overtime_hour_rate,w.currency,w.notes) RETURNING id INTO saved;
 ELSE
   UPDATE public.wage_rates SET title=btrim(w.title),daily_rate=w.daily_rate,monthly_rate=w.monthly_rate,
     overtime_hour_rate=w.overtime_hour_rate,currency=w.currency,notes=w.notes,updated_at=clock_timestamp()
   WHERE id=p_id AND updated_at=p_version RETURNING id INTO saved;
 END IF;
 IF saved IS NULL THEN RAISE EXCEPTION 'تغيّر الأجر أو لا تملك صلاحية اعتماده' USING ERRCODE='40001'; END IF;
 PERFORM set_config('erp.wage_review','',true);
 RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.capture_wage_approval(),public.approve_wage_rate(uuid,timestamptz,date,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.approve_wage_rate(uuid,timestamptz,date,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
