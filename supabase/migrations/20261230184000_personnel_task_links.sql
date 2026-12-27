begin;
create table public.hired_employee_links(
 request_id uuid primary key references public.hiring_requests(id),
 employee_id uuid unique not null references public.employees(id),
 linked_by uuid not null default auth.uid(), linked_at timestamptz not null default now()
);
alter table public.hired_employee_links enable row level security;
revoke all on public.hired_employee_links from public, anon, authenticated;
grant select,insert(request_id,employee_id) on public.hired_employee_links to authenticated;
create policy hired_hr on public.hired_employee_links for all to authenticated using (
 (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'hr'))
 and exists(select from public.hiring_requests h where h.id=request_id and h.status='hired')
 and exists(select from public.employees e where e.id=employee_id));
create function public.can_link_task_message(p_room uuid,p_message bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select quick_chat.joined(auth.uid(),p_room) and exists(select from quick_chat.messages m where m.room=p_room and m.id=p_message and m.category<>'buzz');
$$;
create table public.task_message_links(
 task_id uuid primary key references public.employee_tasks(id) on delete cascade,
 room_id uuid not null, message_id bigint not null references quick_chat.messages(id) on delete cascade,
 author uuid not null default auth.uid(), linked_at timestamptz not null default now()
);
alter table public.task_message_links enable row level security;
revoke all on public.task_message_links from public,anon,authenticated;
grant select,insert(task_id,room_id,message_id) on public.task_message_links to authenticated;
create policy own_message_link on public.task_message_links for all to authenticated using(
 author=auth.uid() and exists(select from public.employee_tasks t where t.id=task_id and t.created_by=auth.uid())
 and public.can_link_task_message(room_id,message_id));
create function public.create_chat_task(p_task jsonb,p_room uuid,p_message bigint) returns uuid
language plpgsql security invoker set search_path='' as $$
declare tid uuid;
begin
 if auth.uid() is null or length(trim(coalesce(p_task->>'title','')))<2 or
 not coalesce(p_task->>'status' in ('completed','in_progress'),false) or (p_task->>'duration_minutes')::int<0
 or (p_task->>'task_date')::date>(now() at time zone 'Asia/Baghdad')::date then raise exception 'راجع بيانات المهمة'; end if;
 insert into public.employee_tasks(task_date,title,description,status,duration_minutes,created_by,employee_id,department_id)
 values((p_task->>'task_date')::date,p_task->>'title',p_task->>'description',p_task->>'status',(p_task->>'duration_minutes')::int,auth.uid(),(p_task->>'employee_id')::uuid,(p_task->>'department_id')::uuid)
 returning id into tid;
 insert into public.task_message_links(task_id,room_id,message_id) values(tid,p_room,p_message);
 return tid;
end $$;
revoke all on function public.can_link_task_message(uuid,bigint),public.create_chat_task(jsonb,uuid,bigint) from public,anon;
grant execute on function public.can_link_task_message(uuid,bigint),public.create_chat_task(jsonb,uuid,bigint) to authenticated;
-- Resolve only the profile visible to the caller and in force on the task date.
create view public.task_effective_profiles with (security_invoker=true) as
select t.id task_id,v.version,v.effective,v.position from public.employee_tasks t
cross join lateral (select version,effective,position from public.employee_job_profiles j
 where j.employee_id=t.employee_id and j.effective<=t.task_date
 order by j.effective desc,j.version desc limit 1) v;
revoke all on public.task_effective_profiles from public,anon,authenticated;
grant select on public.task_effective_profiles to authenticated;
notify pgrst,'reload schema';
commit;