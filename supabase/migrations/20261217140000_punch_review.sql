begin;
-- Explicit bindings only: employee home site is not evidence of a punch location.
create table public.punch_device_sites(
 device_id uuid primary key references public.devices on delete cascade,
 site_id uuid not null references public.sites on delete cascade);
create table public.published_plan_shifts(
 plan_id uuid references public.site_work_plans on delete cascade,
 shift_id uuid references public.shifts on delete cascade, primary key(plan_id,shift_id));
create table public.punch_reviews(
 id uuid primary key default gen_random_uuid(), employee_id uuid not null,
 site_id uuid, shift_id uuid, work_day date not null, plan_id uuid,
 starts time, ends time, first_punch timestamptz not null,
 state text not null check(state in ('planned','unavailable','pending','approved','rejected')),
 reason text, actor uuid, decided_at timestamptz, created_at timestamptz not null default now(),
 unique nulls not distinct(employee_id,site_id,work_day,starts,ends,plan_id));
create index punch_review_site on public.punch_reviews(site_id,work_day);
create table public.punch_review_logs(
 log_id uuid primary key references public.attendance_logs on delete cascade,
 review_id uuid not null references public.punch_reviews);
create index punch_review_links on public.punch_review_logs(review_id);
create table public.punch_notices(
 review_id uuid references public.punch_reviews, employee_id uuid not null,
 stage text not null, created_at timestamptz not null default now(), seen boolean not null default false,
 primary key(review_id,stage));
create index punch_unseen on public.punch_notices(employee_id,created_at desc) where not seen;
create function public.punch_reviewer() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr'),false)
$$;
revoke all on function public.punch_reviewer() from public,anon;
grant execute on function public.punch_reviewer() to authenticated;
do $$ declare t text; begin
 foreach t in array array['punch_device_sites','published_plan_shifts','punch_reviews','punch_review_logs','punch_notices'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
grant insert,update,delete on public.punch_device_sites,public.published_plan_shifts to authenticated;
create policy manage_devices on public.punch_device_sites for all to authenticated using(public.punch_reviewer()) with check(public.punch_reviewer());
create policy manage_plan_shifts on public.published_plan_shifts for all to authenticated using(public.punch_reviewer()) with check(public.punch_reviewer());
create policy review_read on public.punch_reviews for select to authenticated using(
 public.punch_reviewer() or employee_id=public.current_employee_id() or public.erp_finance_access()
 or exists(select from public.punch_review_logs l join public.attendance_logs a on a.id=l.log_id where l.review_id=punch_reviews.id));
create policy visible_link on public.punch_review_logs for select to authenticated using(
 exists(select from public.attendance_logs a where a.id=log_id));
grant update(seen) on public.punch_notices to authenticated;
create policy own_notices on public.punch_notices for select to authenticated using(employee_id=public.current_employee_id());
create policy read_notice on public.punch_notices for update to authenticated using(employee_id=public.current_employee_id()) with check(seen and employee_id=public.current_employee_id());

create function public.classify_plan_punch() returns trigger language plpgsql security definer set search_path='' as $$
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
 where p.site_id=sid and p.status='finalized' and p.request_date<=d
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
revoke all on function public.classify_plan_punch() from public,anon,authenticated;
create trigger classify_plan_punch after insert or update of employee_id on public.attendance_logs
 for each row execute function public.classify_plan_punch();

create function public.decide_plan_punch(p_id uuid,p_approve boolean,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare r public.punch_reviews;
begin
 if not public.punch_reviewer() then raise exception 'غير مخوّل' using errcode='42501'; end if;
 if p_approve is null or coalesce(length(btrim(p_reason)),0) not between 1 and 500 or p_reason !~ '[^[:space:]]' then raise exception 'أدخل سبب القرار'; end if;
 select * into r from public.punch_reviews where id=p_id and state='pending' for update;
 if not found then raise exception 'الحالة غير معلّقة'; end if;
 perform 1 from public.payroll_runs where month=date_trunc('month',r.work_day)::date for share;
 if exists(select from public.payroll_runs where month=date_trunc('month',r.work_day)::date and status in ('approved','paid'))
 then raise exception 'المسير مقفل، راجع المحاسبة للتسوية'; end if;
 update public.punch_reviews set state=case when p_approve then 'approved' else 'rejected' end,
 reason=btrim(p_reason),actor=auth.uid(),decided_at=clock_timestamp() where id=p_id returning * into r;
 insert into public.punch_notices(review_id,employee_id,stage) values(r.id,r.employee_id,r.state);
end $$;
revoke all on function public.decide_plan_punch(uuid,boolean,text) from public,anon;
grant execute on function public.decide_plan_punch(uuid,boolean,text) to authenticated;

create view public.reviewed_punches with(security_invoker=true) as
select a.id,a.employee_id,a.employee_no,a.verify_time,a.status,a.source,a.self_event_type,a.device_id,a.is_suspicious,
 coalesce(r.work_day,(a.verify_time at time zone 'Asia/Baghdad')::date) work_day,r.state review_state
from public.attendance_logs a left join public.punch_review_logs l on l.log_id=a.id
left join public.punch_reviews r on r.id=l.review_id;
revoke all on public.reviewed_punches from public,anon;
grant select on public.reviewed_punches to authenticated;
create function public.reviewed_payroll_logs(p_start timestamptz,p_end timestamptz)
returns setof public.reviewed_punches language sql security definer stable set search_path='' as $$
 select a.* from public.reviewed_punches a where (select public.erp_finance_access())
 and a.verify_time>=p_start and a.verify_time<p_end+interval '1 day'
 and a.work_day>=(p_start at time zone 'Asia/Baghdad')::date and a.work_day<(p_end at time zone 'Asia/Baghdad')::date
$$;
revoke all on function public.reviewed_payroll_logs(timestamptz,timestamptz) from public,anon;
grant execute on function public.reviewed_payroll_logs(timestamptz,timestamptz) to authenticated;

create function public.personal_punch_month(p_employee uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare until_day date:=(p_month+interval '1 month')::date; emp public.employees;
begin
 if p_month is null or extract(day from p_month)<>1 or auth.uid() is null or
 (p_employee is distinct from public.current_employee_id() and not public.punch_reviewer()
 and not coalesce(public.has_role(auth.uid(),'accountant'),false)) then raise exception 'غير مخوّل' using errcode='42501'; end if;
 select * into strict emp from public.employees where id=p_employee;
 return jsonb_build_object('name',emp.full_name,'number',emp.employee_no,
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
revoke all on function public.personal_punch_month(uuid,date) from public,anon;
grant execute on function public.personal_punch_month(uuid,date) to authenticated;
notify pgrst,'reload schema';
commit;
