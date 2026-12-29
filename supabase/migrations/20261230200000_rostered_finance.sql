begin;
do $$begin if not (to_regprocedure('public.decide_daily_inventory(date,uuid,text,text,text)') is not null and to_regprocedure('public.daily_inventory_access(boolean)') is not null and to_regprocedure('public.project_verified_execution(date)') is not null and to_regprocedure('public.site_material_issue_costs(uuid,date,date)') is not null and to_regclass('public.site_ctr_budgets') is not null and to_regclass('public.daily_inventory_decisions') is not null) then raise exception 'Review finance prerequisites';end if;end$$;
-- Preserve the existing decision engine, its locks, permissions and snapshot contract.
create table public.inventory_roster_decisions(
 decision_id bigint primary key references public.daily_inventory_decisions(id),
 operating_day date not null, site_id uuid not null,
 unique(decision_id,operating_day,site_id)
);
create table public.inventory_day_people(
 decision_id bigint not null, operating_day date not null, site_id uuid not null,
 specialty_id uuid not null, employee_id uuid not null, current_entry boolean not null default true,
 primary key(decision_id,employee_id),
 foreign key(decision_id,operating_day,site_id) references public.inventory_roster_decisions(decision_id,operating_day,site_id)
);
create unique index inventory_one_day_one_employee on public.inventory_day_people(operating_day,employee_id) where current_entry;
alter table public.inventory_roster_decisions enable row level security;
alter table public.inventory_day_people enable row level security;
revoke all on public.inventory_roster_decisions,public.inventory_day_people from public,anon,authenticated;
revoke execute on function public.decide_daily_inventory(date,uuid,text,text,text) from authenticated,public,anon;
create function public.decide_rostered_inventory(p_day date,p_site uuid,p_token text,p_outcome text,p_reason text,p_people jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare did bigint; saved jsonb; roster jsonb;
begin
 if public.daily_inventory_access(true) is not true then raise insufficient_privilege;end if;
 if p_day is null or p_site is null then raise exception 'حدد الموقع ويوم العمل';end if;
 perform pg_advisory_xact_lock(hashtextextended('inventory-day:'||p_day::text,0));
 did:=public.decide_daily_inventory(p_day,p_site,p_token,p_outcome,p_reason);
 if p_outcome='returned' then return did;end if;
 select snapshot into strict saved from public.daily_inventory_decisions where id=did and outcome='approved' and operating_day=p_day and site_id=p_site;
 if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people)>20000
 or jsonb_typeof(saved->'items') is distinct from 'array' then raise exception 'راجع قائمة الأفراد';end if;
 -- Resolve stable identities only. Keep the roster out of financial and site read RPCs.
 with submitted as (select distinct cid,number from jsonb_to_recordset(p_people) as x(cid uuid,number text)),
 resolved as (select s.cid,s.number,(array_agg(e.id))[1] as emp,count(e.id) matches from submitted s
 left join public.employees e on e.employee_no=s.number group by s.cid,s.number)
 select coalesce(jsonb_agg(to_jsonb(r)),'[]') into roster from resolved r;
 if exists(select from jsonb_to_recordset(roster) x(cid uuid,number text,emp uuid,matches int)
    where matches<>1 or cid is null or nullif(btrim(number),'') is null) then
   raise exception 'رقم وظيفي غير مطابق أو غير فريد. راجع القائمة';end if;
 if exists(select from jsonb_to_recordset(roster) x(emp uuid) group by emp having count(*)>1) then
    raise exception 'موظف مكرر بين تخصصين في يوم واحد';end if;
 if exists(
   with actual as (select cid,count(*) n from jsonb_to_recordset(roster) x(cid uuid) group by cid),
   required as (select cid,actual from jsonb_to_recordset(saved->'items') x(cid uuid,actual int))
   select from required r full join actual a on a.cid=r.cid where r.cid is null or r.actual is distinct from coalesce(a.n,0)
 ) then raise exception 'عدد الموظفين الفريدين لا يطابق الجرد لكل تخصص';end if;
 if exists(select from (select distinct on(site_id) id from public.daily_inventory_decisions
   where operating_day=p_day and site_id<>p_site and outcome='approved' and amount_iqd>0 order by site_id,id desc) old
   where not exists(select from public.inventory_roster_decisions s where s.decision_id=old.id)) then
   raise exception 'يوجد اعتماد قديم لموقع آخر بلا كشف أسماء. يلزم تدقيق اليوم قبل إضافة كلفة';end if;
 insert into public.inventory_roster_decisions values(did,p_day,p_site);
 update public.inventory_day_people set current_entry=false where site_id=p_site and operating_day=p_day and current_entry;
 begin
 insert into public.inventory_day_people(decision_id,operating_day,site_id,specialty_id,employee_id)
 select did,p_day,p_site,cid,emp from jsonb_to_recordset(roster) x(cid uuid,emp uuid);
 exception when unique_violation then raise exception 'موظف محسوب في موقع آخر لنفس يوم العمل. راجع الإسناد';end;
 return did;
