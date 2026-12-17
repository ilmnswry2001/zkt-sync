begin;
do $guard$ begin
 if not exists(select 1 from pg_catalog.pg_proc p where p.oid=to_regprocedure('public.classify_plan_punch()')
 and p.prosecdef and p.proconfig @> array['search_path=""']::text[]
 and exists(select from pg_catalog.pg_trigger t where t.tgfoid=p.oid and t.tgrelid=to_regclass('public.attendance_logs') and t.tgname='classify_plan_punch' and t.tgenabled in ('O','A')) and md5(replace(p.prosrc,chr(13),''))='5d406703e551e2d1781b458636463881') then
  raise exception 'Check plan_work_day first. Apply only on READY.';
 end if;
end; $guard$;

create or replace function public.classify_plan_punch() returns trigger language plpgsql security definer set search_path='' as $$
declare
 local_at timestamp := new.verify_time at time zone 'Asia/Baghdad';
 d date := local_at::date;
 sid uuid := new.site_id;
 sh uuid; st time; en time; pid uuid; staff jsonb; rid uuid; result text := 'unavailable';
begin
 if new.employee_id is null or new.source='manual' then return new; end if;
 if tg_op='UPDATE' and old.employee_id is not distinct from new.employee_id then return new; end if;
 if exists(select from public.punch_review_logs where log_id=new.id) then return new; end if;
 if sid is null and new.source='zkteco_auto_agent' and (new.device_info->>'site_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   sid := (new.device_info->>'site_id')::uuid;
 end if;
 if sid is null then select site_id into sid from public.punch_device_sites where device_id=new.device_id; end if;
 -- Replays must keep the original classification even when a plan has since changed.
 select l.review_id into rid from public.attendance_logs a join public.punch_review_logs l on l.log_id=a.id
 where a.employee_no=new.employee_no and a.verify_time=new.verify_time and a.employee_id=new.employee_id
 and a.device_id is not distinct from new.device_id and a.site_id is not distinct from new.site_id
 and a.status is not distinct from new.status and a.self_event_type is not distinct from new.self_event_type
 limit 1;
 if rid is not null then
   insert into public.punch_review_logs values(new.id,rid);
   return new;
 end if;
 -- Previous overnight shift owns the early-morning portion including its exact end.
 select x.day, e.shift_id, coalesce(w.start_time,s.start_time),coalesce(w.end_time,s.end_time)
 into d,sh,st,en
 from public.employees e left join public.shifts s on s.id=e.shift_id
 cross join (values(d-1),(d)) x(day)
 left join lateral (select * from public.employee_weekly_schedules a where a.employee_id=e.id
 and a.weekday=extract(dow from x.day) and a.effective_from<=x.day and (a.effective_until is null or a.effective_until>=x.day)
 order by effective_from desc,id limit 1) w on true
 where e.id=new.employee_id and (x.day=d or (coalesce(w.start_time,s.start_time)>coalesce(w.end_time,s.end_time)
 and local_at::time<=coalesce(w.end_time,s.end_time))) order by x.day limit 1;
 if d is null then return new; end if;
 if sid is not null and st is not null and en is not null then
 select p.id,p.assigned_staff into pid,staff from public.site_work_plans p
 join public.published_plan_shifts b on b.plan_id=p.id join public.shifts s on s.id=b.shift_id
 where p.site_id=sid and p.status='finalized' and p.request_date=d
 and s.start_time=st and s.end_time=en and (b.shift_id=sh or not exists(
 select from public.shifts f where f.id=sh and f.start_time=st and f.end_time=en))
 order by p.request_date desc,p.created_at desc,p.id desc limit 1;
 if pid is not null and jsonb_typeof(staff)='array' then
 result:=case when staff @> jsonb_build_array(jsonb_build_object('employees',jsonb_build_array(jsonb_build_object('id',new.employee_id)))) then 'planned'
 when exists(select from jsonb_array_elements(staff) g where jsonb_typeof(g->'employees') is distinct from 'array'
 or case when jsonb_typeof(g->'employees')='array' then
   exists(select from jsonb_array_elements(g->'employees') m where nullif(m->>'id','') is null)
   or case when jsonb_typeof(g->'names')='array' then jsonb_array_length(g->'names')>jsonb_array_length(g->'employees') else false end
   else true end) then 'unavailable'
 else 'pending' end;
 end if;
 end if;
 insert into public.punch_reviews(employee_id,site_id,shift_id,work_day,plan_id,starts,ends,first_punch,state)
 values(new.employee_id,sid,sh,d,pid,st,en,new.verify_time,result)
 on conflict(employee_id,site_id,work_day,starts,ends,plan_id) do update set first_punch=least(punch_reviews.first_punch,excluded.first_punch)
 returning id,state into rid,result;
 insert into public.punch_review_logs values(new.id,rid);
 if result='pending' then insert into public.punch_notices(review_id,employee_id,stage) values(rid,new.employee_id,result) on conflict do nothing; end if;
 return new;
end $$;
commit;
