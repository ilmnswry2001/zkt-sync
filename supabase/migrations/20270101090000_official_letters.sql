begin;
create schema erp_letters;
revoke all on schema erp_letters from public,anon,authenticated;
create table erp_letters.book(
 id uuid primary key default gen_random_uuid(), serial bigint generated always as identity unique,
 author uuid not null, request_id uuid not null, unique(author,request_id),
 version int not null default 1, stage text not null check(stage in ('draft','manager','ceo','returned','rejected','approved','posted','paid')),
 kind text not null check(kind in ('bonus','difference','other','memo')),
 organization text, title text not null, subject text not null, body text not null, destination text not null, notes text,
 issued date not null, due date not null, target date not null, separate boolean not null,
 created timestamptz default now(), changed timestamptz default now(), final_doc jsonb,
 payment_ref text unique, paid_run uuid references public.payroll_runs(id),
 check(due=date_trunc('month',due)::date and target=date_trunc('month',target)::date and target>=due)
);
create table erp_letters.item(
 book uuid references erp_letters.book, employee uuid references public.employees(id), dept uuid not null,
 emp_no text, name text not null, position text, department text not null,
 amount bigint not null check(amount between 0 and 9999999999), note text,
 primary key(book,employee)
);
create index on erp_letters.book(stage,changed desc);
create index on erp_letters.item(dept,book);
create index on erp_letters.item(employee,amount);
create table erp_letters.event(
 id bigint generated always as identity primary key,book uuid references erp_letters.book, version int not null,
 action text not null, actor uuid not null, signer text not null, at timestamptz not null default clock_timestamp(),
 dept uuid, reason text, revision jsonb
);
create index on erp_letters.event(book,version,actor);
create unique index one_manager_per_version on erp_letters.event(book,version,dept) where action='sign';
create table erp_letters.file(
 id uuid primary key default gen_random_uuid(), book uuid references erp_letters.book, version int not null,
 filename text not null, mime text not null, content bytea not null check(octet_length(content) between 1 and 4194304)
);
create table erp_letters.legacy(
 employee uuid references public.employees(id),due date,kind text not null check(kind in ('bonus','difference','other')),
 amount bigint not null check(amount>0),ref text not null check(length(btrim(ref))>0),actor uuid not null,at timestamptz default now(),
 primary key(employee,ref,kind,due)
);
revoke all on all tables in schema erp_letters from public,anon,authenticated;
alter table public.salary_additions add column letter_id uuid references erp_letters.book(id);
create unique index addition_per_letter on public.salary_additions(letter_id,employee_id) where letter_id is not null;

create function erp_letters.manages(d uuid) returns boolean language sql stable security definer set search_path='' as $$
 select (public.has_role(auth.uid(),'department_manager') or public.has_form_role(auth.uid(),'dept_manager'))
 and exists(select from public.department_managers where department_id=d and user_id=auth.uid())
$$;
create function erp_letters.signer() returns text language sql stable set search_path='' as $$
 select coalesce((select nullif(trim(full_name),'') from public.profiles where id=auth.uid()),auth.uid()::text)
$$;
create function erp_letters.doc(b erp_letters.book,scope_only boolean) returns jsonb language sql stable set search_path='' as $$
 select (to_jsonb(b)-'final_doc'-'request_id') || jsonb_build_object(
 'ref','ERP-'||to_char(b.created at time zone 'Asia/Baghdad','YYYY')||'-'||b.serial,
 'items',(select jsonb_agg(to_jsonb(i) order by department,name,employee) from erp_letters.item i where i.book=b.id and (not scope_only or erp_letters.manages(i.dept))),
 'events',(select jsonb_agg(to_jsonb(e)-'revision' order by id) from erp_letters.event e where e.book=b.id and (not scope_only or e.dept is null or erp_letters.manages(e.dept))),
 'files',(select jsonb_agg(jsonb_build_object('id',id,'filename',filename,'mime',mime)) from erp_letters.file where book=b.id and version=b.version and not scope_only))
$$;
-- Linked rows may only be posted by the definer during the signed transaction.
create function erp_letters.guard_addition() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op<>'INSERT' and old.letter_id is not null then raise exception 'إضافة مرتبطة بكتاب معتمد'; end if;
 if tg_op<>'DELETE' and new.letter_id is not null and
 (tg_op<>'INSERT' or current_user<>pg_get_userbyid((select relowner from pg_class where oid='erp_letters.book'::regclass))) then raise insufficient_privilege; end if;
 if tg_op='DELETE' then return old; end if; return new;
end$$;
create trigger locked_letter before insert or update or delete on public.salary_additions for each row execute function erp_letters.guard_addition();

