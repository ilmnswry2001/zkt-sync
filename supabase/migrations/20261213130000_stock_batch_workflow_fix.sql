-- Material purchases: receive a sent batch before all other purchases finish.
-- Prerequisite: 20261012100000_material_requests.sql and its warehouse schema.
-- Run stock-batch-workflow-readonly.sql before and after. No row data is migrated.
BEGIN;

-- Do not replace unidentified local/custom database functions.
DO $stock_batch_guard$
DECLARE
  send_hash text := (SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r',''))
   FROM pg_catalog.pg_proc p WHERE p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[] AND p.oid=pg_catalog.to_regprocedure('public.material_request_send_purchase_batch(uuid)'));
  receive_hash text := (SELECT pg_catalog.md5(pg_catalog.replace(p.prosrc,E'\r',''))
   FROM pg_catalog.pg_proc p WHERE p.prosecdef AND p.proconfig @> ARRAY['search_path=public']::text[] AND p.oid=pg_catalog.to_regprocedure('public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)'));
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
  IF NOT COALESCE(
    (send_hash='a33329cfc7e297b8c7c2cbaac00833c4' AND receive_hash='9f122e14058a684a3eee603b41699b41') OR
    (send_hash='087269fd04f067e354e8133f4676e83b' AND receive_hash='85558da8099a3590df12a74d947951e2'),
    false
  ) THEN
    RAISE EXCEPTION 'Stock batch RPC definitions differ; review before replacing';
  END IF;
END
$stock_batch_guard$;

