begin;
do $guard$ begin
 if not exists(select 1 from pg_catalog.pg_proc p where p.oid=to_regprocedure('public.personal_punch_month(uuid,date)')
 and p.prosecdef and p.proconfig @> array['search_path=""']::text[]
 and has_function_privilege('authenticated',p.oid,'EXECUTE')
 and not has_function_privilege('anon',p.oid,'EXECUTE')
 and (select count(*) from pg_catalog.pg_attribute where attrelid=to_regclass('public.employees')
  and not attisdropped and attname in ('attendance_device_id','position'))=2 and md5(replace(p.prosrc,chr(13),''))='a0761f622fe417543985569edf657285') then
  raise exception 'Run monthly_device_identity check first. Apply only on READY.';
 end if;
end; $guard$;

create or replace function public.personal_punch_month(p_employee uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare until_day date:=(p_month+interval '1 month')::date; emp public.employees;
begin
 if p_month is null or extract(day from p_month)<>1 or auth.uid() is null or
 (p_employee is distinct from public.current_employee_id() and not public.punch_reviewer()
 and not coalesce(public.has_role(auth.uid(),'accountant'),false)) then raise exception 'غير مخوّل' using errcode='42501'; end if;
 select * into strict emp from public.employees where id=p_employee;
 return jsonb_build_object('name',emp.full_name,'number',emp.employee_no,
 'device_id',nullif(btrim(emp.attendance_device_id),''),'position',nullif(btrim(emp.position),''),
 'logs',coalesce((with bounded as (
 select a.*,a.verify_time at time zone 'Asia/Baghdad' as local_at
 from public.reviewed_punches a where a.employee_id=emp.id
 and a.verify_time>=p_month::timestamp at time zone 'Asia/Baghdad' and a.verify_time<(until_day+1)::timestamp at time zone 'Asia/Baghdad'
 ), resolved as (
 -- Pre-installation punches have no review snapshot. Use the previous day's effective schedule.
 select a.*,case when a.review_state is null and coalesce(w.start_time,s.start_time)>coalesce(w.end_time,s.end_time)
 and a.local_at::time<=coalesce(w.end_time,s.end_time) then a.work_day-1 else a.work_day end as report_day
 from bounded a left join public.shifts s on s.id=emp.shift_id
 left join lateral (select * from public.employee_weekly_schedules w where w.employee_id=emp.id
 and w.weekday=extract(dow from a.work_day-1) and w.effective_from<=a.work_day-1
 and (w.effective_until is null or w.effective_until>=a.work_day-1) order by effective_from desc,id limit 1) w on true)
 select jsonb_agg(jsonb_build_object('verify_time',a.verify_time,'status',a.status,
 'self_event_type',a.self_event_type,'work_day',a.report_day,'review_state',a.review_state,'source',a.source) order by a.verify_time)
 from resolved a where a.report_day>=p_month and a.report_day<until_day),'[]'),
 'days',coalesce((select jsonb_agg(jsonb_build_object('work_date',d.work_date,'status',d.status,'notes',null))
 from public.attendance_day_status d where employee_id=emp.id and work_date>=p_month and work_date<until_day),'[]'));
end $$;
commit;
