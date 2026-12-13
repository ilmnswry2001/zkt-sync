BEGIN;
DO $check$ BEGIN
IF NOT (
WITH deps AS (
  SELECT to_regprocedure('public.is_erp_owner()') IS NOT NULL
    AND to_regprocedure('public.is_planning_department_member()') IS NOT NULL
    AND to_regprocedure('public.read_project_ctr_comparison(uuid,date)') IS NOT NULL
    AND to_regclass('public.project_ctr_quantities') IS NOT NULL
    AND EXISTS (SELECT FROM pg_catalog.pg_proc p
      WHERE p.oid=to_regprocedure('public.save_project_ctr_quantity(uuid,uuid,date,date,boolean,integer)')
        AND md5(replace(p.prosrc,chr(13),''))='5c72a72275d3a05690f7366a96d1d2a1'
        AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']::text[]) AS ready
)
SELECT ready FROM deps) THEN RAISE EXCEPTION 'Check CTR and owner prerequisites'; END IF;
END; $check$;

-- Each row uses the same site/specialty lock and validation as the period editor.
CREATE FUNCTION public.save_ctr_day_quantities(p_site uuid, p_day date, p_changes jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $batch$
DECLARE
  item record;
  previous integer;
  saved integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.is_erp_owner() OR public.is_planning_department_member(), false)
    THEN RAISE insufficient_privilege; END IF;
  IF p_site IS NULL OR p_day IS NULL OR NOT isfinite(p_day)
     OR jsonb_typeof(p_changes) IS DISTINCT FROM 'array' OR jsonb_array_length(p_changes) = 0
    THEN RAISE EXCEPTION 'تحقق من المشروع وتاريخ التشغيل والكميات'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_changes) x
    WHERE jsonb_typeof(x->'quantity') IS DISTINCT FROM 'number'
       OR NOT (x ? 'expected') OR jsonb_typeof(x->'expected') NOT IN ('number','null')
       OR x->>'specialty_id' IS NULL
  ) OR EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_changes) AS r(specialty_id uuid)
    GROUP BY specialty_id HAVING count(*) > 1
  ) THEN RAISE EXCEPTION 'تحقق من الكميات وعدم تكرار التخصص'; END IF;

  FOR item IN
    SELECT * FROM jsonb_to_recordset(p_changes) AS r(specialty_id uuid, quantity integer, expected integer)
    ORDER BY specialty_id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'project_ctr_quantities:' || p_site::text || ':' || item.specialty_id::text, 0
    ));
    SELECT q.quantity INTO previous FROM public.project_ctr_quantities q
    WHERE q.site_id=p_site AND q.catalog_item_id=item.specialty_id AND p_day BETWEEN q.starts_on AND q.ends_on
    ORDER BY q.is_override DESC LIMIT 1;
    IF previous IS DISTINCT FROM item.expected THEN
      RAISE EXCEPTION 'تغيّرت كميات CTR أثناء التحرير. حدّث المقارنة وراجع القيم قبل الحفظ.';
    END IF;
    IF previous IS DISTINCT FROM item.quantity THEN
      PERFORM public.save_project_ctr_quantity(p_site,item.specialty_id,p_day,p_day,true,item.quantity);
      saved := saved + 1;
    END IF;
  END LOOP;
  RETURN saved;
END;
$batch$;
REVOKE ALL ON FUNCTION public.save_ctr_day_quantities(uuid,date,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_ctr_day_quantities(uuid,date,jsonb) TO authenticated;
COMMIT;
