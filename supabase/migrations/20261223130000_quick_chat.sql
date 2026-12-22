begin;
create schema quick_chat;
revoke all on schema quick_chat from public,anon,authenticated;
create table quick_chat.rooms(
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in('direct','group','department','page')),
 title text, owner_id uuid not null references public.profiles(id), department uuid references public.departments(id),
 unique_key text unique, page_path text, touched timestamptz not null default clock_timestamp()
);
create table quick_chat.members(
 room uuid references quick_chat.rooms on delete cascade, account uuid references public.profiles on delete cascade,
 pinned boolean not null default false, muted boolean not null default false, seen bigint not null default 0,
 primary key(room,account)
);
create index member_lookup on quick_chat.members(account,room);
create table quick_chat.messages(
 id bigint generated always as identity primary key, room uuid not null references quick_chat.rooms on delete cascade,
 author uuid not null references public.profiles, body text not null check(length(body)<=6000),
 sent timestamptz not null default clock_timestamp(), reply bigint references quick_chat.messages, pinned boolean not null default false,
 file_path text unique, filename text, category text not null check(category in('text','file','voice','buzz','card')),
 page_path text, nonce uuid not null, unique(author,nonce)
);
create index messages_history on quick_chat.messages(room,id desc);
create index messages_buzz on quick_chat.messages(author,sent desc) where category='buzz';
create table quick_chat.stars(account uuid references public.profiles on delete cascade, message bigint references quick_chat.messages on delete cascade, primary key(account,message));
create table quick_chat.likes(message bigint references quick_chat.messages on delete cascade, account uuid references public.profiles on delete cascade, primary key(message,account));
alter table quick_chat.likes enable row level security;
create index pinned_messages on quick_chat.messages(room) where pinned;
create table quick_chat.preferences(account uuid primary key references public.profiles on delete cascade, silent boolean not null default false);
alter table quick_chat.rooms enable row level security;
alter table quick_chat.members enable row level security;
alter table quick_chat.messages enable row level security;
alter table quick_chat.stars enable row level security;
alter table quick_chat.preferences enable row level security;
-- The only realtime payload is a per-account refresh signal.
create table public.quick_chat_updates(account uuid primary key references public.profiles on delete cascade, changed timestamptz not null default clock_timestamp());
alter table public.quick_chat_updates enable row level security;
revoke all on public.quick_chat_updates from public,anon,authenticated;
grant select on public.quick_chat_updates to authenticated;
create policy own_chat_signal on public.quick_chat_updates for select to authenticated using(account=auth.uid());
do $$ begin if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
 alter publication supabase_realtime add table public.quick_chat_updates;
end if;end $$;

create function quick_chat.allowed(u uuid) returns boolean language sql stable set search_path='' as $$
select exists(select 1 from public.profiles p where p.id=u and case
 when public.is_admin(u) then true
 when cardinality(p.allowed_sections)>0 then '/quick-chat'=any(p.allowed_sections)
 else exists(select from public.user_roles r where r.user_id=u)
 and not exists(select from public.user_roles r where r.user_id=u and r.role::text='engineer')
 and (not exists(select from public.user_roles r where r.user_id=u and r.role::text in ('planning_officer','warehouse_keeper','procurement_officer'))
 or exists(select from public.user_roles r where r.user_id=u and r.role::text in ('hr','supervisor','department_manager','site_admin')))
 and not (exists(select from public.user_roles r where r.user_id=u and r.role::text='security_guard')
 and not exists(select from public.user_roles r where r.user_id=u and r.role::text<>'security_guard')) end);
$$;
create function quick_chat.in_department(u uuid,d uuid) returns boolean language sql stable set search_path='' as $$
select exists(select from public.user_departments where user_id=u and department_id=d);
$$;
create function quick_chat.joined(u uuid,r uuid) returns boolean language sql stable set search_path='' as $$
 select quick_chat.allowed(u) and exists(select from quick_chat.rooms c where c.id=r and
 case when c.kind='department' then quick_chat.in_department(u,c.department)
 else exists(select from quick_chat.members m where m.room=r and m.account=u) end);
