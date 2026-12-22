begin;
create function public.personnel_register_allowed() returns boolean language sql stable security invoker set search_path='' as $$
 select public.can_manage_employee_documents() and (public.is_admin(auth.uid()) or exists(
 select 1 from public.profiles where id=auth.uid() and (coalesce(cardinality(allowed_sections),0)=0 or '/employees'=any(allowed_sections))));
$$;
revoke all on function public.personnel_register_allowed() from public,anon;
grant execute on function public.personnel_register_allowed() to authenticated;

create table public.personnel_archive (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('folder','document','book')),
 employee_id uuid references public.employees(id) on delete restrict,
 folder_id uuid references public.personnel_archive(id) on delete restrict,
 title text not null check(length(trim(title)) between 1 and 300),
 number text, issued date not null default current_date, category text, notes text,
 path text unique, created_at timestamptz not null default now(),created_by uuid not null default auth.uid(),
 check(kind <> 'book' or (employee_id is not null and nullif(trim(number),'') is not null)),
 check((kind='document')=(path is not null))
);
create index personnel_archive_kind_date on public.personnel_archive(kind,issued desc,id);
alter table public.personnel_archive enable row level security;
revoke all on public.personnel_archive from public,anon,authenticated;
grant select,insert(title,kind,employee_id,folder_id,number,issued,category,notes,path) on public.personnel_archive to authenticated;
create policy personnel_read on public.personnel_archive for select to authenticated using(public.personnel_register_allowed());
create policy personnel_insert on public.personnel_archive for insert to authenticated with check(public.personnel_register_allowed() and created_by=auth.uid()
 and (path is null or split_part(path,'/',1)=auth.uid()::text)
 and (employee_id is null or exists(select 1 from public.employees e where e.id=employee_id)));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('personnel-archive','personnel-archive',false,20971520,array['application/pdf','image/jpeg','image/png']);
create policy personnel_upload on storage.objects for insert to authenticated with check(bucket_id='personnel-archive' and public.personnel_register_allowed() and (storage.foldername(name))[1]=auth.uid()::text);
create policy personnel_download on storage.objects for select to authenticated using(bucket_id='personnel-archive' and public.personnel_register_allowed() and exists(select 1 from public.personnel_archive a where a.path=objects.name));
create policy personnel_cleanup on storage.objects for delete to authenticated using(bucket_id='personnel-archive' and public.personnel_register_allowed() and owner_id=auth.uid()::text and not exists(select 1 from public.personnel_archive a where a.path=objects.name));

create table public.personnel_file_events (
 id bigint generated always as identity primary key,
 employee_id uuid not null references public.employees(id) on delete restrict,
 medium text not null check(medium in ('paper','digital')),
 confirmed boolean not null, actor uuid not null default auth.uid(),
 recorded_at timestamptz not null default now()
);
create index personnel_file_event_lookup on public.personnel_file_events(employee_id,medium,id desc);
alter table public.personnel_file_events enable row level security;
revoke all on public.personnel_file_events from public,anon,authenticated;
grant select,insert(employee_id,medium,confirmed) on public.personnel_file_events to authenticated;
create policy file_event_read on public.personnel_file_events for select to authenticated using(public.personnel_register_allowed() and exists(select 1 from public.employees e where e.id=employee_id));
create policy file_event_record on public.personnel_file_events for insert to authenticated with check(public.personnel_register_allowed() and actor=auth.uid() and exists(select 1 from public.employees e where e.id=employee_id));

