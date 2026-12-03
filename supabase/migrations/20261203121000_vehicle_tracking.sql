CREATE TABLE public.vehicle_tracking_codes (
  vehicle_id uuid PRIMARY KEY REFERENCES public.vehicles(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
CREATE TABLE public.vehicle_tracking_posts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  site_id uuid REFERENCES public.sites(id),
  workshop_id uuid REFERENCES public.daily_workshops(id),
  CHECK (num_nonnulls(site_id, workshop_id) = 1)
);
CREATE TABLE public.vehicle_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id),
  vehicle_no text NOT NULL,
  vehicle_name text NOT NULL,
  site_id uuid REFERENCES public.sites(id),
  workshop_id uuid REFERENCES public.daily_workshops(id),
  location_name text NOT NULL,
  arrived_at timestamptz,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  scanned_by uuid NOT NULL,
  scanner_name text NOT NULL,
  scanned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id uuid NOT NULL UNIQUE,
  CHECK (num_nonnulls(site_id, workshop_id) = 1)
);
CREATE INDEX vehicle_movements_latest ON public.vehicle_movements(vehicle_id,id DESC);
CREATE INDEX vehicle_movements_daily ON public.vehicle_movements(scanned_at DESC,id DESC);
ALTER TABLE public.vehicle_tracking_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_tracking_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vehicle_tracking_codes, public.vehicle_tracking_posts, public.vehicle_movements FROM anon, authenticated, PUBLIC;
GRANT SELECT, INSERT (vehicle_id) ON public.vehicle_tracking_codes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.vehicle_tracking_posts TO authenticated;
GRANT SELECT ON public.vehicle_movements TO authenticated;
CREATE POLICY manage_codes ON public.vehicle_tracking_codes FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr'));
CREATE POLICY manage_posts ON public.vehicle_tracking_posts FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()) AND
    (public.has_role(user_id,'security_guard') OR public.has_role(user_id,'site_admin')));
CREATE POLICY own_post ON public.vehicle_tracking_posts FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE POLICY read_movements ON public.vehicle_movements FOR SELECT TO authenticated USING (
  public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'hr') OR
  ((public.has_role(auth.uid(),'security_guard') OR public.has_role(auth.uid(),'site_admin')) AND EXISTS (
    SELECT 1 FROM public.vehicle_tracking_posts p WHERE p.user_id=auth.uid()
      AND (p.site_id=vehicle_movements.site_id OR p.workshop_id=vehicle_movements.workshop_id)
  ))
);

CREATE FUNCTION public.my_vehicle_post() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(s.ctr_code || ' · ' || s.name,w.name)
  FROM public.vehicle_tracking_posts p LEFT JOIN public.sites s ON s.id=p.site_id
  LEFT JOIN public.daily_workshops w ON w.id=p.workshop_id WHERE p.user_id=auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_vehicle_post() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_vehicle_post() TO authenticated;

CREATE FUNCTION public.scan_vehicle(p_token uuid, p_direction text, p_request uuid)
RETURNS public.vehicle_movements LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid();
  post public.vehicle_tracking_posts%ROWTYPE;
  vehicle public.vehicles%ROWTYPE;
  movement public.vehicle_movements%ROWTYPE;
  place text;
BEGIN
  IF actor IS NULL OR NOT (public.has_role(actor,'security_guard') OR public.has_role(actor,'site_admin')) THEN
    RAISE EXCEPTION 'المسح متاح للحارس أو إداري الموقع فقط' USING ERRCODE='42501';
  END IF;
  IF p_direction IS NULL OR p_direction NOT IN ('in','out') OR p_request IS NULL THEN
    RAISE EXCEPTION 'طلب تسجيل الحركة غير مكتمل';
  END IF;
  SELECT * INTO post FROM public.vehicle_tracking_posts WHERE user_id=actor FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'يجب ربط حسابك بموقع أو ورشة قبل المسح'; END IF;
  SELECT v.* INTO vehicle FROM public.vehicle_tracking_codes c JOIN public.vehicles v ON v.id=c.vehicle_id
    WHERE c.token=p_token AND v.is_active FOR UPDATE OF c;
  IF NOT FOUND THEN RAISE EXCEPTION 'رمز المركبة غير معروف أو المركبة غير نشطة'; END IF;
  SELECT * INTO movement FROM public.vehicle_movements WHERE request_id=p_request;
  IF FOUND THEN
    IF movement.scanned_by=actor AND movement.vehicle_id=vehicle.id AND movement.direction=p_direction
      AND (movement.site_id=post.site_id OR movement.workshop_id=post.workshop_id) THEN RETURN movement; END IF;
    RAISE EXCEPTION 'طلب المسح غير صالح';
  END IF;
  SELECT * INTO movement FROM public.vehicle_movements WHERE vehicle_id=vehicle.id ORDER BY id DESC LIMIT 1;
  IF movement.direction='in' AND (movement.site_id=post.site_id OR movement.workshop_id=post.workshop_id) THEN
    IF p_direction='in' THEN RAISE EXCEPTION 'سبق تسجيل دخول المركبة إلى هذا الموقع'; END IF;
  ELSIF p_direction='out' THEN RAISE EXCEPTION 'لا يوجد دخول مفتوح للمركبة في هذا الموقع';
  END IF;
  SELECT coalesce((SELECT name FROM public.sites WHERE id=post.site_id),
    (SELECT name FROM public.daily_workshops WHERE id=post.workshop_id)) INTO place;
  INSERT INTO public.vehicle_movements(vehicle_id,vehicle_no,vehicle_name,site_id,workshop_id,location_name,
    direction,scanned_by,scanner_name,request_id,arrived_at)
  VALUES(vehicle.id,vehicle.vehicle_no,vehicle.name,post.site_id,post.workshop_id,place,p_direction,actor,
    coalesce((SELECT full_name FROM public.profiles WHERE id=actor),'—'),p_request,CASE WHEN p_direction='out' THEN movement.scanned_at END)
  RETURNING * INTO movement;
  RETURN movement;
END $$;
REVOKE ALL ON FUNCTION public.scan_vehicle(uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.scan_vehicle(uuid,text,uuid) TO authenticated;