$$;
create function quick_chat.audience(r uuid) returns setof uuid language sql stable set search_path='' as $$
 select m.account from quick_chat.members m join quick_chat.rooms c on c.id=m.room where m.room=r and c.kind<>'department' and quick_chat.allowed(m.account)
 union select p.id from public.profiles p join quick_chat.rooms c on c.id=r and c.kind='department' where quick_chat.in_department(p.id,c.department) and quick_chat.allowed(p.id);
$$;
create function public.quick_chat_file(object_name text,writing boolean) returns boolean language sql stable security definer set search_path='' as $$
 select case when object_name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}$' then
 quick_chat.joined(auth.uid(),split_part(object_name,'/',1)::uuid) and
 case when writing then split_part(object_name,'/',2)=auth.uid()::text and not exists(select from quick_chat.messages where file_path=object_name)
 else exists(select from quick_chat.messages where file_path=object_name and room::text=split_part(object_name,'/',1)) end else false end
$$;
revoke all on function public.quick_chat_file(text,boolean) from public,anon;
grant execute on function public.quick_chat_file(text,boolean) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('quick-chat','quick-chat',false,20971520,array['image/jpeg','image/png','image/webp','audio/webm','audio/ogg','audio/mp4','audio/mpeg','video/webm','video/mp4','application/pdf','application/msword','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
create policy quick_chat_upload on storage.objects for insert to authenticated with check(bucket_id='quick-chat' and public.quick_chat_file(name,true));
create policy quick_chat_download on storage.objects for select to authenticated using(bucket_id='quick-chat' and public.quick_chat_file(name,false));

create function public.quick_chat_api(action text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); r uuid:=(args->>'room')::uuid; k text:=args->>'kind';
 d uuid:=(args->>'department')::uuid; title_ text:=nullif(btrim(args->>'title'),'');
 needle text:=lower(left(trim(coalesce(args->>'q','')),100)); ids uuid[]; key_ text;
 mid bigint:=(args->>'message')::bigint; f text:=args->>'path'; link text:=args->>'page';
 txt text:=btrim(coalesce(args->>'body','')); n uuid:=(args->>'nonce')::uuid;
 result jsonb; off_ int:=greatest(coalesce((args->>'offset')::int,0),0);
begin
 if not quick_chat.allowed(u) then raise exception 'لا تملك صلاحية المراسلات';end if;
 if link is not null and link !~ '^/[a-z0-9-]+$' then raise exception 'رابط غير صالح';end if;
 if action='people' then
 return coalesce((select jsonb_agg(x) from (select p.id,coalesce(nullif(p.full_name,''),'مستخدم') as name from public.profiles p where p.id<>u and quick_chat.allowed(p.id) and strpos(lower(coalesce(p.full_name,'')),needle)>0 order by p.full_name,p.id limit 30 offset off_) x),'[]');
 elsif action='departments' then
 return coalesce((select jsonb_agg(x) from (select a.id,a.name from public.departments a where quick_chat.in_department(u,a.id) and strpos(lower(a.name),needle)>0 order by a.name,a.id limit 30 offset off_)x),'[]');
 elsif action='silent' then
 insert into quick_chat.preferences values(u,(args->>'value')::boolean) on conflict(account) do update set silent=excluded.silent;return 'true';
 elsif action='create' then
 select array_agg(distinct id) into ids from (select value::uuid id from jsonb_array_elements_text(args->'ids') union select u) z;
 if k='department' then
 if not quick_chat.in_department(u,d) then raise exception 'القسم غير متاح';end if;
 select name into title_ from public.departments where id=d;
 key_:='dept:'||d;ids:=array[u];
 else
 d:=null;
 if cardinality(ids)<2 or cardinality(ids)>60 or exists(select from unnest(ids) a where not quick_chat.allowed(a)) then raise exception 'اختر أعضاء مخوّلين (حتى ٦٠ عضواً)';end if;
 if k='direct' then
 if cardinality(ids)<>2 then raise exception 'اختر زميلاً واحداً';end if;
 key_:='dm:'||least(ids[1],ids[2])||':'||greatest(ids[1],ids[2]);title_:=null;
 elsif k not in ('page','group') or title_ is null or length(title_)>100 or (k='page' and link is null) then raise exception 'تحقق من اسم المجموعة والصفحة'; end if;
 end if;
 insert into quick_chat.rooms(kind,title,owner_id,department,unique_key,page_path) values(k,title_,u,d,key_,case when k='page' then link end)
 on conflict(unique_key) do update set unique_key=excluded.unique_key returning id into r;
 insert into quick_chat.members(room,account) select r,a from unnest(ids) a on conflict do nothing;
 return to_jsonb(r);
 elsif action in ('inbox','summary') then
 with inbox as (
 select c.id,c.kind,c.touched,c.page_path,coalesce(m.pinned,false) pinned,coalesce(m.muted,false) muted,
 case when c.kind='direct' then (select p.full_name from quick_chat.members z join public.profiles p on p.id=z.account where z.room=c.id and z.account<>u limit 1) else c.title end as name,
 (select count(*) from quick_chat.messages b where b.room=c.id and b.author<>u and b.id>coalesce(m.seen,0)) unread,
 l.id last_id,left(l.body,110) preview,l.filename,l.category,l.author
 from quick_chat.rooms c left join quick_chat.members m on m.room=c.id and m.account=u
 left join lateral(select * from quick_chat.messages a where a.room=c.id order by a.id desc limit 1) l on true
 where case when c.kind='department' then quick_chat.in_department(u,c.department) else m.account is not null end
 ), filtered as (select * from inbox i where (k is null or k='all' or k=i.kind or (k='unread' and i.unread>0)) and (strpos(lower(coalesce(i.name,'')),needle)>0 or strpos(lower(i.preview),needle)>0))
 select jsonb_build_object('total',(select count(*) from filtered),'unread',coalesce(sum(unread),0),
 'silent',coalesce((select silent from quick_chat.preferences where account=u),false),
 'alert',(select jsonb_build_object('id',i.last_id,'room',i.id,'name',i.name,'buzz',i.category='buzz') from inbox i where not i.muted and i.unread>0 and i.author<>u order by i.last_id desc limit 1),
 'rows',case when action='inbox' then coalesce((select jsonb_agg(x) from (select * from filtered order by pinned desc,touched desc,id limit 40 offset off_)x),'[]') else '[]'::jsonb end) into result from inbox;
 return result;
 end if;
 if not quick_chat.joined(u,r) then raise exception 'المحادثة غير متاحة';end if;
 insert into quick_chat.members(room,account) values(r,u) on conflict do nothing;
 if action='members' then
 return coalesce((select jsonb_agg(x) from (select p.id,p.full_name as name from quick_chat.audience(r) a join public.profiles p on p.id=a where strpos(lower(coalesce(p.full_name,'')),needle)>0 order by p.full_name,p.id limit 30 offset off_)x),'[]');
 elsif action='info' then
 return (select jsonb_build_object('id',c.id,'kind',c.kind,'name',case when c.kind='direct' then (select p.full_name from quick_chat.members z join public.profiles p on p.id=z.account where z.room=r and z.account<>u limit 1) else c.title end,'page_path',c.page_path,'muted',m.muted,'pinned',m.pinned,'size',(select count(*) from quick_chat.audience(r))) from quick_chat.rooms c join quick_chat.members m on m.room=c.id and m.account=u where c.id=r);
 elsif action='pin' then update quick_chat.members set pinned=(args->>'value')::boolean where room=r and account=u;
 elsif action='mute' then update quick_chat.members set muted=(args->>'value')::boolean where room=r and account=u;
 elsif action='read' then
 update quick_chat.members set seen=greatest(seen,mid) where room=r and account=u and exists(select from quick_chat.messages where room=r and id=mid);
 elsif action='star' then
 if not exists(select from quick_chat.messages where room=r and id=mid) then raise exception 'الرسالة غير متاحة';end if;
 if (args->>'value')::boolean then insert into quick_chat.stars values(u,mid) on conflict do nothing;
 else delete from quick_chat.stars where account=u and message=mid;end if;
 elsif action in ('like','likes','highlight') then
 perform 1 from quick_chat.rooms where id=r for update;
 if not exists(select from quick_chat.messages where room=r and id=mid) then raise exception 'الرسالة غير متاحة';end if;
 if action='likes' then
 return coalesce((select jsonb_agg(x) from (select p.id,p.full_name as name from quick_chat.likes l join public.profiles p on p.id=l.account where l.message=mid order by p.full_name,p.id limit 30 offset off_)x),'[]');
 elsif action='highlight' then
 if (args->>'value')::boolean and (select count(*) from quick_chat.messages where room=r and pinned and id<>mid)>=2 then raise exception 'يمكن تثبيت رسالتين فقط. ألغِ تثبيت إحداهما أولاً';end if;
 update quick_chat.messages set pinned=(args->>'value')::boolean where room=r and id=mid;
 elsif (args->>'value')::boolean then insert into quick_chat.likes values(mid,u) on conflict do nothing;
 else delete from quick_chat.likes where message=mid and account=u;end if;
 insert into public.quick_chat_updates(account) select a from quick_chat.audience(r) a order by a on conflict(account) do update set changed=clock_timestamp();
 elsif action='history' then
 return coalesce((select jsonb_agg(x order by x.id) from (
 select a.id,a.author,p.full_name as name,a.body,a.sent,a.category,a.file_path,a.filename,a.page_path,
 a.pinned,a.reply,(select count(*) from quick_chat.likes l where l.message=a.id) likes,
 exists(select from quick_chat.likes l where l.message=a.id and l.account=u) liked,
 left(b.body,100) as quote,b.filename as quoted_file,s.message is not null starred,
 exists(select from quick_chat.members z where z.room=r and z.account<>u and z.seen>=a.id) as viewed
 from quick_chat.messages a join public.profiles p on p.id=a.author
 left join quick_chat.messages b on b.id=a.reply and b.room=r
 left join quick_chat.stars s on s.message=a.id and s.account=u
 where a.room=r and (mid is null or a.id<mid) and (args->>'target' is null or a.id=(args->>'target')::bigint)
 and (needle='' or strpos(lower(a.body),needle)>0 or strpos(lower(a.filename),needle)>0)
 and (k is null or k='all' or k='pinned' and a.pinned or k='files' and a.file_path is not null or k='stars' and s.message is not null or k='links' and a.page_path is not null)
 order by a.id desc limit 40)x),'[]');
 elsif action='send' then
 perform 1 from quick_chat.rooms where id=r for update;
 if exists(select from quick_chat.messages where author=u and nonce=n and room=r) then return 'true';end if;
 if k is null or k not in ('buzz','text','voice','file','card') or n is null or length(txt)>6000 or (txt='' and f is null and k<>'buzz') or
 (k='card')<>(link is not null) or (k in ('file','voice'))<>(f is not null) then raise exception 'تحقق من الرسالة';end if;
 if k='buzz' then
 if exists(select from quick_chat.messages where author=u and category='buzz' and sent>clock_timestamp()-interval '30 seconds') then raise exception 'انتظر ٣٠ ثانية بين التنبيهات';end if;
 txt:='تنبيه فوري';
 end if;
 if mid is not null and not exists(select from quick_chat.messages where id=mid and room=r) then raise exception 'الرد غير متاح';end if;
 if f is not null and (f<>r::text||'/'||u::text||'/'||n::text or not exists(select from storage.objects where bucket_id='quick-chat' and name=f and owner_id=u::text)) then raise exception 'المرفق غير متاح';end if;
 insert into quick_chat.messages(room,author,body,reply,file_path,filename,category,page_path,nonce)
 values(r,u,txt,mid,f,case when f is not null then left(args->>'filename',180) end,k,link,n);
 update quick_chat.rooms set touched=clock_timestamp() where id=r;
 insert into public.quick_chat_updates(account) select a from quick_chat.audience(r) a order by a on conflict(account) do update set changed=clock_timestamp();
 else raise exception 'إجراء غير متاح';end if;
 return 'true';
end $$;
revoke all on function public.quick_chat_api(text,jsonb) from public,anon;
grant execute on function public.quick_chat_api(text,jsonb) to authenticated;
revoke all on all functions in schema quick_chat from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