create view public.personnel_register with (security_invoker=true) as
select e.id,e.department_id,e.created_at,e.updated_at,
 coalesce((select confirmed from public.personnel_file_events f where f.employee_id=e.id and medium='paper' order by f.id desc limit 1),false) as paper,
 coalesce((select confirmed from public.personnel_file_events f where f.employee_id=e.id and medium='digital' order by f.id desc limit 1),false) as digital,
 (select max(recorded_at) from public.personnel_file_events f where f.employee_id=e.id) as last_check,
 e.employee_no::text as employee_no,
 e.full_name::text as full_name,
 (select count(*) from public.employee_documents a where a.employee_id=e.id and a.file_path is not null)::text as files,
 e.position::text as position,
 e.attendance_device_id::text as attendance_device_id,
 coalesce(d.name,e.department_name)::text as department_name,
 (e.employee_import_data->>'ID Timesheet')::text as timesheet,
 e.nationality::text as nationality,
 e.erp_no::text as erp_no,
 e.status::text as status,
 (e.employee_import_data->>'الشهادات الحاصل عليها')::text as degrees,
 e.id_no::text as id_no,
 e.course_nomination_form::text as course_nomination_form,
 e.course_nomination_date::text as course_nomination_date,
 e.salary_structure::text as salary_structure,
 (e.employee_import_data->>'المناصب الإضافية')::text as extra_positions,
 (e.employee_import_data->>'التدرج الوظيفي')::text as progression,
 (e.employee_import_data->>'الشعبة')::text as division,
 e.salary_type::text as salary_type,
 extract(year from age(coalesce(e.last_working_day,current_date),e.hire_date))::text as tenure,
 e.project::text as project,
 e.executive_guidance_follow_up::text as executive_guidance_follow_up,
 e.executive_guidance_notes::text as executive_guidance_notes,
 e.appointment_decision::text as appointment_decision,
 (e.employee_import_data->>'مجموعة المسؤول المباشر')::text as supervisor_group,
 (e.employee_import_data->>'حجز بالقائمة السوداء')::text as blacklist,
 e.appointment_decision_date::text as appointment_decision_date,
 (e.employee_import_data->>'ملاحظات الحجز')::text as blacklist_notes,
 e.safety_passport_no::text as safety_passport_no,
 e.safety_passport_expiry::text as safety_passport_expiry,
 e.safety_passport_status::text as safety_passport_status,
 e.hire_date::text as hire_date,
 e.passport_name::text as passport_name,
 e.marital_status::text as marital_status,
 (e.employee_import_data->>'تم استلام مستمسكات الزوجية')::text as marriage_docs,
 (e.employee_import_data->>'طلب 1')::text as request1,
 e.nationality_number::text as nationality_number,
 e.identity_or_passport_number::text as identity_or_passport_number,
 e.social_security_contract_number::text as social_security_contract_number,
 e.email_submission_date::text as email_submission_date,
 e.social_security_addition_nomination::text as social_security_addition_nomination,
 e.ctr_code::text as ctr_code,
 e.employee_contract_nomination::text as employee_contract_nomination,
 e.last_working_day::text as last_working_day,
 e.clearance_date::text as clearance_date,
 e.phone1::text as phone1,
 e.phone2::text as phone2,
 e.employment_form::text as employment_form,
 (e.employee_import_data->>'طلب 2')::text as request2,
 (e.employee_import_data->>'طلب 3')::text as request3,
 e.basic_safety_course::text as basic_safety_course,
 e.policies_undertaking::text as policies_undertaking,
 e.identity_residence_copy::text as identity_residence_copy,
 e.paper_electronic_photos::text as paper_electronic_photos,
 e.safety_passport_copy::text as safety_passport_copy,
 e.passport_copy::text as passport_copy,
 e.visa_copy::text as visa_copy,
 e.cv_copy::text as cv_copy,
 e.driving_license::text as driving_license,
 e.graduation_certificate::text as graduation_certificate,
 (e.employee_import_data->>'اكمال الدورة')::text as course_done,
 (e.employee_import_data->>'ROO Safety Passport')::text as roo,
 (e.employee_import_data->>'موافقة الإدارة')::text as approval,
 e.address::text as address,
 e.birth_date::text as birth_date,
 e.data_entry_by::text as data_entry_by,
 (e.employee_import_data->>'تم الرفع بالإيميل')::text as emailed,
 case when exists(select 1 from public.training_requests t where t.employee_id=e.id) then
 (select string_agg(distinct c.name_ar,'، ') from public.training_requests t join public.training_course_types c on c.id=t.course_type_id where t.employee_id=e.id and t.status in ('pending_approval','approved'))
 else e.nomination_field end as nomination_field,
 nullif(concat_ws('، ',nullif(e.rumaila_courses,''),(select string_agg(distinct c.name_ar,'، ') from public.training_requests t join public.training_course_types c on c.id=t.course_type_id where t.employee_id=e.id and t.status='completed')),'') as rumaila_courses,
 (e.employee_import_data->>'حالة الرد دورة سلامة بالإيميل')::text as response,
 e.upload_notes::text as upload_notes,
 e.notes::text as notes,
 e.last_review_date::text as last_review_date,
 e.last_review_notes::text as last_review_notes,
 (e.employee_import_data->>'موعد الدورة')::text as course_date,
 e.notes_2::text as notes_2,
 e.last_evaluation_date::text as last_evaluation_date,
 e.last_evaluation_score::text as last_evaluation_score,
 (select count(*) from unnest(array[e.employment_form::text,e.basic_safety_course::text,e.policies_undertaking::text,e.identity_residence_copy::text,e.paper_electronic_photos::text,e.safety_passport_copy::text,e.passport_copy::text,e.visa_copy::text,e.cv_copy::text,e.driving_license::text,e.graduation_certificate::text]) v where lower(trim(v)) in ('1','نعم','true','yes','موجود','تم')) as paper_count
