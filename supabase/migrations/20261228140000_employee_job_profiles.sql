-- Only after check_job_profiles.sql reports READY
begin;
create table public.employee_job_profiles (
 employee_id uuid not null references public.employees(id) on delete restrict,
 version integer not null check(version>0),
 effective date not null,
 employee_name text not null,
 employee_number text,
 position text not null,
 department text,
 supervisor text not null default '' check(length(supervisor)<=160),
 purpose text not null check(length(purpose)<=800 and purpose ~ '[^[:space:]]'),
 duties text not null check(length(duties)<=4000 and duties ~ '[^[:space:]]'),
 authority text not null default '' check(length(authority)<=1500),
 requirements text not null default '' check(length(requirements)<=1500),
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 primary key(employee_id,version)
);
alter table public.employee_job_profiles enable row level security;
revoke all on public.employee_job_profiles from public,anon,authenticated;
grant select,insert on public.employee_job_profiles to authenticated;
create policy personnel_job_version on public.employee_job_profiles for all to authenticated
 using (public.personnel_register_allowed() and exists(select from public.employees e where e.id=employee_job_profiles.employee_id))
 with check (public.personnel_register_allowed() and exists(select from public.employees e where e.id=employee_job_profiles.employee_id));
create function public.stamp_job_profile() returns trigger language plpgsql security invoker set search_path='' as $$
declare prev public.employee_job_profiles;
begin
 if not public.personnel_register_allowed() or auth.uid() is null then raise exception 'Not authorized'; end if;
 select e.full_name,e.employee_no,e.position,e.department_name into new.employee_name,new.employee_number,new.position,new.department
 from public.employees e where e.id=new.employee_id;
 if nullif(trim(new.position),'') is null then raise exception 'Missing position'; end if;
 select * into prev from public.employee_job_profiles where employee_id=new.employee_id order by version desc limit 1;
 if new.version<>coalesce(prev.version,0)+1 or new.effective<prev.effective then raise exception 'Stale job profile or earlier effective date'; end if;
 new.created_at:=now(); new.created_by:=auth.uid();
 return new;
end $$;
revoke all on function public.stamp_job_profile() from public,anon,authenticated;
create trigger stamp_job before insert on public.employee_job_profiles for each row execute function public.stamp_job_profile();
notify pgrst,'reload schema';
commit;
