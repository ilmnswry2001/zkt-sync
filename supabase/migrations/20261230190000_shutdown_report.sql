-- Standalone register. No writes to attendance or payroll.
begin;
create table public.shutdown_reviews (
 id uuid primary key default gen_random_uuid(),
 work_day date not null,
 employee_id uuid not null,
 employee_name text not null,
 employee_no text not null,
 action text not null check(action in ('plan','approve','reject')),
 shift text not null check(shift in ('regular','day','night','double','extended')),
 extra_hours integer generated always as (case when action <> 'approve' then 0 when shift='extended' then 25 when shift='double' then 20 when shift in ('day','night') then 10 else 0 end) stored,
 reason text not null check(length(btrim(reason)) between 1 and 500),
 devices uuid[] not null,
 punches uuid[] not null,
 previous_id uuid references public.shutdown_reviews(id),
 actor uuid not null default auth.uid(),
 actor_name text not null,
 created_at timestamptz not null default clock_timestamp()
);
create index shutdown_reviews_day on public.shutdown_reviews(work_day,employee_id,created_at desc);
alter table public.shutdown_reviews enable row level security;
revoke all on public.shutdown_reviews from anon, authenticated;
grant select,insert on public.shutdown_reviews to authenticated;
create policy shutdown_read on public.shutdown_reviews for select to authenticated using
 (public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr'));
create policy shutdown_write on public.shutdown_reviews for insert to authenticated with check
 (actor=auth.uid() and (public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr')));
create function public.validate_shutdown_review() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare last_id uuid;
begin
 if not coalesce(public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr'),false) then raise exception 'غير مخول'; end if;
 perform pg_advisory_xact_lock(hashtext(new.employee_id::text));
 select id into last_id from public.shutdown_reviews where employee_id=new.employee_id and work_day=new.work_day
 and (action='plan')=(new.action='plan') order by created_at desc limit 1;
 if new.previous_id is distinct from last_id then raise exception 'تغير القرار، حدّث التقرير'; end if;
 new.id:=gen_random_uuid(); new.actor:=auth.uid(); new.created_at:=clock_timestamp();
 new.actor_name:=coalesce(auth.jwt()->>'email',auth.uid()::text);
 select full_name,employee_no into strict new.employee_name,new.employee_no from public.employees where id=new.employee_id;
 if cardinality(new.devices)=0 or (select count(*) from public.devices where id=any(new.devices))<>cardinality(new.devices) then raise exception 'تحقق من الأجهزة'; end if;
 if new.action='approve' and cardinality(new.punches)<2 then raise exception 'لا يمكن اعتماد حركة منفردة'; end if;
 if (select count(*) from public.attendance_logs where id=any(new.punches) and employee_id=new.employee_id
 and device_id=any(new.devices) and verify_time >= (new.work_day+time '04:00') at time zone 'Asia/Baghdad'
 and verify_time < (new.work_day+1+time '14:31') at time zone 'Asia/Baghdad')<>cardinality(new.punches)
 then raise exception 'البصمات لا تطابق الموظف أو الفترة'; end if;
 if new.action='approve' and exists(
 select 1 from (select distinct on(work_day) action,punches from public.shutdown_reviews
 where employee_id=new.employee_id and work_day in (new.work_day-1,new.work_day+1) and action<>'plan'
 order by work_day,created_at desc) a where a.action='approve' and a.punches && new.punches)
 then raise exception 'بصمة معتمدة ضمن وردية أخرى'; end if;
 return new;
end $$;
create trigger validate_shutdown_review before insert on public.shutdown_reviews for each row execute function public.validate_shutdown_review();
commit;
