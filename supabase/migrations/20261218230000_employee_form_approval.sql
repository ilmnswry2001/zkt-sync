begin;
-- Existing form rows are not rewritten. Old unreviewed requests require an explicit HR return.
alter policy "create forms" on public.forms with check (
  created_by = auth.uid() and public.can_submit_employee_form(employee_id,kind::text)
  and status='pending_manager' and print_layout='classic'
  and manager_approved_at is null and manager_approved_by is null
  and ceo_approved_at is null and ceo_approved_by is null
  and executed_at is null and executed_by is null and rejected_at is null
  and rejected_by is null and rejection_reason is null
);
-- Revisions still use revise_employee_form; clients cannot set decision fields directly.
revoke insert on public.form_events from public, anon, authenticated;
revoke update on public.forms from public, anon, authenticated;
revoke execute on function public.approve_self_attendance_early_exit(uuid) from public, anon, authenticated;

create or replace function public.record_employee_form_submission()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.form_events(form_id,action,note,actor) values(new.id,'created',new.reason,new.created_by);
  return new;
end $$;
revoke all on function public.record_employee_form_submission() from public,anon,authenticated;
drop trigger if exists employee_form_submission on public.forms;
create trigger employee_form_submission after insert on public.forms
for each row execute function public.record_employee_form_submission();

create or replace function public.decide_employee_form(
  p_id uuid, p_updated timestamptz, p_stage text, p_action text, p_note text default null
) returns text language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  f public.forms%rowtype;
  own_id uuid := public.current_employee_id();
  hr boolean := coalesce(public.has_role(actor,'admin') or public.has_role(actor,'hr'),false);
  permitted boolean;
  stamp timestamptz := clock_timestamp();
  result text;
  dates date[];
  work_day date;
  paid boolean;
  count_all boolean;
  previous public.attendance_day_status%rowtype;
  message text := nullif(btrim(p_note),'');
begin
  if actor is null then raise exception 'غير مخوّل' using errcode='42501'; end if;
  select * into f from public.forms where id=p_id for update;
  permitted := hr or case f.status
    when 'pending_manager' then
      (public.has_role(actor,'department_manager') or public.has_form_role(actor,'dept_manager'))
      and exists(select 1 from public.department_managers m where m.user_id=actor and m.department_id=f.department_id)
    when 'pending_ceo' then public.has_form_role(actor,'ceo')
    when 'pending_execution' then public.has_role(actor,'data_entry') or public.has_form_role(actor,'executor')
    else false end;
  if p_action='withdraw' then
    permitted := f.kind='leave' and f.created_by=actor and own_id=f.employee_id;
  end if;
  if f.id is null or not coalesce(permitted,false) then
    raise exception 'غير مخوّل لهذه المرحلة' using errcode='42501';
  end if;
  if f.updated_at is distinct from p_updated or f.status::text is distinct from p_stage
    or f.status not in ('pending_manager','pending_ceo','pending_execution')
    or f.executed_at is not null or f.rejected_at is not null then
    raise exception 'تغيّرت الاستمارة، حدّث السجل وأعد فتحها';
  end if;
  if p_action in ('approve','execute') and own_id=f.employee_id then
    raise exception 'يتطلب اعتماد الاستمارة مسؤولاً مستقلاً';
  end if;
  if length(message)>500 then raise exception 'سبب طويل'; end if;
  if p_action in ('reject','withdraw') then
    if p_action='withdraw' then message:='تم سحب الطلب من مقدم الطلب';
    elsif coalesce(length(message),0)<3 then raise exception 'اكتب سبب الرفض'; end if;
    update public.forms set status='rejected', rejected_at=stamp,rejected_by=actor,rejection_reason=message where id=f.id;
    result:='rejected';
  elsif p_action='return' and hr and f.status='pending_execution'
    and f.manager_approved_by is null and f.manager_approved_at is null
    and f.ceo_approved_by is null and f.ceo_approved_at is null then
    update public.forms set status='pending_manager' where id=f.id;
    result:='pending_manager';
    message:='إعادة طلب قديم إلى رئيس القسم لبدء الموافقات';
  elsif p_action='approve' and f.status='pending_manager' then
    update public.forms set status='pending_ceo',manager_approved_at=stamp,manager_approved_by=actor where id=f.id;
    result:='pending_ceo';
  elsif p_action='approve' and f.status='pending_ceo' and f.manager_approved_by is not null and f.manager_approved_at is not null then
    update public.forms set status='pending_execution',ceo_approved_at=stamp,ceo_approved_by=actor where id=f.id;
    result:='pending_execution';
  elsif p_action='execute' and f.status='pending_execution'
    and f.manager_approved_by is not null and f.manager_approved_at is not null
    and f.ceo_approved_by is not null and f.ceo_approved_at is not null then
    dates:=array[f.work_date];
    if f.kind='leave' then
      select is_paid,count_non_working_days into strict paid,count_all from public.leave_types where id=f.leave_type_id;
      select array_agg(d.work_date order by d.work_date) into dates
        from public.leave_work_dates(f.employee_id,f.work_date,coalesce(f.leave_end_date,f.work_date),count_all) d;
      if coalesce(cardinality(dates),0)=0 or cardinality(dates) is distinct from f.leave_days then
        raise exception 'تغيّرت أيام الإجازة، راجع الطلب';
      end if;
    end if;
    perform 1 from public.employees where id=f.employee_id for update;
    foreach work_day in array dates loop
      select * into previous from public.attendance_day_status where employee_id=f.employee_id and work_date=work_day for update;
      if f.kind='leave' and previous.status in ('present','holiday','rest') then
        raise exception 'يوجد حضور أو عطلة أو راحة معتمدة في فترة الإجازة';
      end if;
      insert into public.attendance_day_status(employee_id,work_date,status,overtime_hours,notes,updated_by)
      values(f.employee_id,work_day,
        case when f.kind='early_exit' then 'present' when f.kind='leave' then 'leave'
          when f.kind='overtime' then coalesce(f.day_status,previous.status,'present')
          else coalesce(f.day_status,'present') end,
        case when f.kind='leave' then 0 when f.kind='overtime' then f.overtime_hours else coalesce(previous.overtime_hours,0) end,
        left(case when not paid then 'إجازة بدون راتب — ' else '' end || 'استمارة #' || f.form_no || ': ' || f.reason,300),actor)
      on conflict(employee_id,work_date) do update set status=excluded.status,
        overtime_hours=case when f.kind in ('early_exit','attendance') then public.attendance_day_status.overtime_hours else excluded.overtime_hours end,
        notes=excluded.notes,updated_by=actor
      where f.kind<>'leave' or public.attendance_day_status.status not in ('present','holiday','rest');
      if not found then raise exception 'تعارض في أيام الإجازة'; end if;
    end loop;
    update public.forms set status='executed',executed_at=stamp,executed_by=actor where id=f.id;
    result:='executed';
  else raise exception 'الإجراء لا يطابق المرحلة أو الموافقات غير مكتملة';
  end if;
  insert into public.form_events(form_id,action,note,actor)
  values(f.id,case when p_action='withdraw' then 'withdrawn' else p_action end,message,actor);
  return result;
end $$;
revoke all on function public.decide_employee_form(uuid,timestamptz,text,text,text) from public,anon;
grant execute on function public.decide_employee_form(uuid,timestamptz,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
