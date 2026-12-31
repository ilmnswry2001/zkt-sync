begin;
do $$begin
 if not exists(select from pg_proc where oid=to_regprocedure('public.official_letters(jsonb)') and prosecdef
 and md5(btrim(replace(prosrc,chr(13),''), E' \n\t'))='d2204d5474369fde90eec5fc1f61230b') then raise exception 'Run check_letter_review_chain.sql and proceed only on READY';end if;
end$$;

-- Account delegations are confined to official letters. No changes to payroll or general roles.
create table erp_letters.routing(
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('department','director','all','hr_head','creator')),
 account uuid not null references public.profiles(id), department uuid references public.departments(id),
 check ((kind='department')=(department is not null)),assigned_by uuid not null, assigned_at timestamptz default now()
);
create unique index route_person on erp_letters.routing(account,kind) where department is null;
create unique index route_department on erp_letters.routing(account,department) where department is not null;
create unique index single_hr_head on erp_letters.routing(kind) where kind='hr_head';
create table erp_letters.routing_history(
 seq bigint generated always as identity primary key, actor uuid not null, at timestamptz not null default now(),
 operation text not null, entry jsonb not null, reason text not null);
revoke all on erp_letters.routing,erp_letters.routing_history from public,anon,authenticated;

create function erp_letters.eligible(u uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.profiles p join auth.users a on a.id=p.id where p.id=u and a.deleted_at is null
 and (a.banned_until is null or a.banned_until<=now()) and
 (coalesce(cardinality(p.allowed_sections),0)=0 or '/official-letters'=any(p.allowed_sections) or public.has_role(u,'admin')))