CREATE OR REPLACE FUNCTION public.material_request_send_purchase_batch(_batch_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_batch public.material_procurement_batches%ROWTYPE;
  v_request public.material_requests%ROWTYPE;
  v_complete boolean;
  v_request_status text;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.material_request_is_company_manager(auth.uid())
      OR public.has_role(auth.uid(),'procurement_officer')) THEN RAISE EXCEPTION 'هذا الإجراء لمسؤول المشتريات'; END IF;
  SELECT * INTO v_batch FROM public.material_procurement_batches WHERE id = _batch_id FOR UPDATE;
  IF NOT FOUND OR v_batch.status <> 'draft' THEN RAISE EXCEPTION 'دفعة الشراء أرسلت سابقاً أو غير موجودة'; END IF;
  SELECT * INTO v_request FROM public.material_requests WHERE id=v_batch.request_id FOR UPDATE;
  IF v_request.status NOT IN ('pending_procurement','purchasing','partially_received') THEN
    RAISE EXCEPTION 'الطلب مغلق أو لم يعد في مرحلة المشتريات';
  END IF;
  -- Status updates still run through the existing request guard.
  PERFORM set_config('app.material_requests_rpc','on',true);
  UPDATE public.material_procurement_batches SET status='sent_to_warehouse',sent_at=now() WHERE id=_batch_id;
  SELECT NOT EXISTS (
    SELECT 1 FROM public.material_request_items item
    WHERE item.request_id=v_batch.request_id AND NOT item.is_removed AND item.purchase_qty>0
      AND item.purchased_qty < item.purchase_qty AND item.not_purchased_reason IS NULL
  ) AND NOT EXISTS (
    SELECT 1 FROM public.material_procurement_batches pending_batch
    WHERE pending_batch.request_id=v_batch.request_id AND pending_batch.status='draft'
  ) INTO v_complete;
  IF v_complete AND (SELECT status FROM public.material_requests WHERE id=v_batch.request_id)='purchasing' THEN
    UPDATE public.material_requests SET status='pending_receipt',updated_at=now()
      WHERE id=v_batch.request_id AND status='purchasing';
    v_request_status := 'pending_receipt';
  ELSE
    SELECT status INTO v_request_status FROM public.material_requests WHERE id=v_batch.request_id;
  END IF;
  INSERT INTO public.material_request_events(request_id,action,actor_id,new_value)
  VALUES (v_batch.request_id,'purchase_batch_sent_to_warehouse',auth.uid(),jsonb_build_object('batch_id',_batch_id));
  RETURN jsonb_build_object('batch_id',_batch_id,'request_status',v_request_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.material_request_receive_batch(
  _batch_id uuid, _warehouse_id uuid, _idempotency_key uuid, _notes text, _items jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_batch public.material_procurement_batches%ROWTYPE;
  v_request public.material_requests%ROWTYPE;
  v_receipt_id uuid;
  v_line jsonb;
  v_batch_item public.material_procurement_batch_items%ROWTYPE;
  v_request_item public.material_request_items%ROWTYPE;
  v_qty numeric;
  v_remaining numeric;
  v_stock_item_id uuid;
  v_received_total numeric;
  v_all_complete boolean;
  v_any_received boolean;
  v_approval uuid;
  v_exclusion_reason text;
  v_existing_batch_id uuid;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.material_request_is_company_manager(auth.uid())
      OR public.has_role(auth.uid(),'warehouse_keeper')) THEN RAISE EXCEPTION 'هذا الإجراء لمسؤول المخازن'; END IF;
  SELECT id,batch_id INTO v_receipt_id,v_existing_batch_id
    FROM public.material_request_receipts WHERE idempotency_key=_idempotency_key;
  IF v_receipt_id IS NOT NULL THEN
    IF v_existing_batch_id<>_batch_id THEN RAISE EXCEPTION 'مفتاح الاستلام مستخدم لدفعة أخرى'; END IF;
    RETURN jsonb_build_object('id',v_receipt_id,'duplicate',true);
  END IF;
  IF jsonb_array_length(coalesce(_items,'[]'::jsonb)) = 0 THEN RAISE EXCEPTION 'أدخل بنود الاستلام'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=_warehouse_id AND is_main AND is_active) THEN
    RAISE EXCEPTION 'اختر المخزن الرئيسي النشط للاستلام';
  END IF;
  SELECT * INTO v_batch FROM public.material_procurement_batches WHERE id=_batch_id FOR UPDATE;
  IF NOT FOUND OR v_batch.status <> 'sent_to_warehouse' THEN RAISE EXCEPTION 'دفعة الشراء غير جاهزة للاستلام'; END IF;
  SELECT * INTO v_request FROM public.material_requests WHERE id=v_batch.request_id FOR UPDATE;
  IF v_request.status NOT IN ('purchasing','pending_receipt','partially_received') THEN
    RAISE EXCEPTION 'الطلب مغلق أو ليس في مرحلة الاستلام';
  END IF;
  PERFORM set_config('app.material_requests_rpc','on',true);
  INSERT INTO public.material_request_receipts(idempotency_key,request_id,batch_id,warehouse_id,received_by,notes)
  VALUES (_idempotency_key,v_request.id,_batch_id,_warehouse_id,auth.uid(),nullif(trim(coalesce(_notes,'')),''))
  ON CONFLICT (idempotency_key) DO NOTHING RETURNING id INTO v_receipt_id;
  IF v_receipt_id IS NULL THEN
    SELECT id INTO v_receipt_id FROM public.material_request_receipts WHERE idempotency_key=_idempotency_key;
    RETURN jsonb_build_object('id',v_receipt_id,'duplicate',true);
  END IF;
  FOR v_line IN SELECT value FROM jsonb_array_elements(coalesce(_items,'[]'::jsonb)) LOOP
    SELECT * INTO v_batch_item FROM public.material_procurement_batch_items
      WHERE id=(v_line->>'batch_item_id')::uuid AND batch_id=_batch_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'بند دفعة غير صالح'; END IF;
    SELECT * INTO v_request_item FROM public.material_request_items WHERE id=v_batch_item.request_item_id FOR UPDATE;
    v_qty := coalesce((v_line->>'received_qty')::numeric,0);
    SELECT coalesce(sum(received_qty),0) INTO v_received_total
      FROM public.material_request_receipt_items WHERE batch_item_id=v_batch_item.id;
    v_remaining := v_batch_item.purchased_qty-v_received_total;
    IF v_qty < 0 OR v_qty > v_remaining THEN RAISE EXCEPTION 'الكمية المستلمة تتجاوز غير المستلم من هذه الدفعة'; END IF;
    IF coalesce((v_line->>'did_not_arrive')::boolean,false) AND v_qty > 0 THEN
      RAISE EXCEPTION 'لا يمكن تسجيل كمية مستلمة وبند لم يصل في الوقت نفسه';
    END IF;
    v_exclusion_reason := nullif(trim(coalesce(v_line->>'exclusion_reason','')),'');
    v_approval := nullif(v_line->>'approved_by','')::uuid;
    IF v_exclusion_reason IS NOT NULL AND (length(v_exclusion_reason)<3 OR v_approval IS NULL OR NOT (
      public.is_admin(v_approval) OR public.has_form_role(v_approval,'ceo') OR public.has_role(v_approval,'planning_officer')
    )) THEN RAISE EXCEPTION 'الاستبعاد يحتاج سبباً وموافقة التخطيط أو مدير الشركة أو الأدمن'; END IF;
    v_stock_item_id := coalesce(nullif(v_line->>'warehouse_item_id','')::uuid,v_request_item.warehouse_item_id);
    IF v_qty > 0 AND v_stock_item_id IS NULL THEN
      IF length(trim(coalesce(v_line->>'new_item_name',''))) < 2 THEN RAISE EXCEPTION 'اختر مادة مخزنية أو أدخل اسم المادة الجديدة'; END IF;
      INSERT INTO public.warehouse_items(name,kind,unit)
      VALUES (trim(v_line->>'new_item_name'),CASE WHEN v_request.request_type='equipment' THEN 'tool' ELSE 'material' END,
        coalesce(nullif(trim(v_line->>'new_item_unit'),''),v_request_item.unit))
      RETURNING id INTO v_stock_item_id;
    END IF;
    IF v_stock_item_id IS NOT NULL AND v_qty > 0 AND
      (SELECT kind FROM public.warehouse_items WHERE id=v_stock_item_id) <> (CASE WHEN v_request.request_type='equipment' THEN 'tool' ELSE 'material' END) THEN
      RAISE EXCEPTION 'نوع المادة المخزنية لا يطابق نوع الطلب';
    END IF;
    INSERT INTO public.material_request_receipt_items(receipt_id,request_item_id,batch_item_id,warehouse_item_id,
      received_qty,serial_notes,did_not_arrive,shortage_reason,exclusion_reason,exclusion_approved_by)
    VALUES (v_receipt_id,v_request_item.id,v_batch_item.id,v_stock_item_id,v_qty,
      nullif(trim(coalesce(v_line->>'serial_notes','')),''),
      coalesce((v_line->>'did_not_arrive')::boolean,false),nullif(trim(coalesce(v_line->>'shortage_reason','')),''),
      v_exclusion_reason,v_approval);
    IF v_qty > 0 THEN
      INSERT INTO public.stock_movements(warehouse_id,item_id,movement_type,qty_delta,movement_date,notes,created_by,
        material_request_id,material_request_item_id,material_request_receipt_id)
      VALUES (_warehouse_id,v_stock_item_id,'in',v_qty,CURRENT_DATE,
        'استلام '||v_receipt_id::text||' لطلب '||v_request.request_number,auth.uid(),v_request.id,v_request_item.id,v_receipt_id);
      UPDATE public.material_request_items SET warehouse_item_id=v_stock_item_id,received_qty=received_qty+v_qty,
        status=CASE WHEN issue_qty+received_qty+v_qty >= coalesce(planning_approved_qty,requested_qty) THEN 'received_full' ELSE 'received_partial' END,
        updated_at=now() WHERE id=v_request_item.id;
    ELSIF coalesce((v_line->>'did_not_arrive')::boolean,false) THEN
      UPDATE public.material_request_items SET status='not_arrived',updated_at=now()
        WHERE id=v_request_item.id AND received_qty=0 AND issue_qty=0;
    END IF;
    IF v_exclusion_reason IS NOT NULL THEN
      UPDATE public.material_request_items SET status='excluded',not_purchased_reason=v_exclusion_reason,updated_at=now()
        WHERE id=v_request_item.id;
    END IF;
  END LOOP;
  SELECT bool_and(item.status='excluded' OR
      (item.issue_qty+item.received_qty >= coalesce(item.planning_approved_qty,item.requested_qty)) OR
      (item.not_purchased_reason IS NOT NULL AND item.received_qty >= item.purchased_qty)),
    bool_or(item.issue_qty+item.received_qty>0)
    INTO v_all_complete,v_any_received
    FROM public.material_request_items item WHERE item.request_id=v_request.id AND NOT item.is_removed;
  UPDATE public.material_requests SET status=CASE WHEN coalesce(v_all_complete,false) THEN 'received'
    WHEN coalesce(v_any_received,false) THEN 'partially_received' ELSE status END,updated_at=now()
  WHERE id=v_request.id;
  INSERT INTO public.material_request_events(request_id,action,actor_id,note,new_value)
  VALUES (v_request.id,'receipt_confirmed',auth.uid(),nullif(trim(coalesce(_notes,'')),''),
    jsonb_build_object('receipt_id',v_receipt_id,'batch_id',_batch_id));
  RETURN jsonb_build_object('id',v_receipt_id,'duplicate',false);
END;
$$;

COMMIT;
