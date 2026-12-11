CREATE OR REPLACE FUNCTION public.can_manage_stock(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.has_role(_uid,'admin') OR public.has_role(_uid,'hr')
      OR public.has_role(_uid,'data_entry') OR public.has_role(_uid,'site_admin')
      OR public.has_role(_uid,'warehouse_keeper')
$$;

ALTER TABLE public.warehouse_items DROP CONSTRAINT warehouse_items_kind_check,
  ADD CONSTRAINT warehouse_items_kind_check CHECK(kind IN ('material','tool','consumable'));

ALTER TABLE public.stock_counts ADD COLUMN IF NOT EXISTS status text CHECK (status IS NULL OR status='approved');
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS unit_cost numeric;
-- Keep the internal project-cost projection on the same voucher price as the daily report.
CREATE OR REPLACE FUNCTION public.site_material_issue_costs(p_site_id uuid,p_start date,p_end date)
RETURNS TABLE(id uuid,movement_date date,item_name text,item_code text,unit text,quantity numeric,
  unit_cost numeric,cost numeric,warehouse_name text,notes text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT m.id,m.movement_date,i.name,i.code,i.unit,abs(m.qty_delta),m.unit_cost,
         round(abs(m.qty_delta)*m.unit_cost,2),w.name,m.notes
  FROM public.stock_movements m JOIN public.warehouse_items i ON i.id=m.item_id
  JOIN public.warehouses w ON w.id=m.warehouse_id
  WHERE m.site_id=p_site_id AND m.movement_type='issue' AND m.movement_date<=p_end
    AND (p_start IS NULL OR m.movement_date>=p_start)
$$;
REVOKE ALL ON FUNCTION public.site_material_issue_costs(uuid,date,date) FROM PUBLIC,anon,authenticated;

-- The original warehouse migration already indexes (warehouse_id,item_id).
CREATE INDEX IF NOT EXISTS stock_movements_employee_item_idx ON public.stock_movements(employee_id,item_id) WHERE employee_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS stock_movements_created_at_idx ON public.stock_movements(created_at DESC);

CREATE FUNCTION public.warehouse_stock_balances()
RETURNS TABLE(warehouse_id uuid,item_id uuid,qty numeric,last_movement_date timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  SELECT m.warehouse_id,m.item_id,sum(m.qty_delta),max(m.created_at)
  FROM public.stock_movements m GROUP BY m.warehouse_id,m.item_id
$$;

CREATE FUNCTION public.warehouse_tool_custody()
RETURNS TABLE(warehouse_id uuid,employee_id uuid,item_id uuid,qty numeric,last_issued_at timestamptz,full_name text,employee_no text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  SELECT m.warehouse_id,m.employee_id,m.item_id,-sum(m.qty_delta),
         max(m.created_at) FILTER (WHERE m.movement_type='tool_out'),e.full_name,e.employee_no
  FROM public.stock_movements m LEFT JOIN public.employees e ON e.id=m.employee_id
  WHERE m.employee_id IS NOT NULL AND m.movement_type IN ('tool_back','tool_out')
  GROUP BY m.warehouse_id,m.employee_id,m.item_id,e.full_name,e.employee_no HAVING sum(m.qty_delta)<0
$$;

CREATE FUNCTION public.warehouse_balance_report(_warehouse_id uuid DEFAULT NULL,_term text DEFAULT '')
RETURNS TABLE(id uuid,name text,code text,kind text,unit text,unit_cost numeric,min_qty numeric,is_active boolean,qty numeric,by_warehouse jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  SELECT i.id,i.name,i.code,i.kind,i.unit,i.unit_cost,i.min_qty,i.is_active,coalesce(sum(b.qty),0),
    coalesce(jsonb_object_agg(b.warehouse_id::text,b.qty) FILTER(WHERE b.warehouse_id IS NOT NULL),'{}'::jsonb)
  FROM public.warehouse_items i LEFT JOIN public.warehouse_stock_balances() b
    ON i.id=b.item_id AND (_warehouse_id IS NULL OR b.warehouse_id=_warehouse_id)
  WHERE _term='' OR strpos(lower(i.name),lower(_term))>0 OR strpos(lower(i.code),lower(_term))>0
  GROUP BY i.id
$$;

CREATE FUNCTION public.warehouse_metrics()
RETURNS TABLE(stock_value numeric,low_count bigint,custody_qty numeric,movement_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  WITH totals AS (SELECT item_id,sum(qty) qty FROM public.warehouse_stock_balances() GROUP BY item_id)
  SELECT coalesce(sum(coalesce(t.qty,0)*i.unit_cost),0),
         count(*) FILTER (WHERE i.is_active AND coalesce(t.qty,0)<=i.min_qty),
         (SELECT coalesce(sum(qty),0) FROM public.warehouse_tool_custody()),
         (SELECT count(*) FROM public.stock_movements WHERE created_at>=now()-interval '30 days')
  FROM public.warehouse_items i LEFT JOIN totals t ON i.id=t.item_id
$$;

CREATE FUNCTION public.warehouse_employee_search(_term text)
RETURNS TABLE(id uuid,full_name text,employee_no text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT e.id,e.full_name,e.employee_no FROM public.employees e
  WHERE public.can_manage_stock(auth.uid()) AND e.status='active' AND length(trim(_term))>=1
    AND (e.full_name ILIKE '%'||_term||'%' OR e.employee_no ILIKE '%'||_term||'%')
  ORDER BY (e.employee_no=_term) DESC,e.full_name,e.id LIMIT 50
$$;

CREATE FUNCTION public.stock_movement_fill_unit_cost()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE held numeric;
BEGIN
  -- Counts take the exclusive version of this warehouse lock. Existing per-item
  -- locks still serialize withdrawals; incoming movements also participate.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(NEW.warehouse_id::text,19));
  IF NOT EXISTS (SELECT FROM public.warehouses WHERE id=NEW.warehouse_id AND is_active) OR
     NOT EXISTS (SELECT FROM public.warehouse_items WHERE id=NEW.item_id AND is_active) THEN
    RAISE EXCEPTION 'المخزن أو الصنف مجمّد';
  END IF;
  IF NEW.unit_cost IS NULL THEN
    SELECT i.unit_cost INTO NEW.unit_cost FROM public.warehouse_items i WHERE i.id=NEW.item_id;
  END IF;
  IF NEW.movement_type IN ('tool_back','tool_out') THEN
    IF NEW.employee_id IS NULL OR
       (NEW.movement_type='tool_out' AND NEW.qty_delta>=0) OR
       (NEW.movement_type='tool_back' AND NEW.qty_delta<=0) OR
       NOT EXISTS (SELECT FROM public.warehouse_items WHERE id=NEW.item_id AND kind='tool') THEN
      RAISE EXCEPTION 'حركة العهدة غير صحيحة';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.warehouse_id::text||':'||NEW.item_id::text,0));
    IF NEW.movement_type='tool_back' THEN
      SELECT coalesce(-sum(qty_delta),0) INTO held FROM public.stock_movements
      WHERE warehouse_id=NEW.warehouse_id AND item_id=NEW.item_id AND employee_id=NEW.employee_id
        AND movement_type IN ('tool_out','tool_back');
      IF NEW.qty_delta>held THEN RAISE EXCEPTION 'الكمية تتجاوز العهدة من المخزن المحدد'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stock_movements_fill_unit_cost BEFORE INSERT ON public.stock_movements
FOR EACH ROW EXECUTE FUNCTION public.stock_movement_fill_unit_cost();

-- Legacy edit/removal paths participate in the same count lock without
-- modifying history or replacing the material-request audit trigger.
CREATE FUNCTION public.stock_movement_lock_existing()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(OLD.warehouse_id::text,19));
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.unit_cost IS DISTINCT FROM OLD.unit_cost THEN RAISE EXCEPTION 'لا يمكن تعديل كلفة الحركة المسجلة'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stock_movements_lock_existing BEFORE UPDATE OR DELETE ON public.stock_movements
FOR EACH ROW EXECUTE FUNCTION public.stock_movement_lock_existing();

CREATE FUNCTION public.post_stock_count(_warehouse_id uuid,_notes text,_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE header_id uuid; line record; balance numeric; delta numeric;
BEGIN
  IF NOT coalesce(public.can_manage_stock(auth.uid()),false) THEN RAISE EXCEPTION 'غير مصرح باعتماد الجرد'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_warehouse_id::text,19));
  IF NOT EXISTS (SELECT FROM public.warehouses WHERE id=_warehouse_id AND is_active) THEN RAISE EXCEPTION 'اختر مخزناً فعالاً'; END IF;
  IF _lines IS NULL OR jsonb_typeof(_lines)<>'array' OR jsonb_array_length(_lines)=0 THEN RAISE EXCEPTION 'بنود الجرد مطلوبة'; END IF;
  IF EXISTS (SELECT FROM jsonb_to_recordset(_lines) AS l(item_id uuid) GROUP BY item_id HAVING count(*)>1) THEN RAISE EXCEPTION 'صنف مكرر'; END IF;
  INSERT INTO public.stock_counts(warehouse_id,count_date,notes,created_by,status)
  VALUES(_warehouse_id,(now() AT TIME ZONE 'Asia/Baghdad')::date,_notes,auth.uid(),'approved') RETURNING id INTO header_id;
  FOR line IN SELECT * FROM jsonb_to_recordset(_lines) AS l(item_id uuid,actual_qty numeric) LOOP
    IF line.actual_qty IS NULL OR line.actual_qty<0 OR line.actual_qty::text IN ('NaN','Infinity') OR
       NOT EXISTS (SELECT FROM public.warehouse_items WHERE id=line.item_id AND is_active) THEN RAISE EXCEPTION 'بند جرد غير صالح'; END IF;
    SELECT coalesce(sum(qty_delta),0) INTO balance FROM public.stock_movements WHERE warehouse_id=_warehouse_id AND item_id=line.item_id;
    delta := line.actual_qty-balance;
    INSERT INTO public.stock_count_lines(count_id,item_id,system_qty,counted_qty) VALUES(header_id,line.item_id,balance,line.actual_qty);
    IF delta<>0 THEN
      INSERT INTO public.stock_movements(warehouse_id,item_id,movement_type,qty_delta,count_id,movement_date,notes,created_by)
      VALUES(_warehouse_id,line.item_id,'adjust',delta,header_id,(now() AT TIME ZONE 'Asia/Baghdad')::date,coalesce(_notes,'تسوية جرد'),auth.uid());
    END IF;
  END LOOP;
  RETURN header_id;
END $$;

REVOKE ALL ON FUNCTION public.warehouse_balance_report(uuid,text),public.warehouse_stock_balances(),public.warehouse_tool_custody(),public.warehouse_metrics(),public.warehouse_employee_search(text),public.post_stock_count(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.warehouse_balance_report(uuid,text),public.warehouse_stock_balances(),public.warehouse_tool_custody(),public.warehouse_metrics(),public.warehouse_employee_search(text),public.post_stock_count(uuid,text,jsonb) TO authenticated,service_role;
