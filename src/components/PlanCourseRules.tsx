import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ui } from "@/lib/ui-language";
import { toast } from "sonner";

export function PlanCourseRules({ userId }: { userId: string }) {
  const [open,setOpen] = useState(false);
  const [title,setTitle] = useState("");
  const [course,setCourse] = useState("");
  const [search,setSearch] = useState("");
  const [term,setTerm] = useState("");
  const query = useQuery({
    queryKey:["plan-course-rules",userId,term], enabled:open, retry:false,
    queryFn:async()=>{
      const jobs = await supabase.from("report_catalog_items").select("id,name").eq("kind","worker_specialty")
        .eq("is_archived",false).ilike("name","%"+term+"%").order("name").limit(50);
      if(jobs.error) throw jobs.error;
      const courses = await supabase.from("training_course_types").select("id,name_ar").eq("is_active",true)
        .order("name_ar").limit(100);
      if(courses.error) throw courses.error;
      return {jobs:jobs.data,courses:courses.data};
    },
  });
  const save=useMutation({
    mutationFn:async()=>{
      const {error}=await (supabase as any).from("plan_required_courses").insert({specialty_id:title,course_type_id:course});
      if(error) throw new Error(error.code==="23505"?ui("الشهادة مطلوبة مسبقاً"):error.message);
    },
    onSuccess:()=>{toast.success(ui("تم تثبيت شرط المؤهل"));setCourse("");},
    onError:e=>toast.error(e.message),
  });
  return <details className="rounded-xl border p-3" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-bold">{ui("شروط مؤهلات التكليف")}</summary>
    <p className="my-2 text-sm">{ui("الربط يلزم كل مكلّف بالتخصص بشهادة تغطي يوم العمل. لا تكفي مشاركة الموظف بالدورة.")}</p>
    <div className="flex flex-wrap gap-2">
      <input className="rounded-md border bg-background px-2" placeholder={ui("بحث عن تخصص")} value={search} onChange={e=>setSearch(e.target.value)} />
      <Button type="button" variant="outline" onClick={()=>{setTerm(search.trim());setTitle("");}}>{ui("بحث")}</Button>
    </div>
    {query.isError ? <p role="alert">{query.error.message}</p> : !query.data ? ui("جارٍ التحميل…") :
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <select className="min-w-0 rounded-md border bg-background p-2" aria-label={ui("التخصص")} value={title} onChange={e=>setTitle(e.target.value)}>
          <option value="">{ui("التخصص")}</option>
          {query.data.jobs.map(j=><option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
        <select className="min-w-0 rounded-md border bg-background p-2" aria-label={ui("الشهادة المطلوبة")} value={course} onChange={e=>setCourse(e.target.value)}>
          <option value="">{ui("الشهادة المطلوبة")}</option>
          {query.data.courses.map(c=><option key={c.id} value={c.id}>{c.name_ar}</option>)}
        </select>
        <Button type="button" disabled={!course || !title || save.isPending} onClick={()=>save.mutate()}>{ui("تثبيت شرط المؤهل")}</Button>
      </div>}
  </details>;
}
