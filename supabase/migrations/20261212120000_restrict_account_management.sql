BEGIN;

CREATE TABLE public.account_management_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT
);

INSERT INTO public.account_management_owner (user_id)
SELECT id FROM auth.users
WHERE lower(email) = 'admin@attendance.app' AND email_confirmed_at IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.account_management_owner) THEN
    RAISE EXCEPTION 'الحساب admin@attendance.app غير موجود أو بريده غير مؤكد';
  END IF;
END;
$$;

CREATE TABLE public.account_management_delegates (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.account_management_owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_management_delegates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_management_owner, public.account_management_delegates FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.is_account_management_owner()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.account_management_owner WHERE user_id = auth.uid());
$$;

CREATE FUNCTION public.can_manage_accounts()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_account_management_owner()
    OR EXISTS (SELECT 1 FROM public.account_management_delegates WHERE user_id = auth.uid());
$$;

CREATE FUNCTION public.can_manage_account_target(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_account_management_owner() OR (
    public.can_manage_accounts() AND p_user_id IS DISTINCT FROM auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.account_management_owner WHERE user_id = p_user_id)
    AND NOT EXISTS (SELECT 1 FROM public.account_management_delegates WHERE user_id = p_user_id)
    AND public.is_admin(p_user_id) IS NOT TRUE
  );
$$;

CREATE FUNCTION public.read_account_management_delegates()
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_account_management_owner() THEN RAISE insufficient_privilege; END IF;
  RETURN ARRAY(SELECT user_id FROM public.account_management_delegates ORDER BY user_id);
END;
$$;

CREATE FUNCTION public.set_account_management_delegate(p_user_id uuid, p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_account_management_owner() THEN RAISE insufficient_privilege; END IF;
  IF p_user_id IS NULL OR p_user_id = auth.uid() OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'اختر حساباً آخر لتعديل التفويض';
  END IF;
  IF p_enabled THEN
    INSERT INTO public.account_management_delegates(user_id) VALUES (p_user_id) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.account_management_delegates WHERE user_id = p_user_id;
  END IF;
END;
$$;

-- Vehicle post assignment retains its own bounded, role-specific picker.
CREATE FUNCTION public.read_vehicle_post_accounts(p_search text, p_role text)
RETURNS TABLE(id uuid, full_name text, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.is_admin(auth.uid()) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_role NOT IN ('security_guard', 'site_admin') THEN RETURN; END IF;
  RETURN QUERY SELECT p.id, p.full_name, p.email
  FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.id AND r.role::text = p_role
  WHERE strpos(lower(coalesce(p.full_name, '')), lower(btrim(left(p_search,160)))) > 0
     OR strpos(lower(coalesce(p.email, '')), lower(btrim(left(p_search,160)))) > 0
  ORDER BY p.created_at DESC, p.id LIMIT 20;
END;
$$;

REVOKE ALL ON FUNCTION public.is_account_management_owner(), public.can_manage_accounts(),
  public.can_manage_account_target(uuid), public.read_account_management_delegates(),
  public.set_account_management_delegate(uuid, boolean), public.read_vehicle_post_accounts(text, text)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_account_management_owner(), public.can_manage_accounts(),
  public.can_manage_account_target(uuid), public.read_account_management_delegates(),
  public.set_account_management_delegate(uuid, boolean), public.read_vehicle_post_accounts(text, text)
TO authenticated;

DO $migration$
DECLARE
  signature text;
  definition text;
  old_guard text := 'IF public.is_admin(auth.uid()) IS NOT TRUE THEN';
  save_guard text := 'IF NOT public.can_manage_account_target(p_user_id) OR
    (NOT public.is_account_management_owner() AND ''admin'' = ANY(p_roles)) THEN';
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.read_account_directory(text,text,integer)',
    'public.read_account_access(uuid)',
    'public.save_account_access(uuid,text,public.app_role[],uuid[],text[],boolean,boolean,boolean,text[],jsonb)'
  ] LOOP
    SELECT pg_get_functiondef(signature::regprocedure) INTO definition;
    IF strpos(definition, old_guard) = 0 THEN
      RAISE EXCEPTION 'Unexpected account function definition: %', signature;
    END IF;
    definition := replace(definition, old_guard, CASE
      WHEN signature LIKE 'public.save_account_access%' THEN save_guard
      ELSE 'IF NOT public.can_manage_accounts() THEN' END);
    definition := replace(definition, 'هذه العملية متاحة لمدير النظام فقط', 'ليس لديك تفويض لإدارة هذا الحساب');
    definition := replace(definition, 'IF p_user_id = auth.uid() AND NOT', 'IF p_user_id = auth.uid() AND public.is_admin(auth.uid()) AND NOT');
    EXECUTE definition;
  END LOOP;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.protect_account_page_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.can_manage_account_target(NEW.id) THEN
    IF (TG_OP = 'INSERT' AND NEW.allowed_sections IS NOT NULL)
      OR (TG_OP = 'UPDATE' AND NEW.allowed_sections IS DISTINCT FROM OLD.allowed_sections) THEN
      RAISE EXCEPTION 'ليس لديك تفويض لتعديل نطاق صفحات هذا الحساب' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
