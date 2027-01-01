begin;
-- Change the detail projection only. Retain grants, locking and all decision predicates.
do $migration$
declare
 source text;
 previous text:=$old$ if admin_user and b.stage in ('manager','ceo') then
 select jsonb_agg(jsonb_build_object('department',s.label,'reviewers',coalesce((
 select jsonb_agg(jsonb_build_object('name',coalesce(pr.full_name,pr.email,pr.id::text),'reason',
 case when pr.id=b.author then 'مقدم الكتاب'
 when exists(select from erp_letters.item where book=k and employee=pr.employee_id) then 'مستفيد من الكتاب'
 when not erp_letters.eligible(pr.id) then 'الحساب موقوف أو لا يملك صفحة الكتب'
 when erp_letters.can_act(b,pr.id,s.dept) then null else 'تعارض توقيع سابق' end) order by pr.full_name)
 from public.profiles pr where erp_letters.reviewer(pr.id,s.dept)),'[]'))) into audit_route
 from (select distinct i.dept,i.department label from erp_letters.item i where i.book=k and b.stage='manager' and not exists(select from erp_letters.event e where e.book=k and e.version=b.version and e.action='sign' and e.dept=i.dept)
 union all select null::uuid,'الإدارة النهائية' where b.stage='ceo')s;
 end if;$old$;
 updated text:=$new$ if b.stage in ('manager','ceo') then
 select jsonb_agg(jsonb_build_object('department',s.label,'reviewers',coalesce((
 select jsonb_agg(jsonb_build_object('name',coalesce(nullif(btrim(pr.full_name),''),'مراجع مخوّل'),'reason',
 case when pr.id=b.author then 'مقدم الكتاب'
 when exists(select from erp_letters.item where book=k and employee=pr.employee_id) then 'مستفيد من الكتاب'
 when not erp_letters.eligible(pr.id) then 'الحساب موقوف أو لا يملك صفحة الكتب'
 when erp_letters.can_act(b,pr.id,s.dept) then null else 'تعارض توقيع سابق' end) order by pr.full_name)
 from public.profiles pr where erp_letters.reviewer(pr.id,s.dept) and (admin_user or erp_letters.can_act(b,pr.id,s.dept))),'[]'))) into audit_route
 from (select distinct i.dept,i.department label from erp_letters.item i where i.book=k and b.stage='manager' and (not scoped or erp_letters.manages(i.dept)) and not exists(select from erp_letters.event e where e.book=k and e.version=b.version and e.action='sign' and e.dept=i.dept)
 union all select null::uuid,'الإدارة النهائية' where b.stage='ceo')s;
 end if;$new$;
begin
 select replace(prosrc,chr(13),'') into source from pg_proc
 where oid=to_regprocedure('public.official_letters(jsonb)') and prosecdef;
 if md5(btrim(source,E' \n\t')) is distinct from '9b9103efbcb1d4fd7b7cbce1a0879b3b' then
  raise exception 'Run check_letter_two_steps.sql and continue only on READY';
 end if;
 source:=replace(source,previous,updated);
 if md5(btrim(source,E' \n\t')) is distinct from 'e7004db8d271148e4fb138d59e662d78' then raise exception 'Unexpected letter definition';end if;
 execute format('create or replace function public.official_letters(p jsonb) returns jsonb language plpgsql security definer set search_path=%L as %L','',source);
end $migration$;
notify pgrst,'reload schema';
commit;