create function erp_letters.run_check() returns trigger language plpgsql security definer set search_path='' as $$
declare b erp_letters.book;
begin
 if tg_op<>'INSERT' and old.status in ('approved','paid') and exists(select from erp_letters.book where target=old.month and stage in ('posted','paid')) then
  if tg_op='DELETE' or new.month<>old.month or new.status not in ('approved','paid') or (old.status='paid' and new is distinct from old) then raise exception 'مسير مرتبط بكتاب معتمد';end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 if new.status not in ('approved','paid') then return new;end if;
 perform pg_advisory_xact_lock(72651,new.month-date '2000-01-01');
 for b in select * from erp_letters.book where target=new.month and stage='posted' for update loop
  if exists(select from erp_letters.item i left join public.payroll_run_lines l on l.payroll_run_id=new.id and l.employee_id=i.employee
    where i.book=b.id and (l.id is null or not coalesce((l.calculation_snapshot->'letterIds') ? b.id::text,false)
    or l.additions_amount is distinct from (select sum(a.amount) from public.salary_additions a where a.employee_id=i.employee and a.month=new.month)
    or l.net_amount<>greatest(0,l.base_amount+l.overtime_amount+l.additions_amount-l.deductions_amount-l.advance_deduction)))
    then raise exception 'تغيّر الملحق أو الصافي. حدّث المسير واحفظه مجدداً'; end if;
  if new.status='paid' then
   if tg_op='INSERT' or old.status<>'approved' or new.paid_at is null or new.paid_by is distinct from auth.uid() then raise insufficient_privilege;end if;
   update erp_letters.book set stage='paid',paid_run=new.id,changed=now() where id=b.id;
   insert into erp_letters.event(book,version,action,actor,signer,reason) values(b.id,b.version,'paid',auth.uid(),erp_letters.signer(),new.id::text);
  end if;
 end loop;
 return new;
end$$;
create trigger payroll_letter_check before insert or update or delete on public.payroll_runs for each row execute function erp_letters.run_check();

create function public.official_letters(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); me uuid:=public.current_employee_id(); a text:=p->>'action';
 hr boolean:=coalesce(public.has_role(u,'admin') or public.has_role(u,'hr'),false);
 finance boolean:=hr or coalesce(public.has_role(u,'accountant'),false);
 ceo boolean:=coalesce(public.has_form_role(u,'ceo'),false);
 broad boolean:=finance or ceo;
 q text:=btrim(coalesce(p->>'q','')); reason text:=nullif(btrim(p->>'reason'),'');
 k uuid:=(p->>'id')::uuid; b erp_letters.book; x jsonb; z jsonb; emp record; f erp_letters.file;
 scoped boolean; can_sign boolean; own boolean;  dept_id uuid; z_date date; n int; op text; duplicate boolean;
