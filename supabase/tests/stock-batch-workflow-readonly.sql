-- SELECT-only Lovable preflight v2 for 20261213130000_stock_batch_workflow_fix.sql.
-- READY: known baseline (including Drizzle 0012), apply only the matching v2 migration.
-- HARDENED: exclusion approval is attributed to the authenticated user.
-- APPLIED: both updated functions already installed; no action needed.
-- REVIEW: missing/changed prerequisite, mixed versions, or custom function definitions.
-- Do not run the write migration on a REVIEW result.
WITH checks AS (
  SELECT (pg_catalog.to_regclass('public.material_requests') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_events') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_procurement_batches') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_procurement_batch_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_receipts') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_receipt_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.warehouses') IS NOT NULL AND
  pg_catalog.to_regclass('public.warehouse_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.stock_movements') IS NOT NULL) AS required_tables,
    (COALESCE((SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r',''))
   FROM pg_catalog.pg_proc p WHERE p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[] AND p.oid=pg_catalog.to_regprocedure('public.material_request_guard_status()'))='eaf51068de3db242227d002b2d4c3039',false) AND EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid=pg_catalog.to_regclass('public.material_requests')
      AND t.tgname='material_request_status_guard'
      AND t.tgfoid=pg_catalog.to_regprocedure('public.material_request_guard_status()')
      AND t.tgenabled IN ('O','A')
      AND pg_catalog.strpos(pg_catalog.pg_get_triggerdef(t.oid),'BEFORE UPDATE OF status') > 0
  )) AS active_status_guard,
    (SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r',''))
   FROM pg_catalog.pg_proc p WHERE p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[] AND p.oid=pg_catalog.to_regprocedure('public.material_request_send_purchase_batch(uuid)')) AS send_hash,
    (SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r',''))
   FROM pg_catalog.pg_proc p WHERE p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[] AND p.oid=pg_catalog.to_regprocedure('public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)')) AS receive_hash
)
SELECT CASE
    WHEN NOT (required_tables AND active_status_guard) THEN 'REVIEW'
    WHEN send_hash='a33329cfc7e297b8c7c2cbaac00833c4' AND receive_hash IN
      ('9f122e14058a684a3eee603b41699b41','8430270ecd56098f2d932d01544465b6') THEN 'READY'
    WHEN send_hash='087269fd04f067e354e8133f4676e83b' AND receive_hash IN
      ('85558da8099a3590df12a74d947951e2','fc6925fe8a4b71b46338db318ece1a6a') THEN 'APPLIED'
    ELSE 'REVIEW'
  END AS stock_batch_workflow,
  required_tables, active_status_guard,
  CASE WHEN send_hash IS NULL THEN 'MISSING'
       WHEN send_hash='a33329cfc7e297b8c7c2cbaac00833c4' THEN 'BASELINE'
       WHEN send_hash='087269fd04f067e354e8133f4676e83b' THEN 'FIXED'
       ELSE 'DIFFERENT' END AS send_rpc,
  CASE WHEN receive_hash IS NULL THEN 'MISSING'
       WHEN receive_hash='9f122e14058a684a3eee603b41699b41' THEN 'BASELINE'
       WHEN receive_hash='85558da8099a3590df12a74d947951e2' THEN 'FIXED'
       WHEN receive_hash='8430270ecd56098f2d932d01544465b6' THEN 'BASELINE_HARDENED'
       WHEN receive_hash='fc6925fe8a4b71b46338db318ece1a6a' THEN 'FIXED_HARDENED'
       ELSE 'DIFFERENT' END AS receive_rpc,
  send_hash, receive_hash
FROM checks;
