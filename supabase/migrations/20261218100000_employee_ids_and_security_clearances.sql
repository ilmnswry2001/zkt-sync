-- Employee ID Cards (on-demand) & Security Clearances (employees, vehicles, machinery)

CREATE TABLE IF NOT EXISTS public.security_clearances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clearance_no text NOT NULL UNIQUE,
  entity_type text NOT NULL CHECK (entity_type IN ('employee', 'vehicle', 'machinery')),
  employee_id uuid REFERENCES public.employees(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE CASCADE,
  machinery_id uuid REFERENCES public.machinery(id) ON DELETE CASCADE,
  clearance_kind text NOT NULL CHECK (clearance_kind IN ('temporary', 'six_months')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded', 'revoked')),
  issued_at date NOT NULL DEFAULT CURRENT_DATE,
  expires_at date NOT NULL,
  promoted_from_id uuid REFERENCES public.security_clearances(id) ON DELETE SET NULL,
  verification_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(18), 'hex'),
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text,
  revoked_reason text,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT security_clearances_date_order CHECK (expires_at >= issued_at),
  CONSTRAINT security_clearances_entity_match CHECK (
    (entity_type = 'employee' AND employee_id IS NOT NULL AND vehicle_id IS NULL AND machinery_id IS NULL)
    OR (entity_type = 'vehicle' AND vehicle_id IS NOT NULL AND employee_id IS NULL AND machinery_id IS NULL)
    OR (entity_type = 'machinery' AND machinery_id IS NOT NULL AND employee_id IS NULL AND vehicle_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_security_clearances_entity_status
  ON public.security_clearances (entity_type, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_security_clearances_employee
  ON public.security_clearances (employee_id) WHERE employee_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_clearances_vehicle
  ON public.security_clearances (vehicle_id) WHERE vehicle_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_clearances_machinery
  ON public.security_clearances (machinery_id) WHERE machinery_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.employee_id_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_no text NOT NULL UNIQUE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  security_clearance_id uuid REFERENCES public.security_clearances(id) ON DELETE SET NULL,
  clearance_no_snapshot text,
  company_name text NOT NULL DEFAULT 'EMAD_tc',
  company_slogan text NOT NULL DEFAULT 'إدارة الموارد والمشاريع',
  full_name_snapshot text NOT NULL,
  employee_no_snapshot text NOT NULL,
  position_snapshot text,
  department_snapshot text,
  phone_snapshot text,
  photo_path text,
  issued_at date NOT NULL DEFAULT CURRENT_DATE,
  expires_at date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'replaced')),
  verification_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(18), 'hex'),
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text,
  revoked_reason text,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employee_id_cards_date_order CHECK (expires_at >= issued_at)
);

CREATE INDEX IF NOT EXISTS idx_employee_id_cards_employee
  ON public.employee_id_cards (employee_id, status);
CREATE INDEX IF NOT EXISTS idx_employee_id_cards_clearance
  ON public.employee_id_cards (security_clearance_id) WHERE security_clearance_id IS NOT NULL;

ALTER TABLE public.security_clearances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_id_cards ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.security_clearances TO authenticated;
GRANT ALL ON public.security_clearances TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_id_cards TO authenticated;
GRANT ALL ON public.employee_id_cards TO service_role;

DROP POLICY IF EXISTS "security clearances hr admin all" ON public.security_clearances;
CREATE POLICY "security clearances hr admin all"
  ON public.security_clearances
  FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'))
  WITH CHECK (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'));

DROP POLICY IF EXISTS "employee id cards hr admin all" ON public.employee_id_cards;
CREATE POLICY "employee id cards hr admin all"
  ON public.employee_id_cards
  FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'))
  WITH CHECK (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'));

-- Private bucket for employee ID photos (signed on server for authorized users / valid QR checks)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('employee-id-photos', 'employee-id-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "employee id photos read" ON storage.objects;
CREATE POLICY "employee id photos read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'employee-id-photos'
    AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'))
  );

DROP POLICY IF EXISTS "employee id photos insert" ON storage.objects;
CREATE POLICY "employee id photos insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'employee-id-photos'
    AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'))
  );

DROP POLICY IF EXISTS "employee id photos update" ON storage.objects;
CREATE POLICY "employee id photos update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'employee-id-photos'
    AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'))
  )
  WITH CHECK (
    bucket_id = 'employee-id-photos'
    AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'))
  );

DROP POLICY IF EXISTS "employee id photos delete" ON storage.objects;
CREATE POLICY "employee id photos delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'employee-id-photos'
    AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'hr'))
  );