from public.employees e left join public.departments d on d.id=e.department_id
where public.personnel_register_allowed();

create function public.personnel_week(p_begin timestamptz) returns jsonb
language sql stable security invoker set search_path='' as $$
with changes as (
 select count(*) filter(where medium='digital' and confirmed) d_yes,
 count(*) filter(where medium='digital' and not confirmed) d_no,
 count(*) filter(where medium='paper' and confirmed) p_yes,
 count(*) filter(where medium='paper' and not confirmed) p_no
 from public.personnel_file_events where recorded_at>=p_begin and recorded_at<p_begin+interval '7 days'
), totals as (
 select count(*) filter(where created_at>=p_begin) added,
 count(*) filter(where created_at>=p_begin and paper and digital) done,
 count(*) filter(where created_at>=p_begin and not (paper and digital)) pending,
 count(*) filter(where created_at<p_begin and not (paper and digital)) previous
 from public.personnel_register where status='active' and created_at<p_begin+interval '7 days'
)
select to_jsonb(changes)||to_jsonb(totals) from changes cross join totals
$$;
revoke all on function public.personnel_week(timestamptz) from public,anon;
grant execute on function public.personnel_week(timestamptz) to authenticated;

create view public.personnel_expiries with(security_invoker=true) as
select e.id,e.full_name,e.employee_no,e.department_name,v.item,v.expires,v.expires-(now() at time zone 'Asia/Baghdad')::date as remaining
from public.personnel_register e join public.employees s on s.id=e.id
cross join lateral (values ('جواز السلامة',s.safety_passport_expiry),('جواز السفر',s.passport_expiry),('الإقامة',s.residency_expiry),('العقد',s.contract_end_date)) v(item,expires)
where e.status='active' and v.expires is not null
union all
select e.id,e.full_name,e.employee_no,e.department_name,'شهادة '||coalesce(c.certificate_no,''),c.expiry_date,c.expiry_date-(now() at time zone 'Asia/Baghdad')::date
from public.personnel_register e join public.employee_certifications c on c.employee_id=e.id
where e.status='active' and c.expiry_date is not null and not exists(select 1 from public.employee_certifications r where r.renewed_from_id=c.id);

create view public.personnel_books with(security_invoker=true) as
select e.id::text as ref,e.id,e.full_name,e.employee_no,e.appointment_decision as number,e.appointment_decision_date as issued,e.position,'قرار تعيين'::text as category,e.notes
from public.personnel_register e where nullif(trim(e.appointment_decision),'') is not null
union all
select 'book-'||a.id,e.id,e.full_name,e.employee_no,a.number,a.issued::text,a.title,a.category,a.notes
from public.personnel_archive a join public.personnel_register e on e.id=a.employee_id where a.kind='book';
revoke all on public.personnel_register,public.personnel_expiries,public.personnel_books from public,anon;
grant select on public.personnel_register,public.personnel_expiries,public.personnel_books to authenticated;
notify pgrst,'reload schema';
commit;