begin
 if u is null or not exists(select from public.profiles where id=u and (coalesce(cardinality(allowed_sections),0)=0 or '/official-letters'=any(allowed_sections) or public.has_role(u,'admin') or ('/payroll'=any(allowed_sections) and broad))) then raise insufficient_privilege;end if;
 if a='period' then
 if not finance and not ceo and me is null then raise insufficient_privilege; end if;
 select min(day::date) into z_date from generate_series((p->>'due')::date,(p->>'due')::date+interval '10 years', interval '1 month') day where not exists(select from public.payroll_runs where month=day::date and status in ('approved','paid'));
 return to_jsonb(z_date);
 elsif a='people' then
 return coalesce((select jsonb_agg(to_jsonb(t)) from (select e.id employee,e.employee_no emp_no,e.full_name name,e.position,d.name department,e.department_id dept
 from public.employees e join public.departments d on d.id=e.department_id
 where (e.id=me or finance or erp_letters.manages(e.department_id))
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
 with waiting as (select h.id,h.changed from erp_letters.book h where (h.author=u and h.stage='returned')
 or (h.author<>u and h.stage in ('manager','ceo') and not exists(select from erp_letters.item where book=h.id and employee=me) and
 ((h.stage='manager' and exists(select from erp_letters.item i where i.book=h.id and erp_letters.manages(i.dept) and not exists(select from erp_letters.event e where e.book=h.id and e.version=h.version and e.dept=i.dept and e.action='sign')))
 or (h.stage='ceo' and ceo and not exists(select from erp_letters.event e where e.book=h.id and e.version=h.version and e.actor=u and e.action='sign')))))
 select jsonb_build_object('count',count(*),'rows',(select jsonb_agg(to_jsonb(w)) from (select * from waiting order by changed desc limit 1)w)) into z from waiting;return z;
 elsif a='list' then
 with visible as (
 select h.id,h.serial,h.title,h.kind,h.due,h.target,h.stage,h.author,h.changed,i.employee,i.name,i.emp_no,i.amount,i.department,i.dept,h.separate,
 h.stage='manager' and erp_letters.manages(i.dept) and not exists(select from erp_letters.event v where v.book=h.id and v.version=h.version and v.action='sign' and v.dept=i.dept) or h.stage='ceo' and ceo as waiting
 from erp_letters.book h join erp_letters.item i on i.book=h.id
 where (h.author=u or (h.stage<>'draft' and (broad or erp_letters.manages(i.dept))))
 and ((not coalesce((p->>'payroll')::boolean,false) or h.kind<>'memo')
 and (nullif(p->>'month','') is null or h.due=(p->>'month')::date)
 and (nullif(p->>'kind','') is null or h.kind=p->>'kind')
 and (nullif(p->>'employee','') is null or i.employee=(p->>'employee')::uuid) and (q='' or concat_ws(' ',i.name,i.emp_no,h.title,h.serial) ilike '%'||q||'%')
 and i.department ilike '%'||coalesce(p->>'department','')||'%')
 ), grouped as (
 select id,serial,title,kind,due,target,stage,author,changed,min(name) name,count(*) qty,sum(amount) amount,
 (bool_or(waiting) and author<>u and not exists(select from erp_letters.item j where j.book=v.id and j.employee=me)
 and not (stage='ceo' and exists(select from erp_letters.event ev join erp_letters.book bh on bh.id=ev.book where ev.book=v.id and ev.version=bh.version and ev.action='sign' and ev.actor=u))) or (author=u and stage='returned') as pending
 from visible v group by id,serial,title,kind,due,target,stage,author,changed
 ), scoped_rows as (select * from grouped where case when p->>'tab'='pending' then pending when p->>'tab'='sent' then author=u when p->>'tab'='incoming' then author<>u when p->>'tab'='archive' then stage in ('approved','posted','paid','rejected') else true end),
 filtered as (select * from scoped_rows where nullif(p->>'stage','') is null or stage=any(string_to_array(p->>'stage',','))),
 page as (select * from filtered order by changed desc,id limit 20 offset greatest(0,coalesce((p->>'page')::int,0))*20)
 select jsonb_build_object('rows',case when p->>'export'='true' then coalesce((select jsonb_agg(to_jsonb(v) order by v.changed desc,v.id,v.employee) from visible v join filtered t using(id)),'[]') else coalesce((select jsonb_agg(to_jsonb(t) order by t.changed desc,t.id) from page t),'[]') end,'count',(select count(*) from filtered),'finance',finance,
 'total',(select sum(amount) from filtered),'stats',(select jsonb_object_agg(stage,total) from (select stage,sum(amount) total from scoped_rows group by stage)t)) into z;
 return z;
 end if;
 if k is not null then
 if a in ('detail','file','revision') then select * into strict b from erp_letters.book where id=k;
 else select * into strict b from erp_letters.book where id=k for update;
 if (p->>'version')::int is distinct from b.version then raise exception 'حدّث إصدار الكتاب';end if;end if;
 own:=b.author=u;
 scoped:=not (own or broad);
 if scoped and (b.stage='draft' or not exists(select from erp_letters.item where book=k and erp_letters.manages(dept))) or (b.stage='draft' and not own) then raise insufficient_privilege;end if;
 can_sign:=not own and not exists(select from erp_letters.item where book=k and employee=me);
 if a='detail' then
 select exists(select from erp_letters.item i join erp_letters.legacy h on h.employee=i.employee and h.kind=b.kind and h.due=b.due and h.amount=i.amount where i.book=k and (not scoped or erp_letters.manages(i.dept))) into duplicate;
 return jsonb_build_object('doc',erp_letters.doc(b,scoped),'final',case when not scoped then b.final_doc end,'legacy',duplicate,
 'edit',own and b.stage in ('draft','returned'),'returnable',hr and can_sign and b.stage in ('manager','ceo'),
 'departments',(select jsonb_agg(distinct dept) from erp_letters.item i where book=k and can_sign and b.stage='manager' and erp_letters.manages(dept) and not exists(select from erp_letters.event where book=k and version=b.version and action='sign' and dept=i.dept)),
 'approve',ceo and can_sign and b.stage='ceo' and not exists(select from erp_letters.event where book=k and version=b.version and action='sign' and actor=u),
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
 if not finance and emp.id is distinct from me and erp_letters.manages(emp.department_id) is not true then raise insufficient_privilege;end if;
 if a='submit' and not exists(select from public.department_managers m where m.department_id=emp.department_id and m.user_id<>u and (coalesce(public.has_role(m.user_id,'department_manager'),false) or coalesce(public.has_form_role(m.user_id,'dept_manager'),false))) then raise exception 'لا يوجد رئيس قسم مستقل لهذا الطلب';end if;
 if length(x->>'note')>160 then raise exception 'الملاحظة طويلة';end if;
 if b.kind<>'memo' and (coalesce(x->>'amount','') !~ '^[0-9]{1,10}$' or (x->>'amount')::bigint=0) then raise exception 'المبلغ المطلوب عدد صحيح موجب';end if;
 insert into erp_letters.item values(k,emp.id,emp.department_id,emp.employee_no,emp.full_name,emp.position,emp.dept_name,case when b.kind='memo' then 0 else (x->>'amount')::bigint end,x->>'note');
 end loop;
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
 elsif b.stage='manager' then
 if a='approve' or erp_letters.manages(dept_id) is not true or not exists(select from erp_letters.item where book=k and dept=dept_id) or exists(select from erp_letters.event where book=k and version=b.version and action='sign' and dept=dept_id) then raise insufficient_privilege;end if;
 elsif not ceo or a='sign' or exists(select from erp_letters.event where book=k and version=b.version and action='sign' and actor=u) then raise insufficient_privilege;
 else dept_id:=null;end if;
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
