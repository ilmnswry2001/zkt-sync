-- Run the companion read-only check first. Requires the personnel register.
begin;
create table public.employee_travel (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.employees(id) on delete restrict,
 kind text not null check(kind in ('visa','ticket','watch')),
 reference text not null default '' check(length(reference)<=100 and reference=btrim(reference)),
 destination text not null default '' check(length(destination)<=150),
 origin text not null default '' check(length(origin)<=150),
 starts date, ends date,
 notes text not null default '' check(length(notes)<=1500),
 cancelled boolean not null default false,
 revision integer not null default 1,
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 updated_by uuid not null default auth.uid(),
 updated_at timestamptz not null default now(),
 check(ends is null or starts is null or ends>=starts),
 check(case when kind='watch' then reference='' and starts is null and ends is null and destination='' and origin=''
 else reference ~ '[^[:space:]]' and destination ~ '[^[:space:]]' and
 case when kind='visa' then origin='' else starts is not null and origin ~ '[^[:space:]]' and lower(btrim(origin))<>lower(btrim(destination)) end end)
);
create unique index employee_travel_ref on public.employee_travel(employee_id,kind,lower(reference));
alter table public.employee_travel enable row level security;
revoke all on public.employee_travel from public,anon,authenticated;
grant select,insert,update on public.employee_travel to authenticated;
create policy travel_personnel on public.employee_travel for all to authenticated
 using (public.personnel_register_allowed() and exists(select 1 from public.employees e where e.id=employee_travel.employee_id))
 with check (public.personnel_register_allowed() and exists(select 1 from public.employees e where e.id=employee_travel.employee_id));

create function public.stamp_employee_travel() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
   new.created_by:=auth.uid(); new.created_at:=now(); new.revision:=1;
 else
   if (new.id,new.employee_id,new.kind,new.created_by,new.created_at) is distinct from
      (old.id,old.employee_id,old.kind,old.created_by,old.created_at) or new.revision<>old.revision+1 then
     raise exception 'Invalid travel revision';
   end if;
 end if;
 new.updated_by:=auth.uid(); new.updated_at:=now();
 return new;
end $$;
revoke all on function public.stamp_employee_travel() from public,anon,authenticated;
create trigger stamp_travel before insert or update on public.employee_travel
 for each row execute function public.stamp_employee_travel();

create view public.employee_travel_register with (security_invoker=true) as
with today as (select (now() at time zone 'Asia/Baghdad')::date d),
entries as (
 select t.*,null::date as visa_expiry from public.employee_travel t where kind<>'watch'
 union all
 select t.id,e.id,'watch',coalesce(t.reference,''),'','',null::date,e.residency_expiry,
 coalesce(t.notes,''),coalesce(t.cancelled,false),t.revision,t.created_by,t.created_at,t.updated_by,t.updated_at,v.expiry
 from public.employees e
 left join public.employee_travel t on t.employee_id=e.id and t.kind='watch'
 left join lateral (select max(ends) filter(where starts is not null) expiry,count(*) n from public.employee_travel
 where employee_id=e.id and kind='visa' and not cancelled and (starts is null or starts<=(select d from today))) v on true
 where t.id is not null or nullif(trim(e.residency_no),'') is not null or e.residency_expiry is not null or v.n>0
)
select t.*,e.full_name,e.employee_no,e.nationality,e.passport_expiry,e.residency_expiry,
 case when t.cancelled then 'cancelled'
 when t.kind='ticket' then case when t.starts<d and coalesce(t.ends,t.starts)<d then 'past'
 when t.starts=d or t.ends=d then 'today' when t.starts<d then 'return' else 'upcoming' end
 when t.kind='visa' and t.starts>d then 'future'
 when x.deadline<d then 'expired'
 when x.deadline<=d+30 then 'soon'
 when t.ends is null or (t.kind='watch' and (e.passport_expiry is null or t.visa_expiry is null)) then 'missing'
 when t.kind='visa' and t.starts is null then 'missing'
 else 'valid' end as state, x.deadline
from entries t join public.employees e on e.id=t.employee_id cross join today
cross join lateral (select case when t.kind='watch' then least(e.passport_expiry,e.residency_expiry,t.visa_expiry)
 when t.kind='ticket' and t.starts<d then coalesce(t.ends,t.starts)
 when t.kind='ticket' then t.starts else t.ends end deadline) x
where public.personnel_register_allowed();
revoke all on public.employee_travel_register from public,anon;
grant select on public.employee_travel_register to authenticated;
notify pgrst,'reload schema';
commit;
