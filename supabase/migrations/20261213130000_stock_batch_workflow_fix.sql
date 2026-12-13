-- Material purchases v2: send the final batch and receive sent batches during purchasing.
-- Run only on READY from the v2 preflight. Stop on REVIEW, skip on APPLIED.
-- Prerequisite: 20261012100000_material_requests.sql and its warehouse schema.
-- Run stock-batch-workflow-readonly.sql before and after. No row data is migrated.
BEGIN;

-- Do not replace unidentified local/custom database functions.
DO $stock_batch_guard$
DECLARE
  send_oid oid := pg_catalog.to_regprocedure('public.material_request_send_purchase_batch(uuid)');
  receive_oid oid := pg_catalog.to_regprocedure('public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)');
  send_hash text;
  receive_hash text;
  send_definition text;
  receive_definition text;
  expected_receive_hash text;
  fixed_send CONSTANT text := '087269fd04f067e354e8133f4676e83b';
  original_receive CONSTANT text := '9f122e14058a684a3eee603b41699b41';
  hardened_receive CONSTANT text := '8430270ecd56098f2d932d01544465b6';
  fixed_receive CONSTANT text := '85558da8099a3590df12a74d947951e2';
  fixed_hardened_receive CONSTANT text := 'fc6925fe8a4b71b46338db318ece1a6a';
BEGIN
  IF NOT (pg_catalog.to_regclass('public.material_requests') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_events') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_procurement_batches') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_procurement_batch_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_receipts') IS NOT NULL AND
  pg_catalog.to_regclass('public.material_request_receipt_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.warehouses') IS NOT NULL AND
  pg_catalog.to_regclass('public.warehouse_items') IS NOT NULL AND
  pg_catalog.to_regclass('public.stock_movements') IS NOT NULL) OR NOT (COALESCE((SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r',''))
   FROM pg_catalog.pg_proc p WHERE p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[] AND p.oid=pg_catalog.to_regprocedure('public.material_request_guard_status()'))='eaf51068de3db242227d002b2d4c3039',false) AND EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid=pg_catalog.to_regclass('public.material_requests')
      AND t.tgname='material_request_status_guard'
      AND t.tgfoid=pg_catalog.to_regprocedure('public.material_request_guard_status()')
      AND t.tgenabled IN ('O','A')
      AND pg_catalog.strpos(pg_catalog.pg_get_triggerdef(t.oid),'BEFORE UPDATE OF status') > 0
  )) THEN
    RAISE EXCEPTION 'Stock batch workflow prerequisites missing or changed; run stock-batch-workflow-readonly.sql';
  END IF;
  SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r','')), pg_catalog.pg_get_functiondef(p.oid)
    INTO send_hash, send_definition
    FROM pg_catalog.pg_proc p WHERE p.oid=send_oid AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[];
  SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r','')), pg_catalog.pg_get_functiondef(p.oid)
    INTO receive_hash, receive_definition
    FROM pg_catalog.pg_proc p WHERE p.oid=receive_oid AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[];

  IF send_hash=fixed_send AND receive_hash IN (fixed_receive, fixed_hardened_receive) THEN
    RETURN;
  END IF;
  IF send_hash IS DISTINCT FROM 'a33329cfc7e297b8c7c2cbaac00833c4' OR
     receive_hash IS NULL OR receive_hash NOT IN (original_receive, hardened_receive) THEN
    RAISE EXCEPTION 'Stock batch RPC definitions differ; review before replacing'
      USING HINT = 'Run stock-batch-workflow-readonly.sql (v2) and check send_hash and receive_hash.';
  END IF;

  -- Patch only the two workflow statements. Preserve the approval identity rule
  -- installed by drizzle/migrations/0012_security_self_dealing_identity_hardening.sql.
  expected_receive_hash := CASE WHEN receive_hash=hardened_receive
    THEN fixed_hardened_receive ELSE fixed_receive END;
  EXECUTE pg_catalog.replace(send_definition,
    $old$  UPDATE public.material_procurement_batches SET status='sent_to_warehouse'$old$,
    $new$  -- Status updates still run through the existing request guard.
  PERFORM set_config('app.material_requests_rpc','on',true);
  UPDATE public.material_procurement_batches SET status='sent_to_warehouse'$new$);
  EXECUTE pg_catalog.replace(receive_definition,
    $old$IF v_request.status NOT IN ('pending_receipt','partially_received') THEN$old$,
    $new$IF v_request.status NOT IN ('purchasing','pending_receipt','partially_received') THEN$new$);

  -- Both updated bodies must match the expected pair or the transaction rolls back.
  IF (SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r','')) FROM pg_catalog.pg_proc p
      WHERE p.oid=send_oid) IS DISTINCT FROM fixed_send OR
     (SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r','')) FROM pg_catalog.pg_proc p
      WHERE p.oid=receive_oid) IS DISTINCT FROM expected_receive_hash THEN
    RAISE EXCEPTION 'Stock batch workflow verification failed; rolling back both changes';
  END IF;
END
$stock_batch_guard$;

COMMIT;