end $$;

-- Latest explicit approval wins. A later return or changed source never reprices a prior decision.
create function public.approved_project_labor(p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if (public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr')) is not true then raise insufficient_privilege;end if;
 return (with latest as (
 select distinct on(d.site_id) d.* from public.daily_inventory_decisions d where d.operating_day=p_day and d.outcome='approved' order by d.site_id,d.id desc)
 select coalesce(jsonb_agg(jsonb_build_object('site',l.site_id,'decision',l.id::text,'amount',l.amount_iqd,
 'final',l.snapshot->>'final_id','verified',s.decision_id is not null,'items',(select jsonb_agg(jsonb_build_object('name',i.specialty,'count',i.actual,'dailyRate',i.rate,'planned',i.planned,'cost',i.line_cost))
 from jsonb_to_recordset(l.snapshot->'items') i(specialty text,actual int,rate numeric,planned int,line_cost numeric)))),'[]')
 from latest l left join public.inventory_roster_decisions s on s.decision_id=l.id);
end $$;

create function public.read_approved_project_financials(p_site_id uuid,p_start date,p_end date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if (public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr')) is not true then raise insufficient_privilege;end if;
 if p_site_id is null or p_end is null or p_start>p_end then raise exception 'حدد الموقع والفترة';end if;
 with latest as (
   select distinct on(d.operating_day) d.operating_day as day,d.id,d.amount_iqd,d.snapshot,d.report_id
   from public.daily_inventory_decisions d where d.site_id=p_site_id and d.operating_day<=p_end and d.outcome='approved'
   order by d.operating_day,d.id desc
 ), approvals as (
   select l.*,p_start is null or day>=p_start as in_period,s.decision_id is not null as verified,
   r.id is distinct from l.report_id or r.updated_at is distinct from (l.snapshot#>>'{report,updated_at}')::timestamptz as changed
   from latest l left join public.inventory_roster_decisions s on s.decision_id=l.id
   left join public.site_daily_reports r on r.site_id=p_site_id and r.report_date=l.day
 ), crew as (
   select i.specialty as name,i.rate,sum(i.actual) as period_count,sum(i.line_cost) as cost
   from approvals a cross join lateral jsonb_to_recordset(a.snapshot->'items') i(specialty text,rate numeric,actual int,line_cost numeric)
   where a.in_period group by i.specialty,i.rate
 ), pending as (
   select r.report_date as day,exists(select from regexp_split_to_table(coalesce(r.notes,''),E'\n') n where btrim(n,E' \t\r')='تم الاعتماد آلياً من مطابقة البصمة') as biometric
   from public.site_daily_reports r where r.site_id=p_site_id and r.report_date<=p_end
   and not exists(select from latest l where l.day=r.report_date)
 ), materials as (
   select coalesce(sum(m.cost) filter(where p_start is null or m.movement_date>=p_start),0) period_cost,
   coalesce(sum(m.cost),0) cumulative_cost,
   count(*) filter(where m.unit_cost is null and m.quantity>0 and (p_start is null or m.movement_date>=p_start)) period_unpriced,
   count(*) filter(where m.unit_cost is null and m.quantity>0) cumulative_unpriced
   from public.site_material_issue_costs(p_site_id,null,p_end) m
 )
 select jsonb_build_object('budget',(select budget_iqd from public.site_ctr_budgets where site_id=p_site_id),
   'canEditBudget',public.is_admin(auth.uid()),'materials',to_jsonb(materials),'syncedAt',now(),
   'crew',coalesce((select jsonb_agg(to_jsonb(c) order by c.name,c.rate) from crew c),'[]'),
   'approvedReports',(select count(*) from approvals where in_period),
   'fixedLabor',coalesce((select sum(amount_iqd) from approvals where in_period),0),
   'cumulativeFixedLabor',coalesce((select sum(amount_iqd) from approvals),0),
   'unverified',(select count(*) from approvals where not verified),
   'changed',(select count(*) from approvals where changed),
   'pendingTotal',(select count(*) from pending),
   'pending',coalesce((select jsonb_agg(to_jsonb(p) order by p.day desc) from pending p where p_start is null or day>=p_start),'[]'),
   'days',coalesce((select jsonb_agg(jsonb_build_object('day',day,'id',id::text,'amount',amount_iqd,'verified',verified,'changed',changed) order by day desc) from approvals where in_period),'[]')
 ) into result from materials;
 return result;
end $$;
revoke all on function public.decide_rostered_inventory(date,uuid,text,text,text,jsonb), public.approved_project_labor(date), public.read_approved_project_financials(uuid,date,date) from public,anon;
grant execute on function public.decide_rostered_inventory(date,uuid,text,text,text,jsonb), public.approved_project_labor(date), public.read_approved_project_financials(uuid,date,date) to authenticated;
create function public.can_review_inventory_roster() returns boolean language sql stable security definer set search_path='' as $$select public.daily_inventory_access(true)$$;
revoke execute on function public.can_review_inventory_roster() from public,anon;
grant execute on function public.can_review_inventory_roster() to authenticated;
create function public.inventory_candidate_numbers(p_day date,p_site uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with candidate as (
  select l.employee_id,trim(l.role_label) specialty from public.daily_workshop_report_lines l
  join public.daily_workshop_reports r on r.id=l.report_id
  where r.report_date=p_day and l.attended and coalesce(l.site_id,r.work_site_id)=p_site
  union
  select e.id,trim(g->>'specialty') from public.site_work_plans p
  cross join lateral jsonb_array_elements(p.assigned_staff) g
  cross join lateral jsonb_array_elements(g->'employees') m
  join public.employees e on e.id::text=m->>'id'
  join public.project_verified_execution(p_day) v on v.employee_id=e.id and not v.conflicting
  where p.site_id=p_site and p.request_date=p_day and p.status='finalized'
    and v.site_id=p_site
    and not exists(select from public.daily_workshop_report_lines l join public.daily_workshop_reports r on r.id=l.report_id
      where r.report_date=p_day and l.attended and l.employee_id=e.id)
 )
 select coalesce(jsonb_agg(jsonb_build_object('number',e.employee_no,'specialty',c.specialty) order by e.employee_no),'[]')
 from candidate c join public.employees e on e.id=c.employee_id
 where public.can_review_inventory_roster() and nullif(trim(e.employee_no),'') is not null
$$;
revoke execute on function public.inventory_candidate_numbers(date,uuid) from public,anon;
grant execute on function public.inventory_candidate_numbers(date,uuid) to authenticated;

notify pgrst,'reload schema';
commit;