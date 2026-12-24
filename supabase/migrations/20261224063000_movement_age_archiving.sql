-- Logical archive membership only: original movements, payroll and audit links stay untouched.
CREATE TABLE public.movement_archive_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), enabled boolean NOT NULL DEFAULT false,
 retention_days integer NOT NULL DEFAULT 90 CHECK(retention_days BETWEEN 90 AND 3650),
 last_run_at timestamptz, last_attendance_count integer NOT NULL DEFAULT 0,
 last_device_count integer NOT NULL DEFAULT 0
);
GRANT SELECT ON public.movement_archive_settings TO authenticated;
GRANT ALL ON public.movement_archive_settings TO service_role;
ALTER TABLE public.movement_archive_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY archive_settings_admin_read ON public.movement_archive_settings FOR SELECT TO authenticated
 USING ((select public.has_role((select auth.uid()),'admin')));
INSERT INTO public.movement_archive_settings(id) VALUES(true);
CREATE TABLE public.attendance_log_archives (
 attendance_log_id uuid PRIMARY KEY REFERENCES public.attendance_logs(id) ON DELETE CASCADE,
 archived_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.device_movement_archives (
 device_sync_record_id uuid PRIMARY KEY REFERENCES public.device_sync_records(id) ON DELETE CASCADE,
 archived_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.attendance_log_archives,public.device_movement_archives TO authenticated;
GRANT ALL ON public.attendance_log_archives,public.device_movement_archives TO service_role;
ALTER TABLE public.attendance_log_archives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_movement_archives ENABLE ROW LEVEL SECURITY;
CREATE POLICY attendance_archive_admin_read ON public.attendance_log_archives FOR SELECT TO authenticated
 USING ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY device_archive_admin_read ON public.device_movement_archives FOR SELECT TO authenticated
 USING ((select public.has_role((select auth.uid()),'admin')));
CREATE FUNCTION public.movement_archive_admin_check() RETURNS void
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT coalesce(public.has_role(auth.uid(),'admin'),false) THEN RAISE EXCEPTION 'إدارة الأرشفة متاحة للمدير فقط'; END IF;
END $$;
CREATE FUNCTION public.configure_movement_archive(_enabled boolean,_retention_days integer) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.movement_archive_admin_check();
 IF _enabled IS NULL OR _retention_days IS NULL OR _retention_days NOT BETWEEN 90 AND 3650 THEN
 RAISE EXCEPTION 'مدة الأرشفة يجب أن تكون بين 90 و3650 يوماً'; END IF;
 PERFORM pg_advisory_xact_lock(82461224);
 UPDATE public.movement_archive_settings SET enabled=_enabled,retention_days=_retention_days WHERE id;
END $$;
CREATE FUNCTION public.process_movement_archive_batch() RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE days integer; attendance_count integer; device_count integer; cutoff timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(82461224);
 SELECT retention_days INTO days FROM public.movement_archive_settings WHERE id;
 cutoff := now()-make_interval(days=>days);
 INSERT INTO public.attendance_log_archives(attendance_log_id)
 SELECT l.id FROM public.attendance_logs l WHERE l.verify_time<cutoff
 AND NOT EXISTS(SELECT FROM public.attendance_log_archives a WHERE a.attendance_log_id=l.id)
 ORDER BY l.verify_time,l.id LIMIT 5000 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS attendance_count=ROW_COUNT;
 INSERT INTO public.device_movement_archives(device_sync_record_id)
 SELECT l.id FROM public.device_sync_records l WHERE l.verify_time<cutoff
 AND NOT EXISTS(SELECT FROM public.device_movement_archives a WHERE a.device_sync_record_id=l.id)
 ORDER BY l.verify_time,l.id LIMIT 5000 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS device_count=ROW_COUNT;
 UPDATE public.movement_archive_settings SET last_run_at=now(),
 last_attendance_count=attendance_count,last_device_count=device_count WHERE id;
 RETURN jsonb_build_object('attendance_count',attendance_count,'device_count',device_count);
END $$;
CREATE FUNCTION public.run_movement_archive() RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.movement_archive_admin_check();
 RETURN public.process_movement_archive_batch();
END $$;
CREATE FUNCTION public.scheduled_movement_archive() RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(82461224);
 IF NOT (SELECT enabled FROM public.movement_archive_settings WHERE id) THEN RETURN; END IF;
 -- Bounded catch-up: up to 100,000 records per ledger per month, no permanent polling.
 FOR i IN 1..20 LOOP
 result:=public.process_movement_archive_batch();
 EXIT WHEN (result->>'attendance_count')::integer<5000 AND (result->>'device_count')::integer<5000;
 END LOOP;
END $$;
CREATE FUNCTION public.movement_archive_status() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 PERFORM public.movement_archive_admin_check();
 SELECT to_jsonb(s)||jsonb_build_object(
 'attendance_total',(SELECT count(*) FROM public.attendance_logs),
 'device_total',(SELECT count(*) FROM public.device_sync_records),
 'attendance_archived',(SELECT count(*) FROM public.attendance_log_archives),
 'device_archived',(SELECT count(*) FROM public.device_movement_archives),
 'attendance_pending',(SELECT count(*) FROM public.attendance_logs l WHERE l.verify_time<now()-make_interval(days=>s.retention_days)
 AND NOT EXISTS(SELECT FROM public.attendance_log_archives a WHERE a.attendance_log_id=l.id)),
 'device_pending',(SELECT count(*) FROM public.device_sync_records l WHERE l.verify_time<now()-make_interval(days=>s.retention_days)
 AND NOT EXISTS(SELECT FROM public.device_movement_archives a WHERE a.device_sync_record_id=l.id))) INTO result
 FROM public.movement_archive_settings s WHERE id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.movement_archive_admin_check(),public.configure_movement_archive(boolean,integer),
 public.process_movement_archive_batch(),public.run_movement_archive(),public.scheduled_movement_archive(),public.movement_archive_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.movement_archive_admin_check(),public.configure_movement_archive(boolean,integer),
 public.run_movement_archive(),public.movement_archive_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_movement_archive_batch(),public.scheduled_movement_archive() TO service_role;
SELECT cron.schedule('movement-age-archive-monthly','31 23 1 * *','SELECT public.scheduled_movement_archive()');
