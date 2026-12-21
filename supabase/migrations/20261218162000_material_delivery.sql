BEGIN;
-- Track only requests with new material movements. Historical closures are never reclassified.
CREATE TABLE public.material_delivery_scope(
 request_id uuid PRIMARY KEY REFERENCES public.material_requests(id), started_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.material_delivery_events(
 token uuid PRIMARY KEY, source_id uuid NOT NULL REFERENCES public.stock_movements(id),
 actor uuid NOT NULL REFERENCES auth.users(id), qty numeric(14,3) NOT NULL CHECK(qty>0),
 dispatched_id uuid UNIQUE REFERENCES public.stock_movements(id), happened_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX material_delivery_source_idx ON public.material_delivery_events(source_id);
ALTER TABLE public.material_delivery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_delivery_scope ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.material_delivery_events, public.material_delivery_scope FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.track_material_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.material_request_item_id IS NOT NULL AND NEW.material_request_id IS NOT NULL AND
   (NEW.movement_type='issue' OR (NEW.movement_type='in' AND NEW.material_request_receipt_id IS NOT NULL)) THEN
   INSERT INTO public.material_delivery_scope(request_id) VALUES(NEW.material_request_id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER material_delivery_start AFTER INSERT ON public.stock_movements
 FOR EACH ROW EXECUTE FUNCTION public.track_material_delivery();

CREATE FUNCTION public.material_delivery_lines(p_request uuid)
RETURNS TABLE(source_id uuid,label text,unit text,central numeric,transit numeric,delivered numeric,can_send boolean,can_confirm boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.id,i.item_name::text,i.unit::text,
   CASE WHEN m.movement_type='in' THEN m.qty_delta-a.sent ELSE 0 END,
   CASE WHEN m.movement_type='issue' THEN -m.qty_delta ELSE a.sent END-a.done,a.done,
   r.status NOT IN ('closed','cancelled','rejected') AND (public.is_admin(auth.uid()) OR
     public.material_request_is_company_manager(auth.uid()) OR public.has_role(auth.uid(),'warehouse_keeper')),
   r.status NOT IN ('closed','cancelled','rejected') AND r.created_by=auth.uid()
 FROM public.material_delivery_scope s JOIN public.material_requests r ON r.id=s.request_id
 JOIN public.stock_movements m ON m.material_request_id=s.request_id
 JOIN public.material_request_items i ON i.id=m.material_request_item_id AND i.request_id=r.id
 CROSS JOIN LATERAL (SELECT coalesce(sum(e.qty) FILTER(WHERE e.dispatched_id IS NOT NULL),0) sent,
  coalesce(sum(e.qty) FILTER(WHERE e.dispatched_id IS NULL),0) done FROM public.material_delivery_events e WHERE e.source_id=m.id) a
 WHERE s.request_id=p_request AND auth.uid() IS NOT NULL AND public.material_request_can_read(p_request)
 AND ((m.movement_type='issue' AND m.qty_delta<0) OR
 (m.movement_type='in' AND m.material_request_receipt_id IS NOT NULL AND m.qty_delta>0))
 ORDER BY i.item_name,m.created_at,m.id
$$;

CREATE FUNCTION public.record_material_delivery(p_request uuid,p_source uuid,p_send boolean,p_qty numeric,p_expected numeric,p_token uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.material_requests; l record; prior public.material_delivery_events; movement uuid;
BEGIN
 IF auth.uid() IS NULL OR public.material_request_can_read(p_request) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO STRICT r FROM public.material_requests WHERE id=p_request FOR UPDATE;
 SELECT * INTO STRICT l FROM public.material_delivery_lines(p_request) WHERE source_id=p_source;
 SELECT * INTO prior FROM public.material_delivery_events WHERE token=p_token;
 IF FOUND THEN
   IF prior.source_id=p_source AND prior.actor=auth.uid() AND prior.qty=p_qty AND (prior.dispatched_id IS NOT NULL)=p_send THEN RETURN; END IF;
   RAISE EXCEPTION 'مرجع العملية مستخدم';
 END IF;
 IF p_send IS NULL OR (CASE WHEN p_send THEN l.can_send ELSE l.can_confirm END) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF p_qty IS NULL OR p_qty<=0 OR p_qty<>round(p_qty,3) OR p_qty>p_expected OR
   p_expected IS DISTINCT FROM (CASE WHEN p_send THEN l.central ELSE l.transit END)
   THEN RAISE EXCEPTION 'راجع الكمية وحدّث رصيد الدفعة'; END IF;
 IF p_send THEN
   -- The original issue is unique per line. Further dispatches link through the receipt source.
   INSERT INTO public.stock_movements(warehouse_id,item_id,movement_type,qty_delta,movement_date,site_id,notes,created_by,material_request_id)
   SELECT warehouse_id,item_id,'issue',-p_qty,(now() AT TIME ZONE 'Asia/Baghdad')::date,r.site_id,
     'إرسال للموقع '||r.request_number,auth.uid(),r.id FROM public.stock_movements WHERE id=p_source RETURNING id INTO STRICT movement;
 END IF;
 INSERT INTO public.material_delivery_events(token,source_id,actor,qty,dispatched_id) VALUES(p_token,p_source,auth.uid(),p_qty,movement);
END $$;

CREATE FUNCTION public.require_material_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='closed' AND OLD.status<>'closed' AND EXISTS(SELECT FROM public.material_delivery_scope WHERE request_id=NEW.id)
 AND (public.material_request_can_read(NEW.id) IS NOT TRUE OR NOT coalesce((SELECT bool_and(central=0 AND transit=0)
 FROM public.material_delivery_lines(NEW.id)),false)) THEN RAISE EXCEPTION 'يلزم تأكيد مقدم الطلب وصول جميع الدفعات قبل الإغلاق'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_material_delivery BEFORE UPDATE OF status ON public.material_requests FOR EACH ROW EXECUTE FUNCTION public.require_material_delivery();
REVOKE ALL ON FUNCTION public.track_material_delivery(),public.require_material_delivery(),public.material_delivery_lines(uuid),
 public.record_material_delivery(uuid,uuid,boolean,numeric,numeric,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.material_delivery_lines(uuid),public.record_material_delivery(uuid,uuid,boolean,numeric,numeric,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