-- Public QR verification RPC (no login required, returns only non-sensitive verification data)
CREATE OR REPLACE FUNCTION public.verify_credential(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token text := trim(coalesce(p_token, ''));
  v_today date := (now() AT TIME ZONE 'Asia/Baghdad')::date;
  v_card record;
  v_clearance record;
  v_reason text;
  v_valid boolean;
BEGIN
  IF v_token = '' THEN
    RETURN jsonb_build_object('found', false, 'is_valid', false, 'reason_code', 'not_found');
  END IF;

  SELECT
    c.*,
    sc.clearance_no AS linked_clearance_no,
    sc.clearance_kind AS linked_clearance_kind,
    sc.status AS linked_clearance_status,
    sc.expires_at AS linked_clearance_expires_at
  INTO v_card
  FROM public.employee_id_cards c
  LEFT JOIN public.security_clearances sc ON sc.id = c.security_clearance_id
  WHERE c.verification_token = v_token
  LIMIT 1;

  IF FOUND THEN
    IF v_card.status = 'revoked' THEN
      v_valid := false;
      v_reason := 'revoked';
    ELSIF v_card.status = 'replaced' THEN
      v_valid := false;
      v_reason := 'replaced';
    ELSIF v_card.expires_at < v_today THEN
      v_valid := false;
      v_reason := 'expired';
    ELSIF v_card.security_clearance_id IS NOT NULL AND v_card.linked_clearance_status = 'revoked' THEN
      v_valid := false;
      v_reason := 'clearance_revoked';
    ELSIF v_card.security_clearance_id IS NOT NULL AND v_card.linked_clearance_expires_at < v_today THEN
      v_valid := false;
      v_reason := 'clearance_expired';
    ELSE
      v_valid := true;
      v_reason := 'valid';
    END IF;

    RETURN jsonb_build_object(
      'found', true,
      'credential_kind', 'employee_id',
      'is_valid', v_valid,
      'reason_code', v_reason,
      'card_no', v_card.card_no,
      'company_name', v_card.company_name,
      'company_slogan', v_card.company_slogan,
      'holder_name', v_card.full_name_snapshot,
      'identifier', v_card.employee_no_snapshot,
      'position', v_card.position_snapshot,
      'department', v_card.department_snapshot,
      'photo_path', v_card.photo_path,
      'clearance_no', coalesce(v_card.linked_clearance_no, v_card.clearance_no_snapshot),
      'clearance_kind', v_card.linked_clearance_kind,
      'clearance_expires_at', v_card.linked_clearance_expires_at,
      'issued_at', v_card.issued_at,
      'expires_at', v_card.expires_at,
      'status', v_card.status
    );
  END IF;

  SELECT
    sc.*,
    e.full_name AS emp_name,
    e.employee_no AS emp_no,
    e.position AS emp_position,
    d.name AS emp_department,
    v.name AS veh_name,
    v.vehicle_no AS veh_no,
    v.vehicle_class AS veh_class,
    m.name AS mach_name,
    coalesce(m.asset_number, m.code) AS mach_code,
    m.category AS mach_category
  INTO v_clearance
  FROM public.security_clearances sc
  LEFT JOIN public.employees e ON e.id = sc.employee_id
  LEFT JOIN public.departments d ON d.id = e.department_id
  LEFT JOIN public.vehicles v ON v.id = sc.vehicle_id
  LEFT JOIN public.machinery m ON m.id = sc.machinery_id
  WHERE sc.verification_token = v_token
  LIMIT 1;

  IF FOUND THEN
    IF v_clearance.status = 'revoked' THEN
      v_valid := false;
      v_reason := 'revoked';
    ELSIF v_clearance.status = 'superseded' THEN
      v_valid := false;
      v_reason := 'superseded';
    ELSIF v_clearance.expires_at < v_today THEN
      v_valid := false;
      v_reason := 'expired';
    ELSE
      v_valid := true;
      v_reason := 'valid';
    END IF;

    RETURN jsonb_build_object(
      'found', true,
      'credential_kind', 'security_clearance',
      'entity_type', v_clearance.entity_type,
      'is_valid', v_valid,
      'reason_code', v_reason,
      'clearance_no', v_clearance.clearance_no,
      'clearance_kind', v_clearance.clearance_kind,
      'holder_name', coalesce(v_clearance.emp_name, v_clearance.veh_name, v_clearance.mach_name),
      'identifier', coalesce(v_clearance.emp_no, v_clearance.veh_no, v_clearance.mach_code),
      'position', coalesce(v_clearance.emp_position, v_clearance.veh_class, v_clearance.mach_category),
      'department', v_clearance.emp_department,
      'issued_at', v_clearance.issued_at,
      'expires_at', v_clearance.expires_at,
      'status', v_clearance.status
    );
  END IF;

  RETURN jsonb_build_object('found', false, 'is_valid', false, 'reason_code', 'not_found');
END;
$$;

REVOKE ALL ON FUNCTION public.verify_credential(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_credential(text) TO anon, authenticated;
