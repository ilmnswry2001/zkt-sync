BEGIN;
ALTER TABLE public.site_daily_report_lines
  ADD COLUMN site_count integer,
  ADD COLUMN workshop_count integer,
  ADD COLUMN workforce_notes text CHECK (char_length(workforce_notes) <= 500),
  ADD CONSTRAINT site_daily_workforce_split CHECK (
    (site_count IS NULL AND workshop_count IS NULL)
    OR (kind = 'worker_specialty' AND site_count IS NOT NULL AND workshop_count IS NOT NULL
      AND site_count >= 0 AND workshop_count >= 0
      AND total_count::bigint = site_count::bigint + workshop_count)
  );

CREATE FUNCTION public.save_site_daily_inventory(
  p_site uuid, p_date date, p_notes text, p_expected_updated_at timestamptz, p_lines jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE v_saved_report_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_date IS NULL OR NOT isfinite(p_date) OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_lines) > 2000 THEN
    RAISE EXCEPTION 'تحقق من تاريخ التقرير وبنوده';
  END IF;

  IF p_expected_updated_at IS NULL THEN
    INSERT INTO public.site_daily_reports(site_id, report_date, notes, created_by)
    VALUES(p_site, p_date, nullif(btrim(p_notes), ''), auth.uid())
    ON CONFLICT (site_id, report_date) DO NOTHING RETURNING id INTO v_saved_report_id;
  ELSE
    UPDATE public.site_daily_reports
    SET notes = nullif(btrim(p_notes), '')
    WHERE site_id=p_site AND report_date=p_date AND updated_at=p_expected_updated_at
    RETURNING id INTO v_saved_report_id;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'عُدّل التقرير من جلسة أخرى، حدّث الصفحة قبل الحفظ' USING ERRCODE = '40001'; END IF;

  INSERT INTO public.site_daily_report_lines AS line
    (report_id, kind, catalog_item_id, item_name, total_count, working_count, idle_count, site_count, workshop_count, workforce_notes)
  SELECT v_saved_report_id, x.kind, x.catalog_item_id, x.item_name,
    CASE WHEN x.site_count IS NOT NULL AND x.workshop_count IS NOT NULL THEN x.site_count + x.workshop_count ELSE x.total_count END,
    x.working_count, x.idle_count, x.site_count, x.workshop_count, nullif(btrim(x.workforce_notes), '')
  FROM jsonb_to_recordset(p_lines) AS x(
    kind text, catalog_item_id uuid, item_name text, total_count integer, working_count integer, idle_count integer,
    site_count integer, workshop_count integer, workforce_notes text
  )
  ON CONFLICT (report_id, kind, item_name) DO UPDATE SET
    total_count = excluded.total_count, working_count = excluded.working_count, idle_count = excluded.idle_count,
    site_count = excluded.site_count, workshop_count = excluded.workshop_count, workforce_notes = excluded.workforce_notes,
    catalog_item_id = coalesce(excluded.catalog_item_id, line.catalog_item_id)
  WHERE line.site_count IS NULL OR excluded.site_count IS NOT NULL;
  RETURN v_saved_report_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_site_daily_inventory(uuid,date,text,timestamptz,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_daily_inventory(uuid,date,text,timestamptz,jsonb) TO authenticated;

-- The biometric publisher historically replaces all worker rows. Refuse to erase a saved split;
-- the header upsert in the publisher serializes this check with the manual inventory save.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.approve_site_report_from_biometrics(uuid,date)'::regprocedure);
  marker text := 'DELETE FROM public.site_daily_report_lines WHERE report_id=v_report_id AND kind=''worker_specialty'';';
BEGIN
  IF strpos(definition, marker) = 0 THEN
    RAISE EXCEPTION 'Biometric publisher definition must be reviewed before applying workforce split';
  END IF;
  EXECUTE replace(definition, marker, $guard$
    IF EXISTS (SELECT 1 FROM public.site_daily_report_lines WHERE report_id=v_report_id AND site_count IS NOT NULL) THEN
      RAISE EXCEPTION 'للتقرير جرد مفصّل محفوظ؛ اعتماد البصمة لن يستبدل أعداد الموقع والورشة';
    END IF;
  $guard$ || marker);
END;
$migration$;
COMMIT;