$$;
create function erp_letters.every_stage(u uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce(public.has_role(u,'admin'),false) or exists(select from erp_letters.routing r where r.account=u
 and (r.kind='all' or (r.kind='hr_head' and public.has_role(u,'hr'))))
$$;
create function erp_letters.creator(u uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce(public.has_role(u,'admin') or public.has_role(u,'hr') or public.has_form_role(u,'ceo'),false)
 or exists(select from public.department_managers where user_id=u)
 or exists(select from erp_letters.routing where account=u and kind='creator')
$$;
create function erp_letters.reviewer(u uuid,d uuid) returns boolean language sql stable set search_path='' as $$
 select erp_letters.every_stage(u) or case
 when exists(select from erp_letters.routing where kind in ('director','department') and department is not distinct from d)
 then exists(select from erp_letters.routing where kind in ('director','department') and account=u and department is not distinct from d)
 when d is null then coalesce(public.has_form_role(u,'ceo'),false)
 else exists(select from public.department_managers m where m.user_id=u and m.department_id=d) end
$$;
create or replace function erp_letters.manages(d uuid) returns boolean language sql stable security definer set search_path='' as $$
 select d is not null and erp_letters.reviewer(auth.uid(),d)
$$;
-- Same predicate for badges, inbox, detail and decision. A delegation never authorizes one's own payment.
create function erp_letters.can_act(h erp_letters.book,u uuid,d uuid) returns boolean language sql stable set search_path='' as $$
 select h.stage in ('manager','ceo') and h.author<>u and erp_letters.eligible(u)
 and not exists(select from erp_letters.item i join public.profiles p on p.employee_id=i.employee where p.id=u and i.book=h.id)
 and not (u=auth.uid() and exists(select from erp_letters.item i where i.book=h.id and i.employee=public.current_employee_id()))
 and case when h.stage='manager' then d is not null and erp_letters.reviewer(u,d)
 and exists(select from erp_letters.item i where i.book=h.id and i.dept=d)
 and not exists(select from erp_letters.event e where e.book=h.id and e.version=h.version and e.action='sign' and e.dept=d)
 else erp_letters.reviewer(u,null) and (erp_letters.every_stage(u) or not exists(
 select from erp_letters.event e where e.book=h.id and e.version=h.version and e.action='sign' and e.actor=u)) end
$$;
create function public.letter_routing(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a text:=p->>'action'; q text:=btrim(p->>'q'); target uuid:=(p->>'account')::uuid;
 route erp_letters.routing; reason text:=nullif(btrim(p->>'reason'),''); result jsonb;
begin
 if u is null or public.has_role(u,'admin') is not true or not erp_letters.eligible(u) then raise insufficient_privilege;end if;
 if a='accounts' then
 return coalesce((select jsonb_agg(to_jsonb(t)) from (
 select pr.id,coalesce(nullif(pr.full_name,''),pr.email,pr.id::text) name,pr.email,public.has_role(pr.id,'hr') hr,
 erp_letters.eligible(pr.id) enabled from public.profiles pr where concat_ws(' ',pr.full_name,pr.email) ilike '%'||q||'%' order by 2,pr.id limit 25)t),'[]');
 elsif a='departments' then
 return coalesce((select jsonb_agg(to_jsonb(t)) from (select d.id,d.name,
 (select string_agg(coalesce(pr.full_name,pr.email),'، ') from public.department_managers m join public.profiles pr on pr.id=m.user_id where m.department_id=d.id) manager
 from public.departments d where d.name ilike '%'||q||'%' order by d.name,d.id limit 25)t),'[]');
 elsif a='list' then
 select jsonb_build_object('rules',coalesce((select jsonb_agg(to_jsonb(t)) from (
 select r.id,r.kind,r.account,pr.full_name name,pr.email,d.name department,erp_letters.eligible(r.account) and (r.kind<>'hr_head' or public.has_role(r.account,'hr')) enabled
 from erp_letters.routing r join public.profiles pr on pr.id=r.account left join public.departments d on d.id=r.department
 order by r.assigned_at desc,r.id limit 20 offset greatest(0,(p->>'page')::int)*20)t),'[]'),
 'count',(select count(*) from erp_letters.routing),
 'history',(select jsonb_agg(to_jsonb(t)) from (select h.at,h.operation,h.reason,pr.full_name actor,ac.full_name name,h.entry->>'kind' kind from erp_letters.routing_history h join public.profiles pr on pr.id=h.actor join public.profiles ac on ac.id=(h.entry->>'account')::uuid order by h.seq desc limit 10)t))
 into result;return result;
 elsif a in ('add','remove') then
 if reason is null then raise exception 'سبب التغيير مطلوب';end if;
 perform pg_advisory_xact_lock(72653,1);
 if a='add' then
 if not erp_letters.eligible(target) then raise exception 'تحقق من تفعيل الحساب وإتاحة صفحة الكتب له';end if;
 if p->>'kind'='hr_head' and public.has_role(target,'hr') is not true then raise exception 'اختر حساب موارد بشرية';end if;
 insert into erp_letters.routing(account,kind,department,assigned_by) values(target,p->>'kind',(p->>'department')::uuid,u) returning * into strict route;
 else delete from erp_letters.routing where id=(p->>'id')::uuid returning * into strict route;end if;
 insert into erp_letters.routing_history(actor,operation,entry,reason) values(u,a,to_jsonb(route),reason);
 return 'true';
 else raise insufficient_privilege;end if;
end$$;
revoke all on function public.letter_routing(jsonb) from public,anon;
grant execute on function public.letter_routing(jsonb) to authenticated;

create or replace function public.official_letters(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); me uuid:=public.current_employee_id(); a text:=p->>'action';
 hr boolean:=coalesce(public.has_role(u,'admin') or public.has_role(u,'hr'),false);
 finance boolean:=hr or coalesce(public.has_role(u,'accountant'),false);
 ceo boolean:=coalesce(public.has_form_role(u,'ceo'),false);
 broad boolean:=finance or ceo;
 admin_user boolean:=coalesce(public.has_role(u,'admin'),false);
 can_create boolean;
 global_creator boolean;
 delegated boolean;
 audit_route jsonb;
 q text:=btrim(coalesce(p->>'q','')); reason text:=nullif(btrim(p->>'reason'),'');
 k uuid:=(p->>'id')::uuid; b erp_letters.book; x jsonb; z jsonb; emp record; f erp_letters.file;
 scoped boolean; can_sign boolean; own boolean;  dept_id uuid; z_date date; n int; op text; duplicate boolean;
begin
 if a in ('sign','approve','reject','return','submit','draft') then perform pg_advisory_xact_lock_shared(72653,1);end if;
 can_create:=erp_letters.creator(u);
 global_creator:=hr or ceo or exists(select from erp_letters.routing where kind='creator' and account=u);
 delegated:=erp_letters.reviewer(u,null);
 if a in ('people','draft','submit') and not can_create then raise insufficient_privilege;end if;
 if u is null or not exists(select from auth.users where id=u and deleted_at is null and (banned_until is null or banned_until<=now())) or not exists(select from public.profiles where id=u and (coalesce(cardinality(allowed_sections),0)=0 or '/official-letters'=any(allowed_sections) or public.has_role(u,'admin') or ('/payroll'=any(allowed_sections) and broad))) then raise insufficient_privilege;end if;
 if a='period' then
 if not finance and not ceo and me is null then raise insufficient_privilege; end if;
 select min(day::date) into z_date from generate_series((p->>'due')::date,(p->>'due')::date+interval '10 years', interval '1 month') day where not exists(select from public.payroll_runs where month=day::date and status in ('approved','paid'));
 return to_jsonb(z_date);
 elsif a='people' then
 return coalesce((select jsonb_agg(to_jsonb(t)) from (select e.id employee,e.employee_no emp_no,e.full_name name,e.position,d.name department,e.department_id dept
 from public.employees e join public.departments d on d.id=e.department_id
 where (global_creator or exists(select from public.department_managers m where m.department_id=e.department_id and m.user_id=u))
 and (e.full_name ilike '%'||q||'%' or e.employee_no=q) order by (e.id=me) desc nulls last,e.full_name limit 25)t),'[]');
 elsif a='legacy' then
 if not finance or coalesce(jsonb_array_length(p->'rows'),0) not between 1 and 500 then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(72652,1);
 for x in select value from jsonb_array_elements(p->'rows') loop
 select id into strict dept_id from public.employees where employee_no=x->>'number';
 if dept_id=me or exists(select from erp_letters.item i join erp_letters.book h on h.id=i.book where i.employee=dept_id and h.due=(x->>'month')::date and h.kind=x->>'kind' and i.amount=(x->>'amount')::bigint and h.stage in ('posted','approved','paid')) then raise exception 'تسوية تتطلب مطابقة يدوية';end if;
 if extract(day from (x->>'month')::date)<>1 or (x->>'amount') !~ '^[0-9]+$' then raise exception 'راجع التاريخ والمبلغ';end if;
 insert into erp_letters.legacy(employee,due,kind,amount,ref,actor) values(dept_id,(x->>'month')::date,x->>'kind',(x->>'amount')::bigint,btrim(x->>'ref'),u);
 end loop;return 'true';
 elsif a='alerts' then
 with waiting as (select h.id,h.changed from erp_letters.book h where (h.author=u and h.stage='returned' and can_create)
 or (h.stage in ('manager','ceo') and exists(select from erp_letters.item i where i.book=h.id and erp_letters.can_act(h,u,i.dept))))
 select jsonb_build_object('count',count(*),'rows',(select jsonb_agg(to_jsonb(w)) from (select * from waiting order by changed desc limit 1)w)) into z from waiting;return z;
 elsif a='list' then
 with visible as (
 select h.id,h.serial,h.title,h.kind,h.due,h.target,h.stage,h.author,h.changed,i.employee,i.name,i.emp_no,i.amount,i.department,i.dept,h.separate,
 erp_letters.can_act(h,u,i.dept) as waiting
 from erp_letters.book h join erp_letters.item i on i.book=h.id
 where (h.author=u or (h.stage<>'draft' and (broad or (delegated and h.stage='ceo') or (erp_letters.manages(i.dept) and (h.stage='manager' or exists(select from public.department_managers dm where dm.department_id=i.dept and dm.user_id=u))))))
 and ((not coalesce((p->>'payroll')::boolean,false) or h.kind<>'memo')
 and (nullif(p->>'month','') is null or h.due=(p->>'month')::date)
 and (nullif(p->>'kind','') is null or h.kind=p->>'kind')
 and (nullif(p->>'employee','') is null or i.employee=(p->>'employee')::uuid) and (q='' or concat_ws(' ',i.name,i.emp_no,h.title,h.serial) ilike '%'||q||'%')
 and i.department ilike '%'||coalesce(p->>'department','')||'%')
 ), grouped as (
 select id,serial,title,kind,due,target,stage,author,changed,min(name) name,count(*) qty,sum(amount) amount,
 bool_or(waiting) or (author=u and stage='returned' and can_create) as pending
 from visible v group by id,serial,title,kind,due,target,stage,author,changed
 ), scoped_rows as (select * from grouped where case when p->>'tab'='tracking' then admin_user and stage in ('manager','ceo') when p->>'tab'='pending' then pending when p->>'tab'='sent' then author=u when p->>'tab'='incoming' then author<>u when p->>'tab'='archive' then stage in ('approved','posted','paid','rejected') else true end),
 filtered as (select * from scoped_rows where nullif(p->>'stage','') is null or stage=any(string_to_array(p->>'stage',','))),
 page as (select * from filtered order by changed desc,id limit 20 offset greatest(0,coalesce((p->>'page')::int,0))*20)
 select jsonb_build_object('rows',case when p->>'export'='true' then coalesce((select jsonb_agg(to_jsonb(v) order by v.changed desc,v.id,v.employee) from visible v join filtered t using(id)),'[]') else coalesce((select jsonb_agg(to_jsonb(t) order by t.changed desc,t.id) from page t),'[]') end,'count',(select count(*) from filtered),'finance',finance,'canCreate',can_create,'admin',admin_user,
 'total',(select sum(amount) from filtered),'stats',(select jsonb_object_agg(stage,total) from (select stage,sum(amount) total from scoped_rows group by stage)t)) into z;
 return z;
 end if;
 if k is not null then
 if a in ('detail','file','revision') then select * into strict b from erp_letters.book where id=k;
 else select * into strict b from erp_letters.book where id=k for update;
 if (p->>'version')::int is distinct from b.version then raise exception 'حدّث إصدار الكتاب';end if;end if;
 own:=b.author=u;
 scoped:=not (own or broad or (delegated and b.stage='ceo') or (erp_letters.every_stage(u) and b.stage='manager'));
 if scoped and (b.stage='draft' or not exists(select from erp_letters.item where book=k and erp_letters.manages(dept) and (b.stage='manager' or exists(select from public.department_managers dm where dm.department_id=dept and dm.user_id=u)))) or (b.stage='draft' and not own) then raise insufficient_privilege;end if;
 can_sign:=not own and not exists(select from erp_letters.item where book=k and employee=me);
 if a='detail' then
 select exists(select from erp_letters.item i join erp_letters.legacy h on h.employee=i.employee and h.kind=b.kind and h.due=b.due and h.amount=i.amount where i.book=k and (not scoped or erp_letters.manages(i.dept))) into duplicate;
 if admin_user and b.stage in ('manager','ceo') then
 select jsonb_agg(jsonb_build_object('department',s.label,'reviewers',coalesce((
 select jsonb_agg(jsonb_build_object('name',coalesce(pr.full_name,pr.email,pr.id::text),'reason',
 case when pr.id=b.author then 'مقدم الكتاب'
 when exists(select from erp_letters.item where book=k and employee=pr.employee_id) then 'مستفيد من الكتاب'
 when not erp_letters.eligible(pr.id) then 'الحساب موقوف أو لا يملك صفحة الكتب'
 when erp_letters.can_act(b,pr.id,s.dept) then null else 'تعارض توقيع سابق' end) order by pr.full_name)
 from public.profiles pr where erp_letters.reviewer(pr.id,s.dept)),'[]'))) into audit_route
 from (select distinct i.dept,i.department label from erp_letters.item i where i.book=k and b.stage='manager' and not exists(select from erp_letters.event e where e.book=k and e.version=b.version and e.action='sign' and e.dept=i.dept)
 union all select null::uuid,'الإدارة النهائية' where b.stage='ceo')s;
 end if;
 return jsonb_build_object('routing',audit_route,'own',own,'beneficiary',exists(select from erp_letters.item where book=k and employee=me),'doc',erp_letters.doc(b,scoped),'final',case when not scoped then b.final_doc end,'legacy',duplicate,
 'edit',can_create and own and b.stage in ('draft','returned'),'returnable',hr and can_sign and b.stage in ('manager','ceo'),
 'departments',(select jsonb_agg(distinct i.dept) from erp_letters.item i where i.book=k and b.stage='manager' and erp_letters.can_act(b,u,i.dept)),
 'approve',b.stage='ceo' and erp_letters.can_act(b,u,null),
 'pay',finance and can_sign and b.separate and b.stage='approved' and not exists(select from erp_letters.event where book=k and actor=u and action='approve'),
 'limited',scoped);
 elsif a='revision' and not scoped then return (select revision from erp_letters.event where book=k and id=(p->>'event')::bigint);
 elsif a='file' and not scoped then select * into strict f from erp_letters.file where book=k and id=(p->>'file')::uuid;
 return jsonb_build_object('mime',f.mime,'data',encode(f.content,'base64'),'filename',f.filename);
 end if;
 end if;
 if a in ('draft','submit') then
 if a='submit' and p->>'kind'<>'memo' and not (p->>'separate')::boolean and exists(select from public.payroll_runs where month=(p->>'target')::date and status in ('approved','paid')) then raise exception 'شهر الصرف مغلق. اختر شهراً مفتوحاً مع إبقاء الاستحقاق الأصلي';end if;
 if (p->>'target')::date<(p->>'due')::date then raise exception 'شهر الصرف يسبق الاستحقاق';end if;
 if k is not null then
 if not own or b.stage not in ('draft','returned') then raise insufficient_privilege;end if;
 delete from erp_letters.item where book=k;
 else
 insert into erp_letters.book(author,request_id,stage,kind,title,subject,body,destination,issued,due,target,separate)
 values(u,(p->>'request')::uuid,'draft','memo','','','','',current_date,date_trunc('month',now()),date_trunc('month',now()),false)
 returning id into k;
 end if;
 update erp_letters.book set version=coalesce(b.version,0)+1,stage=case when a='draft' then 'draft' else 'manager' end,
 organization=coalesce(b.organization,nullif(btrim(p->>'organization'),'')), title=btrim(p->>'title'),subject=btrim(p->>'subject'),destination=btrim(p->>'destination'),body=btrim(p->>'body'),notes=p->>'notes',kind=p->>'kind',
 issued=(p->>'issued')::date,due=(p->>'due')::date,target=(p->>'target')::date,separate=(p->>'separate')::boolean,changed=now()
 where id=k returning * into b;
 if char_length(b.title)>160 or char_length(b.body)>4000 or char_length(b.subject)>160 or char_length(b.notes)>600 or least(length(b.title),length(b.subject),length(b.body),length(b.destination))=0 or coalesce(jsonb_array_length(p->'items'),0) not between 1 and 500 or (b.separate and (not finance or b.kind='memo')) then raise exception 'تحقق من بيانات الكتاب وصلاحية الصرف';end if;
 for x in select value from jsonb_array_elements(p->'items') loop
 select e.*,d.name dept_name into strict emp from public.employees e join public.departments d on d.id=e.department_id where e.id=(x->>'employee')::uuid;
 if not global_creator and not exists(select from public.department_managers m where m.user_id=u and m.department_id=emp.department_id) then raise insufficient_privilege;end if;
 if length(x->>'note')>160 then raise exception 'الملاحظة طويلة';end if;
 if b.kind<>'memo' and (coalesce(x->>'amount','') !~ '^[0-9]{1,10}$' or (x->>'amount')::bigint=0) then raise exception 'المبلغ المطلوب عدد صحيح موجب';end if;
 insert into erp_letters.item values(k,emp.id,emp.department_id,emp.employee_no,emp.full_name,emp.position,emp.dept_name,case when b.kind='memo' then 0 else (x->>'amount')::bigint end,x->>'note');
 end loop;
 if a='submit' and (exists(select from erp_letters.item i where i.book=k and not exists(
 select from public.profiles pr where erp_letters.can_act(b,pr.id,i.dept)))
 or not exists(select from public.profiles pr where pr.id<>u and erp_letters.reviewer(pr.id,null) and erp_letters.eligible(pr.id)
 and not exists(select from erp_letters.item where book=k and employee=pr.employee_id))) then
 raise exception 'لا يوجد مراجع مستقل متاح. اطلب من مدير النظام ضبط سلسلة الموافقات';end if;
 if jsonb_array_length(p->'files')>4 then raise exception 'أربعة مرفقات كحد أقصى';end if;
 for x in select value from jsonb_array_elements(p->'files') loop
 if x->>'id' is not null then
 insert into erp_letters.file(book,version,filename,mime,content) select k,b.version,filename,mime,content from erp_letters.file where book=k and version=b.version-1 and id=(x->>'id')::uuid;
 if not found then raise insufficient_privilege;end if;
 else
 if length(x->>'filename')>255 or x->>'mime' not in ('application/pdf','image/jpeg','image/png') then raise exception 'نوع الملف غير مدعوم';end if;
 insert into erp_letters.file(book,version,filename,mime,content) values(k,b.version,x->>'filename',x->>'mime',decode(x->>'data','base64'));
 end if;end loop;
 insert into erp_letters.event(book,version,action,actor,signer,revision) values(k,b.version,a,u,erp_letters.signer(),erp_letters.doc(b,false));
 return to_jsonb(k);
 end if;

 if k is null or can_sign is not true then raise insufficient_privilege;end if;
 if a='pay' then
 if not finance or b.stage<>'approved' or not b.separate or reason is null or exists(select from erp_letters.event where book=k and action='approve' and actor=u) then raise insufficient_privilege;end if;
 update erp_letters.book set stage='paid',payment_ref=reason,changed=now() where id=k;
 elsif a in ('sign','approve','return','reject') and b.stage in ('manager','ceo') then
 dept_id:=(p->>'dept')::uuid;
 if a='return' and hr then dept_id:=null;
 elsif erp_letters.can_act(b,u,dept_id) is not true or (b.stage='manager' and a='approve') or (b.stage='ceo' and a='sign') then raise insufficient_privilege;
 elsif b.stage='ceo' then dept_id:=null;end if;
 if a in ('return','reject') then
 if reason is null then raise exception 'السبب مطلوب';end if;
 update erp_letters.book set stage=case when a='return' then 'returned' else 'rejected' end,changed=now() where id=k;
 elsif a='sign' then
 update erp_letters.book set stage=case when exists(select from erp_letters.item i where i.book=k and i.dept<>dept_id and not exists(select from erp_letters.event e where e.book=k and e.version=b.version and e.action='sign' and e.dept=i.dept)) then 'manager' else 'ceo' end,changed=now() where id=k;
 elsif a='approve' then
 if exists(select from erp_letters.item i left join public.employees e on e.id=i.employee where i.book=k and i.dept is distinct from e.department_id) then raise exception 'تغيّر القسم، أعد للمراجعة';end if;
 if exists(select from erp_letters.item i where i.book=k and not exists(select from erp_letters.event ev where ev.book=k and ev.version=b.version and ev.action='sign' and ev.dept=i.dept)) then raise insufficient_privilege;end if;
 if b.kind<>'memo' then
 if not coalesce((p->>'reconciled')::boolean,false) then raise exception 'تحقق من تسويات Excel قبل الاعتماد';end if;
 perform pg_advisory_xact_lock(72652,1);
 if exists(select from erp_letters.item i join erp_letters.legacy h on h.employee=i.employee and h.kind=b.kind and h.due=b.due and h.amount=i.amount where i.book=k)
 or exists(select from erp_letters.item i join erp_letters.item j on j.employee=i.employee and j.amount=i.amount join erp_letters.book h on h.id=j.book where i.book=k and h.id<>k and h.due=b.due and h.kind=b.kind and h.stage in ('approved','posted','paid') and h.subject=b.subject)
 then raise exception 'تسوية سابقة محتملة، راجع المرجع قبل الصرف';end if;
 if not b.separate then
 perform pg_advisory_xact_lock(72651,b.target-date '2000-01-01');
 if exists(select from public.payroll_runs where month=b.target and status in ('approved','paid')) then raise exception 'شهر الصرف مغلق، أعد الكتاب لاختيار فترة مفتوحة';end if;
 insert into public.salary_additions(employee_id,month,kind,description,amount,created_by,letter_id)
 select employee,b.target,b.kind,b.title||' · '||b.due,amount,u,k from erp_letters.item where book=k;
 end if; end if;
 update erp_letters.book set stage='approved',changed=now() where id=k returning * into b;
 end if;
 else raise insufficient_privilege;end if;
 insert into erp_letters.event(book,version,action,actor,signer,dept,reason) values(k,b.version,a,u,erp_letters.signer(),dept_id,case when a='approve' and b.kind<>'memo' then 'تم تدقيق التسويات السابقة · '||coalesce(reason,'') else reason end);
 if a='approve' then
 update erp_letters.book set final_doc=erp_letters.doc(b,false) where id=k;
 if not b.separate and b.kind<>'memo' then
 update erp_letters.book set stage='posted' where id=k;
 insert into erp_letters.event(book,version,action,actor,signer,reason) values(k,b.version,'post',u,erp_letters.signer(),b.target::text);
 end if;end if;
 return to_jsonb(k);
end$$;
revoke all on function public.official_letters(jsonb) from public,anon;
grant execute on function public.official_letters(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
