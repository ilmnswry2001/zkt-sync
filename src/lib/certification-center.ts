import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { loadAllRows } from "@/lib/monthly-report";

// These tables are newer than the generated database types.
export const certificationDb: SupabaseClient = supabase;
type Department = { id: string; name: string; manager_user_id: string | null };
export type Course = {
  id: string;
  name_ar: string;
  code: string;
  department_id: string | null;
  is_active: boolean;
  default_validity_months: number;
};
type Employee = {
  full_name: string;
  employee_no: string;
  department_name: string | null;
  position: string | null;
  departments: { name: string } | null;
};
type Related = { id: string; employee: Employee | null; course: { name_ar: string } | null };
export type Certificate = Related & {
  employee_id: string;
  course_type_id: string;
  certificate_no: string | null;
  renewed_from_id: string | null;
  updated_at: string;
  issue_date: string | null;
  expiry_date: string | null;
  status: string;
  attachment_url: string | null;
};
type Request = Related & {
  status: string;
  request_type: string;
  department: { name: string } | null;
  target_approver_id: string | null;
  notes: string | null;
  created_at: string;
};
export type Template = {
  id: string;
  title: string;
  category: string | null;
  description: string | null;
  target_audience: string | null;
  fields_schema: { name: string; label: string; type: string; options?: string[] }[];
};
type Submission = {
  id: string;
  employee: { full_name: string } | null;
  form: { title: string } | null;
  status: string;
  submitted_at: string;
  form_data: Record<string, unknown>;
};
function rows<T>(table: string, columns: string, activeOnly = false) {
  return loadAllRows<T>((from, to) => {
    let query = certificationDb.from(table).select(columns);
    if (activeOnly) query = query.eq("is_active", true);
    return query.order("id").range(from, to).returns<T[]>();
  });
}
type RegisterItem = Omit<Certificate,"employee"|"course"> & {
  employee_name:string; employee_no:string; department:string; specialty:string; course_type:string; days_remaining:number|null
};
type RegisterPage = {rows:RegisterItem[]; counts:Record<string,number>|null; departments:string[]|null; specialties:string[]|null; total:number};
export async function loadCenter(tab:string,term:string,state:string,department:string,specialty:string,page:number) {
  let register: RegisterPage | undefined;
  let requests:Request[]=[];
  let courses:Course[]=[];
  let departments:Department[]=[];
  let total=0;
  const start=page*20;
  if(tab==="overview"){
    const {data,error}=await certificationDb.rpc("certificate_register_page",{
      p_term:term,p_state:state,p_department:department,p_specialty:specialty,p_page:page
    });
    if(error)throw error;
    register=data as RegisterPage;
    total=register.total;
  } else if(tab==="approvals"){
    let query=certificationDb.from("training_requests").select(
      "id,request_type,status,notes,created_at,target_approver_id,employee:employees!employee_id(full_name,employee_no),course:training_course_types(name_ar),department:departments(name)",{count:"exact"});
    if(state!=="all")query=query.eq("status",state);
    const {data,count,error}=await query.order("created_at",{ascending:false}).order("id").range(start,start+19).returns<Request[]>();
    if(error)throw error;
    requests=data??[]; total=count??0;
  } else if(tab==="settings"){
    let query=certificationDb.from("training_course_types").select("*",{count:"exact"});
    if(term){
      const pattern=JSON.stringify("%"+term+"%");
      query=query.or("name_ar.ilike."+pattern+",code.ilike."+pattern);
    }
    const {data,error,count}=await query.order("name_ar").order("id").range(start,start+19).returns<Course[]>();
    if(error)throw error;
    courses=data??[]; total=count??0;
    departments=await rows<Department>("departments","id,name,manager_user_id");
  } else {
    departments=await rows<Department>("departments","id,name,manager_user_id");
  }
  return {total,register,courses,departments,
    certifications:(register?.rows??[]).map(c=>({...c,employee:{full_name:c.employee_name,employee_no:c.employee_no,department_name:c.department,position:c.specialty,departments:null},course:{name_ar:c.course_type}})),
    requests:requests.map(r=>({...r,employee_name:r.employee?.full_name??"—",employee_no:r.employee?.employee_no??"",course_type:r.course?.name_ar??"—",approver:r.department?.name??"—"}))
  };
}
export async function searchCourses(term:string){
  let query=certificationDb.from("training_course_types").select("*").eq("is_active",true);
  if(term)query=query.ilike("name_ar","%"+term+"%");
  const {data,error}=await query.order("name_ar").order("id").limit(40).returns<Course[]>();
  if(error)throw error;
  return data;
}

export async function loadFormsCenter() {
  const [templates, forms] = await Promise.all([
    rows<Template>("digital_form_templates", "*", true),
    rows<Submission>(
      "digital_form_submissions",
      "id,status,submitted_at,form_data,employee:employees(full_name),form:digital_form_templates(title)",
    ),
  ]);
  return {
    templates,
    submissions: forms
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
      .map((s) => ({
        ...s,
        employee_name: s.employee?.full_name ?? "—",
        template: s.form?.title ?? "—",
      })),
  };
}

export const formUrl = (id: string) =>
  new URL("/digital-form/" + encodeURIComponent(id), window.location.origin).href;
export async function copyForm(id: string) {
  try {
    await navigator.clipboard.writeText(formUrl(id));
    toast.success("تم نسخ رابط الاستمارة");
  } catch {
    toast.error("تعذر النسخ إلى الحافظة");
  }
}
