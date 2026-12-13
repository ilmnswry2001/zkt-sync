begin;
alter table public.forms add column print_layout text not null default 'classic'
  check (print_layout in ('classic','ledger','letter'));

create table public.form_field_history (
  id bigint generated always as identity primary key,
  form_id uuid not null,
  actor_id uuid not null,
  actor_name text not null,
  changed_at timestamptz not null default clock_timestamp(),
  field_name text not null,
  old_value jsonb,
  new_value jsonb
);
create index form_field_history_lookup on public.form_field_history(form_id,id desc);
alter table public.form_field_history enable row level security;
revoke all on public.form_field_history from public,anon,authenticated;
grant select on public.form_field_history to authenticated;
create policy visible_form_history on public.form_field_history for select to authenticated
  using (exists(select 1 from public.forms f where f.id=form_id));

create function public.audit_form_revision() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  actor_label text;
  before_row jsonb := to_jsonb(old) - 'updated_at';
  after_row jsonb := to_jsonb(new) - 'updated_at';
  editable text[] := array['reason','print_layout','check_in','check_out','overtime_hours','work_date'];
  workflow text[] := array['status','manager_approved_at','manager_approved_by','ceo_approved_at','ceo_approved_by',
    'executed_at','executed_by','rejected_at','rejected_by','rejection_reason'];
begin
  if before_row - workflow = after_row - workflow then return new; end if;
  if actor is null or not coalesce(public.is_admin(actor) or public.has_role(actor,'hr')
    or (old.created_by=actor and public.can_submit_employee_form(old.employee_id,old.kind::text)),false)
  then raise exception 'ليست لديك صلاحية تعديل الاستمارة' using errcode='42501'; end if;
  if old.status not in ('pending_manager','pending_execution') or old.manager_approved_at is not null
     or old.ceo_approved_at is not null or old.executed_at is not null or old.rejected_at is not null
     or old.manager_approved_by is not null or old.ceo_approved_by is not null
     or old.executed_by is not null or before_row - editable <> after_row - editable
     or exists(select 1 from public.form_events where form_id=old.id and action::text <> 'created')
  then raise exception 'تم اعتماد الاستمارة أو معالجتها. قدّم طلب تصحيح جديداً.'; end if;
  if length(btrim(new.reason)) not between 3 and 1000 then raise exception 'تحقق من سبب الطلب'; end if;
  if (new.check_in,new.check_out) is distinct from (old.check_in,old.check_out) and old.kind <> 'attendance'
    or new.overtime_hours is distinct from old.overtime_hours and (old.kind <> 'overtime' or new.overtime_hours not between 0 and 24 or old.employee_id=public.current_employee_id())
    or new.work_date is distinct from old.work_date and (old.kind not in ('attendance','overtime') or old.employee_id=public.current_employee_id())
  then raise exception 'تعديل هذه البيانات يستلزم طلباً جديداً'; end if;
  select coalesce(nullif(btrim(full_name),''),email) into actor_label from public.profiles where id=actor;
  insert into public.form_field_history(form_id,actor_id,actor_name,field_name,old_value,new_value)
    select old.id,actor,coalesce(actor_label,actor::text),k,before_row->k,after_row->k
    from unnest(editable) k where before_row->k is distinct from after_row->k;
  return new;
end $$;
revoke all on function public.audit_form_revision() from public,anon,authenticated;
create trigger audit_form_revision before update on public.forms for each row execute function public.audit_form_revision();

