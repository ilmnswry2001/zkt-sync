begin;
-- Shift observations are never a cost source. The existing site/day report remains the sole closing ledger.
create table public.site_shift_observations (
 id uuid primary key default gen_random_uuid(),
 site_id uuid not null references public.sites(id),
 report_date date not null check(isfinite(report_date)),
 shift_id uuid not null references public.shifts(id),
 plan_id uuid, plan_version timestamptz,
 period text not null check(period in ('morning','evening')),
 notes text, lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 2000),
 updated_at timestamptz not null default clock_timestamp(),
 updated_by uuid not null default auth.uid(),
 unique(site_id,report_date,shift_id,period)
);
alter table public.site_shift_observations enable row level security;
revoke all on public.site_shift_observations from public,anon,authenticated;
grant select,insert,update on public.site_shift_observations to authenticated;
-- Match staff report writers, plus require visibility of the site and shift.
create policy observation_staff on public.site_shift_observations for all to authenticated
using ((public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'hr') or public.has_role(auth.uid(),'supervisor') or public.has_role(auth.uid(),'data_entry'))
and exists(select from public.sites s where s.id=site_id)
and exists(select from public.shifts s where s.id=shift_id));
create function public.validate_shift_observation() returns trigger language plpgsql set search_path=pg_catalog as $$
declare l jsonb;
begin
 if tg_op='UPDATE' and (old.id,old.site_id,old.report_date,old.shift_id,old.period) is distinct from
 (new.id,new.site_id,new.report_date,new.shift_id,new.period) then raise exception 'لا يمكن تغيير هوية الوردية'; end if;
 if tg_op='UPDATE' and (old.plan_id,old.plan_version) is distinct from (new.plan_id,new.plan_version) then raise exception 'مرجع الخطة ثابت'; end if;
 if tg_op='INSERT' and (new.plan_id is not null or new.plan_version is not null) and not exists(
 select from public.site_work_plans p join public.published_plan_shifts ps on ps.plan_id=p.id
 where p.id=new.plan_id and p.updated_at=new.plan_version and ps.shift_id=new.shift_id
 and p.request_date=new.report_date and p.site_id=new.site_id and p.status='finalized'
 ) then raise exception 'تغيّرت خطة الوردية، حدّث الكشف';end if;
 new.updated_at:=clock_timestamp();
 new.updated_by:=auth.uid();
 if new.report_date>(now() at time zone 'Asia/Baghdad')::date then raise exception 'تاريخ مستقبلي';end if;
 for l in select value from jsonb_array_elements(new.lines) loop
 if not coalesce(jsonb_typeof(l)='object' and length(trim(l->>'item_name'))>0
 and l->>'total_count' ~ '^[0-9]+$' and (l->>'total_count')::int>=0 and
 case l->>'kind'
 when 'worker_specialty' then l->>'site_count' ~ '^[0-9]+$' and l->>'workshop_count' ~ '^[0-9]+$'
 and (l->>'site_count')::int+(l->>'workshop_count')::int=(l->>'total_count')::int
 when 'equipment_type' then l->>'working_count' ~ '^[0-9]+$' and l->>'idle_count' ~ '^[0-9]+$'
 and (l->>'working_count')::int+(l->>'idle_count')::int<=(l->>'total_count')::int
 else false end,false) then raise exception 'راجع أعداد الوردية';end if;
 end loop;
 if exists(select from jsonb_array_elements(new.lines) x group by x->>'kind',coalesce(x->>'catalog_item_id',x->>'item_name') having count(*)>1) then raise exception 'بند مكرر';end if;
 return new;
end $$;
create trigger validate_shift_observation before insert or update on public.site_shift_observations for each row execute function public.validate_shift_observation();
notify pgrst,'reload schema';
commit;