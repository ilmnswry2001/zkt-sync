import { useState, type FormEvent } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { certificationDb as db, type Certificate, type Course } from "@/lib/certification-center";
import { direction, ui } from "@/lib/ui-language";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { formatErrorMessage } from "@/lib/error-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type CertificateAction = { mode: "add" } | { mode: "edit" | "renew" | "history"; row: Certificate };

export function CertificateRecordDialog({ action, courses, onClose, onSaved, courseSearch, setCourseSearch, loadingCourses, coursesFailed }: {
  courseSearch:string;setCourseSearch:(term:string)=>void;loadingCourses:boolean;coursesFailed:boolean;
  action: CertificateAction; courses: Course[]; onClose: () => void; onSaved: () => void;
}) {
  const row = "row" in action ? action.row : undefined;
  const [term, setTerm] = useState("");
  const [employee, setEmployee] = useState<{ id: string; full_name: string }>();
  const search = useDirectorySearch(term);
  const people = useQuery({
    queryKey: ["certificate-record-employees", search.term],
    enabled: action.mode === "add" && !employee && search.valid && !search.waiting,
    queryFn: async () => {
      const pattern = '"%' + search.term.replace(/["\\%_*]/g, " ") + '%"';
      const { data, error } = await db.from("employees").select("id,full_name,employee_no").eq("status", "active")
        .or("full_name.ilike." + pattern + ",employee_no.ilike." + pattern).order("full_name").limit(25);
      if (error) throw error;
      return data ?? [];
    },
  });
  const history = useQuery({
    queryKey: ["certificate-record-history", row?.id],
    enabled: action.mode === "history",
    queryFn: async () => {
      const { data, error } = await db.rpc("read_employee_certificate_changes", { p_id: row!.id });
      if (error) throw error;
      return data as { changed_at: string; previous: { certificate_no?: string; issue_date?: string; expiry_date?: string } }[];
    },
  });
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const field = (name: string) => String(form.get(name) ?? "").trim() || null;
      const { error } = await db.rpc("save_employee_certificate", {
        p_mode: action.mode, p_id: row?.id ?? null, p_expected: row?.updated_at ?? null,
        p_employee: employee?.id ?? null, p_course: field("course"),
        p_number: field("number"), p_issue: field("issue"), p_expiry: field("expiry"), p_attachment: field("attachment"),
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(ui("تم حفظ الشهادة")); onSaved(); },
    onError: error => toast.error(ui(formatErrorMessage(error, "تعذر حفظ الشهادة"))),
  });
  const titles = { add: "إضافة شهادة مسجّلة", edit: "تعديل بيانات الشهادة", renew: "تجديد الشهادة", history: "سجل تعديلات الشهادة" };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!save.isPending) save.mutate(new FormData(event.currentTarget));
  };

  return <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
    <DialogContent dir={direction()} className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{ui(titles[action.mode])}</DialogTitle>
        <DialogDescription>{action.mode === "renew" ? ui("يُنشأ إصدار جديد وتبقى الشهادة السابقة في السجل.") : ui("هذا السجل خاص بالشهادات الصادرة، وتُدار طلبات التدريب بصورة مستقلة.")}</DialogDescription>
      </DialogHeader>
      {row && <p className="rounded-lg bg-muted p-3 text-sm">{row.employee?.full_name} · {row.course?.name_ar}</p>}
      {action.mode === "history" ? (
        <div className="space-y-2">
          {history.isPending ? <p role="status">{ui("جارٍ تحميل السجل…")}</p> : history.isError ? <p role="alert">{ui("تعذر تحميل السجل")}</p>
            : history.data.length ? <ul className="divide-y rounded-lg border">{history.data.map((item, index) => (
              <li key={index} className="space-y-1 p-3 text-sm">
                <time dateTime={item.changed_at}>{new Date(item.changed_at).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" })}</time>
                <p>{ui("الرقم السابق ")}{item.previous.certificate_no ?? "—"}</p>
                <p>{ui("الإصدار والانتهاء ")}{item.previous.issue_date ?? "—"} · {item.previous.expiry_date ?? "—"}</p>
              </li>
            ))}</ul> : <p>{ui("لا توجد تعديلات مسجلة.")}</p>}
        </div>
      ) : <form className="space-y-4" onSubmit={submit}>
        {action.mode === "add" && <>
          <label className="flex flex-col gap-2">{ui("الموظف")}
            <Input value={employee?.full_name ?? term} onChange={event => { setEmployee(undefined); setTerm(event.target.value); }} placeholder={ui("ابحث بالاسم أو الرقم")} />
          </label>
          {!employee && search.valid && <div className="max-h-36 overflow-auto rounded border">
            {people.isFetching || search.waiting ? <p className="p-2">{ui("جارٍ البحث…")}</p> : people.isError ? <p role="alert" className="p-2">{ui("تعذر البحث")}</p>
              : people.data?.length ? people.data.map(person => <Button className="h-auto w-full justify-start whitespace-normal" key={person.id} variant="ghost" type="button" onClick={() => setEmployee(person)}>{person.full_name} · {person.employee_no}</Button>)
              : <p className="p-2">{ui("لا توجد نتائج")}</p>}
          </div>}
          <label className="flex flex-col gap-2">{ui("الدورة المرتبطة")}
            <Input aria-label="بحث عن دورة" placeholder="ابحث عن الدورة" value={courseSearch} onChange={e=>setCourseSearch(e.target.value)}/>
            {loadingCourses?"جارٍ البحث…":coursesFailed?"تعذر تحميل الدورات":!courses.length?"لا توجد دورة مطابقة":null}
            <select key={courseSearch} className="h-9 rounded-md border bg-background px-2" name="course" required defaultValue="">
              <option value="" disabled>{ui("اختر الدورة")}</option>
              {courses.filter(course => course.is_active).map(course => <option key={course.id} value={course.id}>{course.name_ar}</option>)}
            </select>
          </label>
        </>}
        <label className="flex flex-col gap-2">{ui("رقم الشهادة")}<Input name="number" maxLength={160} defaultValue={action.mode === "edit" ? row?.certificate_no ?? "" : ""} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-2">{ui("تاريخ الإصدار")}<Input name="issue" type="date" required={action.mode !== "edit"} defaultValue={action.mode === "edit" ? row?.issue_date ?? "" : ""} /></label>
          <label className="flex flex-col gap-2">{ui("تاريخ الانتهاء، إن وجد")}<Input name="expiry" type="date" defaultValue={action.mode === "edit" ? row?.expiry_date ?? "" : ""} /></label>
        </div>
        <label className="flex flex-col gap-2">{ui("رابط مرفق HTTPS")}<Input name="attachment" type="url" dir="ltr" maxLength={2048} defaultValue={action.mode === "edit" ? row?.attachment_url ?? "" : ""} /></label>
        <Button type="submit" disabled={save.isPending || (action.mode === "add" && !employee)}>{save.isPending ? ui("جارٍ الحفظ…") : ui("حفظ الشهادة")}</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}