create function public.revise_employee_form(p_id uuid,p_updated timestamptz,p_changes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare previous public.forms; revised public.forms;
begin
  select * into previous from public.forms where id=p_id and updated_at=p_updated for update;
  if not found then raise exception 'تغيّرت الاستمارة، أعد فتحها'; end if;
  if not coalesce(public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr')
    or (previous.created_by=auth.uid() and public.can_submit_employee_form(previous.employee_id,previous.kind::text)),false)
    then raise exception 'غير مخوّل' using errcode='42501'; end if;
  select * into revised from jsonb_populate_record(previous,p_changes);
  update public.forms set reason=btrim(revised.reason),print_layout=revised.print_layout,
    work_date=revised.work_date,check_in=revised.check_in,check_out=revised.check_out,overtime_hours=revised.overtime_hours
    where id=p_id;
end $$;
revoke all on function public.revise_employee_form(uuid,timestamptz,jsonb) from public,anon;
grant execute on function public.revise_employee_form(uuid,timestamptz,jsonb) to authenticated;

create function public.protect_penalty_revision() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and (to_jsonb(old)-'executed_at'-'executed_by')=(to_jsonb(new)-'executed_at'-'executed_by')
    and old.executed_at is null then return new; end if;
  if old.executed_at is not null or old.source_report_line_id is not null then
    raise exception 'القيد منفّذ أو مرتبط بتقرير. راجع الموارد البشرية لتصحيح سجل الدوام أو التقرير الأصلي وتسوية الفرق.';
  end if;
  if tg_op='UPDATE' and (not coalesce(public.is_admin(auth.uid()) or public.has_role(auth.uid(),'hr'),false)
    or (to_jsonb(old)-array['penalty_type','penalty_date','notes','deduction_amount']) <>
       (to_jsonb(new)-array['penalty_type','penalty_date','notes','deduction_amount'])
    or new.deduction_amount < 0 or (new.penalty_type='deduction') <> (new.deduction_amount>0))
  then raise exception 'تحقق من صلاحية التعديل ونوع العقوبة والمبلغ'; end if;
  perform 1 from public.payroll_runs r where r.month in
    (date_trunc('month',old.penalty_date)::date,date_trunc('month',new.penalty_date)::date)
    order by r.id for share;
  if exists(select 1 from public.payroll_runs r where r.status in ('approved','paid')
    and r.month in (date_trunc('month',old.penalty_date)::date,date_trunc('month',new.penalty_date)::date)
    and (old.employee_id is null or exists(select 1 from public.payroll_run_lines l where l.payroll_run_id=r.id and l.employee_id=old.employee_id)))
  then raise exception 'مسير الرواتب معتمد أو مدفوع. راجع المحاسبة لتسجيل تسوية في مسير مفتوح.'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.protect_penalty_revision() from public,anon,authenticated;
create trigger protect_penalty_revision before update or delete on public.employee_penalties
  for each row execute function public.protect_penalty_revision();

create view public.certificate_register with (security_invoker=true) as
select c.id,c.employee_id,c.course_type_id,c.certificate_no,c.renewed_from_id,c.updated_at,
  c.issue_date,c.expiry_date,c.attachment_url,e.full_name as employee_name,e.employee_no,
  coalesce(d.name,e.department_name,'—') as department,coalesce(e.position,'—') as specialty,
  t.name_ar as course_type,c.expiry_date - (now() at time zone 'Asia/Baghdad')::date as days_remaining,
  case when exists(select 1 from public.employee_certifications r where r.renewed_from_id=c.id) then 'superseded'
    when c.expiry_date is null then 'undated'
    when c.expiry_date < (now() at time zone 'Asia/Baghdad')::date then 'expired'
    when c.expiry_date <= (now() at time zone 'Asia/Baghdad')::date+30 then 'expiring_soon'
    else 'active' end as status
from public.employee_certifications c
left join public.employees e on e.id=c.employee_id
left join public.departments d on d.id=e.department_id
left join public.training_course_types t on t.id=c.course_type_id;
revoke all on public.certificate_register from public,anon,authenticated;
grant select on public.certificate_register to authenticated;
create function public.certificate_register_page(p_term text,p_state text,p_department text,p_specialty text,p_page int)
returns jsonb language sql stable security invoker set search_path='' as $$
  with visible as materialized (select * from public.certificate_register),
  matches as materialized (
    select * from visible where (p_term='' or strpos(lower(concat_ws(' ',employee_name,employee_no,certificate_no,course_type)),lower(p_term))>0)
      and (p_department='all' or department=p_department)
      and (p_specialty='all' or specialty=p_specialty)
  ), filtered as (
    select * from matches where p_state='all' or status=p_state
  ), page_rows as (
    select * from filtered order by (status='superseded'), expiry_date nulls last,id
    limit 20 offset greatest(0,p_page::bigint)*20
  )
  select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(p order by (status='superseded'),expiry_date nulls last,id) from page_rows p),'[]'),
    'total',(select count(*) from filtered),
    'counts',(select jsonb_object_agg(status,n) from (select status,count(*) n from matches group by status) a),
    'departments',(select jsonb_agg(distinct department order by department) from visible),
    'specialties',(select jsonb_agg(distinct specialty order by specialty) from visible))
$$;
revoke all on function public.certificate_register_page(text,text,text,text,int) from public,anon;
grant execute on function public.certificate_register_page(text,text,text,text,int) to authenticated;
notify pgrst,'reload schema';
commit;