BEGIN;
CREATE FUNCTION public.preview_account_inactivity(p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, email text, last_sign_in_at timestamptz, starts_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM auth.users AS actor
    WHERE actor.id=auth.uid() AND lower(actor.email)='admin@attendance.app' AND actor.email_confirmed_at IS NOT NULL
  ) THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY
    SELECT u.id,u.email::text,u.last_sign_in_at,coalesce(u.last_sign_in_at,u.created_at)
    FROM auth.users u JOIN public.profiles p ON p.id=u.id
    JOIN public.employees e ON e.id=p.employee_id
    WHERE u.id<>auth.uid() AND NOT public.is_admin(u.id) AND u.email_confirmed_at IS NOT NULL
      AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND coalesce(u.last_sign_in_at,u.created_at) <= now() - interval '720 hours'
    ORDER BY coalesce(u.last_sign_in_at,u.created_at),u.id
    OFFSET greatest(p_offset,0) LIMIT 51;
END;
$$;
REVOKE ALL ON FUNCTION public.preview_account_inactivity(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.preview_account_inactivity(integer) TO authenticated;
COMMIT;
