import { TrainingMatrix } from "@/components/TrainingMatrix";
import { direction, ui } from "@/lib/ui-language";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { certificationDb as db, loadCenter } from "@/lib/certification-center";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { MetricCard } from "@/components/MetricCard";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { searchCourses } from "@/lib/certification-center";
import { CertificateRecordDialog, type CertificateAction } from "@/components/CertificateRecordDialog";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Award,
  BellRing,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Funnel,
  GraduationCap,
  Search,
  ShieldCheck,
  TicketCheck,
  UserRound,
} from "lucide-react";

const statusTone: Record<string, string> = {
  active: "bg-emerald-600 text-white hover:bg-emerald-600",
  expiring_soon: "bg-amber-500 text-white hover:bg-amber-500",
  expired: "bg-rose-600 text-white hover:bg-rose-600",
  undated: "bg-muted text-foreground",
  superseded: "bg-muted text-foreground",
  pending_approval: "bg-slate-500 text-white hover:bg-slate-500",
  approved: "bg-blue-600 text-white hover:bg-blue-600",
  rejected: "bg-red-600 text-white hover:bg-red-600",
  completed: "bg-emerald-700 text-white hover:bg-emerald-700",
};

const statusLabel: Record<string, string> = {
  active: "سارية",
  expiring_soon: "قريبة من الانتهاء",
  expired: "منتهية",
  undated: "بلا تاريخ انتهاء",
  superseded: "إصدار سابق",
  pending_approval: "قيد الاعتماد",
  approved: "موافق عليه",
  rejected: "مرفوض",
  completed: "مكتمل",
};

export const Route = createFileRoute("/_authenticated/certifications")({
  head: () => ({
    meta: [
      { title: ui("الشهادات والدورات — مركز التدريب والتأهيل") },
      {
        name: "description",
        content: "إدارة الشهادات والدورات التدريبية وطلبات الاعتماد.",
      },
    ],
  }),
  component: CertificationsPage,
});

function CertificationsPage() {
  const { user, isHR, isCompanyManager } = useAuth();
  const canManage = isHR || isCompanyManager;
  const [recordAction, setRecordAction] = useState<CertificateAction>();
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [specialtyFilter, setSpecialtyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tab,setTab]=useState("overview");
  const [page,setPage]=useState(0);
  const [courseSearch,setCourseSearch]=useState("");
  const termFilter=useDebouncedValue(search.trim());
  const courseTerm=useDebouncedValue(courseSearch.trim());
  const courseOptions=useQuery({
    queryKey:["certificate-course-options",user?.id,courseTerm],
    enabled:!!user && (tab==="request"||recordAction?.mode==="add"),
    queryFn:()=>searchCourses(courseTerm),
    staleTime:0,
  });
  const center = useQuery({
    queryKey:["certification-center",user?.id,tab,termFilter,statusFilter,departmentFilter,specialtyFilter,page],
    queryFn:()=>loadCenter(tab==="archive"?"overview":tab,termFilter,tab==="archive"?"superseded":statusFilter,departmentFilter,specialtyFilter,page),
    enabled:!!user && tab!=="matrix",
    placeholderData:(previous,previousQuery)=>previousQuery?.queryKey[1]===user?.id&&previousQuery?.queryKey[2]===tab?previous:undefined
  });
  const {certifications:filteredCertifications=[],requests=[],departments=[],register,total=0}=center.data??{};
  const courses=tab==="settings"?center.data?.courses??[]:courseOptions.data??[];
  function resetFilters(){
    setPage(0);setSearch("");setDepartmentFilter("all");setSpecialtyFilter("all");setStatusFilter("all");setSelectedRequestId("");
  }
  function switchSection(key:string){resetFilters();setCourseSearch("");setTab(key)}
  const profile = useQuery({
    queryKey: ["certification-profile", user?.id],
    enabled: !!user && tab==="approvals",
    queryFn: async () => {
      const { data, error } = await db
        .from("profiles")
        .select("employee_id")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data?.employee_id as string | null;
    },
  });
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState(false);
  const [employeeLabel, setEmployeeLabel] = useState("");
  const employeeTerm = useDebouncedValue(term.trim());
  const people = useQuery({
    queryKey: ["training-employees", user?.id, employeeTerm],
    enabled: !!user && tab==="request" && !!employeeTerm && employeeTerm===term.trim(),
    queryFn: async () => {
      const pattern = '"%' + employeeTerm.replace(/["\\%_*]/g, " ") + '%"';
      const { data, error } = await supabase
        .from("employees")
        .select("id,full_name,employee_no,department_name,departments(name)")
        .eq("status", "active")
        .or("full_name.ilike." + pattern + ",employee_no.ilike." + pattern)
        .order("full_name")
        .limit(40);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const [selectedCourse, setSelectedCourse] = useState("");
  const [requestType, setRequestType] = useState<"new" | "renewal">("new");
  const [approver, setApprover] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [selectedRequestId, setSelectedRequestId] = useState("");
  const [completion, setCompletion] = useState({
    certificateNo: "",
    issueDate: "",
    expiryDate: "",
    renewalDate: "",
    attachmentUrl: "",
  });

  const selectedRequest = requests.find((request) => request.id === selectedRequestId) ?? null;

  const assigned = departments.filter((d) => d.manager_user_id);
  async function save(
    action: () => PromiseLike<{ error: { message: string } | null }>,
    after?: () => void,
  ) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await action();
      if (error) throw Error(error.message);
      after?.();
      await center.refetch();
      toast.success(ui("تم الحفظ"));
    } catch (e) {
      toast.error(e instanceof Error ? ui(e.message) : ui("تعذر الحفظ"));
    } finally {
      setBusy(false);
    }
  }
  function handleCreateRequest(e: FormEvent) {
    e.preventDefault();
    if (!selectedEmployee || !selectedCourse || !approver)
      return toast.error(ui("اختر الموظف والدورة وجهة الاعتماد"));
    void save(
      () =>
        db
          .from("training_requests")
          .insert({
            employee_id: selectedEmployee,
            course_type_id: selectedCourse,
            target_department_id: approver,
            request_type: requestType,
            notes: requestNote,
            requested_by: user?.id,
          }),
      () => {
        setSelectedCourse("");switchSection("approvals");
        setRequestNote("");
        setSelectedEmployee("");
        setEmployeeLabel("");
        setTerm("");
      },
    );
  }
  function handleDecision(id: string, decision: string, note: string) {
    void save(() =>
      db
        .from("training_requests")
        .update({
          status: decision === "approve" ? "approved" : "rejected",
          approved_by: user?.id,
          approved_at: new Date().toISOString(),
          rejection_reason: decision === "reject" ? note : null,
        })
        .eq("id", id)
        .eq("status", "pending_approval")
        .select("id")
        .single(),
    );
  }
  function handleCompletion(e: FormEvent) {
    e.preventDefault();
    if (!selectedRequest) return;
    const issue = selectedRequest.request_type === "renewal" ? completion.renewalDate : completion.issueDate;
    void save(
      () =>
        db.rpc("complete_training_request", {
          p_request: selectedRequest.id,
          p_number: completion.certificateNo,
          p_issue: issue,
          p_expiry: completion.expiryDate || null,
          p_renewal: selectedRequest.request_type === "renewal" ? issue : null,
          p_attachment: completion.attachmentUrl || null,
        }),
      () => setSelectedRequestId(""),
    );
  }
  const pager=total>20||page>0?<div className="flex flex-wrap items-center justify-between gap-2 text-sm">
    <span>{total} نتيجة · صفحة {page+1} من {Math.max(1,Math.ceil(total/20))}</span>
    <div className="flex gap-2"><Button variant="outline" disabled={page===0||center.isFetching} onClick={()=>setPage(page-1)}>السابق</Button>
    <Button variant="outline" disabled={(page+1)*20>=total||center.isFetching} onClick={()=>setPage(page+1)}>التالي</Button></div>
  </div>:null;
  return (
    <div className="min-w-0 space-y-5 p-3 md:p-6" dir={direction()}>
      <div className="operations-banner flex flex-col gap-4 rounded-2xl border p-5 md:flex-row md:items-center md:justify-between md:p-7">
        <div>
          <p className="mb-1 flex items-center gap-2 text-sm text-muted-foreground"><Award className="size-4 text-primary" />{ui("إدارة الموارد البشرية والتأهيل")}</p>
          <h1 className="text-3xl font-bold">{ui("الشهادات والدورات")}</h1>
        </div>
        {tab==="overview" && canManage && <Button onClick={() => setRecordAction({ mode: "add" })}>{ui("إضافة شهادة مسجّلة")}</Button>}
      </div>
      {recordAction && <CertificateRecordDialog action={recordAction} courses={courseOptions.data??[]} courseSearch={courseSearch} setCourseSearch={setCourseSearch} loadingCourses={courseOptions.isFetching} coursesFailed={courseOptions.isError}
        onClose={() => setRecordAction(undefined)} onSaved={() => { setRecordAction(undefined); void center.refetch(); }} />}

      <Tabs value={tab} onValueChange={switchSection} dir={direction()} className="space-y-5">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-2 bg-transparent p-0 lg:grid-cols-3 xl:grid-cols-6">
          {[["overview","سجل الشهادات"],["archive","أرشيف الشهادات"],...(canManage?[["matrix","مصفوفة التدريب"]]:[]),["settings","دليل الدورات"],["request","طلب تدريب جديد"],["approvals","الطلبات والموافقات"]].map(([key,label])=>
            <TabsTrigger value={key} key={key} className="min-h-12 whitespace-normal rounded-xl border bg-card data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">{label}</TabsTrigger>)}
        </TabsList>
        {tab==="matrix" ? <TabsContent value="matrix">{canManage && user && <TrainingMatrix userId={user.id}/>}</TabsContent> : center.error?<Card role="alert" className="space-y-3 p-5"><p>تعذر تحميل بيانات القسم · {center.error.message}</p><Button onClick={()=>center.refetch()}>إعادة المحاولة</Button></Card>:
          !center.data?<p role="status">جارٍ تحميل البيانات…</p>:<>
        {center.isFetching&&<p role="status">تحديث النتائج…</p>}
        <TabsContent value="archive" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
            <div><h2 className="font-bold">الإصدارات السابقة · {total}</h2>
              <p className="text-sm text-muted-foreground">شهادات حلّ محلها إصدار أحدث، محفوظة للمراجعة دون تعديل.</p></div>
            <Input className="sm:max-w-xs" aria-label="بحث في الأرشيف" placeholder="الموظف أو الشهادة أو الدورة" value={search}
              onChange={e=>{setPage(0);setSearch(e.target.value)}}/>
          </div>
          {center.isFetching || termFilter!==search.trim() ? <p role="status">جارٍ تحديث الأرشيف…</p> :
            !filteredCertifications.length ? <p>لا توجد إصدارات سابقة مطابقة.</p> :
            <div className="grid gap-3 lg:grid-cols-2">{filteredCertifications.map(row=>
              <article key={row.id} className="min-w-0 space-y-3 rounded-xl border border-s-4 border-s-slate-400 bg-card p-4 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-center justify-between gap-2"><strong>{row.employee_name}</strong>
                  <Badge variant="secondary">إصدار سابق</Badge></div>
                <div>{row.course_type} · <bdi>{row.certificate_no||"بلا رقم"}</bdi></div>
                <p className="text-sm text-muted-foreground">الإصدار {row.issue_date||"غير مسجل"}　 الانتهاء {row.expiry_date||"بلا تاريخ"}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {canManage&&<Button size="sm" variant="outline" onClick={()=>setRecordAction({mode:"history",row})}>سجل التعديلات</Button>}
                  {row.attachment_url && /^https:\/\//i.test(row.attachment_url) ?
                    <Button asChild size="sm"><a href={row.attachment_url} target="_blank" rel="noopener noreferrer">معاينة المرفق</a></Button> :
                    <span className="text-sm text-muted-foreground">لا يوجد رابط معاينة متاح</span>}
                </div>
              </article>)}</div>}
          {pager}
        </TabsContent>
        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {(["expired","expiring_soon","active"] as const).map((key,i)=>
              <button type="button" key={key} aria-pressed={statusFilter===key} className="rounded-xl text-start aria-pressed:ring-2 aria-pressed:ring-primary" onClick={()=>{setStatusFilter(statusFilter===key?"all":key);setPage(0)}}>
                <MetricCard title={statusLabel[key]} value={register?.counts?.[key]??0} icon={[BellRing,Clock3,CheckCircle2][i]}
                  tone={key==="expired"?"destructive":key==="active"?"success":"warning"} detail={["ابدأ التجديد الآن","تنتهي خلال 30 يوماً","صلاحيتها تتجاوز 30 يوماً"][i]}/>
              </button>)}
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Funnel className="h-4 w-4" />{ui(" المرشحات")}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-5">
              <div className="space-y-2 md:col-span-2">
                <Label>{ui("بحث")}</Label>
                <div className="relative">
                  <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => {setPage(0);setSearch(e.target.value)}}
                    placeholder={ui("اسم الموظف، رقم الشهادة أو الدورة")}
                    aria-label={ui("بحث في سجل الشهادات")}
                    className="pr-10"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>{ui("القسم")}</Label>
                <Select value={departmentFilter} onValueChange={v=>{setPage(0);setDepartmentFilter(v)}}>
                  <SelectTrigger>
                    <SelectValue placeholder={ui("الكل")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{ui("الكل")}</SelectItem>
                    {(register?.departments??[]).map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{ui("التخصص")}</Label>
                <Select value={specialtyFilter} onValueChange={v=>{setPage(0);setSpecialtyFilter(v)}}>
                  <SelectTrigger>
                    <SelectValue placeholder={ui("الكل")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{ui("الكل")}</SelectItem>
                    {(register?.specialties??[]).map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{ui("الحالة")}</Label>
                <Select value={statusFilter} onValueChange={v=>{setPage(0);setStatusFilter(v)}}>
                  <SelectTrigger>
                    <SelectValue placeholder={ui("الكل")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{ui("الكل")}</SelectItem>
                    <SelectItem value="active">{ui("سارية")}</SelectItem>
                    <SelectItem value="expiring_soon">{ui("قريبة من الانتهاء")}</SelectItem>
                    <SelectItem value="expired">{ui("منتهية")}</SelectItem>
                    <SelectItem value="undated">{ui("بلا تاريخ انتهاء")}</SelectItem>
                    <SelectItem value="superseded">{ui("إصدار سابق")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>سجل الصلاحية · {total}</CardTitle><Button variant="outline" onClick={resetFilters}>مسح المرشحات</Button></div>
              <p className="text-sm text-muted-foreground">تظهر أقدم تواريخ الانتهاء أولاً. افتح السجل لمراجعة التعديلات أو جدّد الشهادة لإصدار نسخة جديدة.</p>
            </CardHeader>
            <CardContent className="grid gap-3 lg:hidden">
              {filteredCertifications.map(row=><article className="grid gap-3 rounded-xl border p-4" key={row.id}>
                <div className="flex flex-wrap justify-between gap-2"><strong>{row.employee_name} · <bdi>{row.employee_no}</bdi></strong>
                <Badge className={statusTone[row.status]}>{statusLabel[row.status]}</Badge></div>
                <p>{row.course_type} · {row.certificate_no||"دون رقم"}</p>
                <p className="text-sm text-muted-foreground">{row.department} · {row.specialty}</p>
                <p>الإصدار <bdi>{row.issue_date||"—"}</bdi> · الانتهاء <bdi>{row.expiry_date||"—"}</bdi></p>
                <div className="flex flex-wrap gap-2">
                  {canManage&&<>{row.status!=="superseded"&&<Button onClick={()=>setRecordAction({mode:"renew",row})}>تجديد</Button>}
                  <Button variant="outline" onClick={()=>setRecordAction({mode:"edit",row})}>تعديل</Button>
                  <Button variant="outline" onClick={()=>setRecordAction({mode:"history",row})}>السجل</Button></>}
                  {row.attachment_url&&/^https?:\/\//i.test(row.attachment_url)&&<Button asChild variant="outline"><a target="_blank" rel="noreferrer" href={row.attachment_url}>المرفق</a></Button>}
                </div>
              </article>)}
              {!filteredCertifications.length&&<p>لا توجد شهادات مطابقة. جرّب مسح المرشحات.</p>}
            </CardContent>
            <CardContent className="hidden overflow-x-auto lg:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{ui("الموظف")}</TableHead>
                    <TableHead>{ui("الرقم")}</TableHead>
                    <TableHead>{ui("نوع الدورة")}</TableHead>
                    <TableHead>{ui("تاريخ الإصدار")}</TableHead>
                    <TableHead>{ui("تاريخ الانتهاء")}</TableHead>
                    <TableHead>{ui("الأيام المتبقية")}</TableHead>
                    <TableHead>{ui("الحالة")}</TableHead>
                    {canManage && <TableHead>{ui("الإجراءات")}</TableHead>}
                    <TableHead>{ui("المرفق")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCertifications.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <div>
                          <p className="font-semibold">{row.employee_name}</p>
                          <p className="text-xs text-muted-foreground">{row.department}</p>
                        </div>
                      </TableCell>
                      <TableCell><bdi>{row.employee_no}</bdi>{row.certificate_no && <p className="text-xs text-muted-foreground"><bdi>{row.certificate_no}</bdi></p>}</TableCell>
                      <TableCell>{row.course_type}</TableCell>
                      <TableCell>{row.issue_date}</TableCell>
                      <TableCell>{row.expiry_date}</TableCell>
                      <TableCell>
                        {row.days_remaining === null
                          ? "—"
                          : row.days_remaining === 0 ? ui("ينتهي اليوم") : row.days_remaining > 0
                            ? ((row.days_remaining) + ui(" يوم"))
                            : ((Math.abs(row.days_remaining)) + ui(" يوم متأخرة"))}
                      </TableCell>
                      <TableCell>
                        <Badge className={statusTone[row.status]}>{ui(statusLabel[row.status])}</Badge>
                      </TableCell>
                      {canManage && <TableCell>
                        <div className="flex min-w-28 flex-wrap gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setRecordAction({ mode: "edit", row })}>{ui("تعديل")}</Button>
                          {row.status !== "superseded" && <Button size="sm" variant={["expired","expiring_soon"].includes(row.status)?"default":"outline"} onClick={() => setRecordAction({ mode: "renew", row })}>{ui("تجديد")}</Button>}
                          <Button size="sm" variant="ghost" onClick={() => setRecordAction({ mode: "history", row })}>{ui("السجل")}</Button>
                        </div>
                      </TableCell>}
                      <TableCell>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={
                            !row.attachment_url || !/^https?:\/\//i.test(row.attachment_url)
                          }
                          onClick={() =>
                            window.open(row.attachment_url ?? "", "_blank", "noopener,noreferrer")
                          }
                        >{ui("معاينة")}</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!filteredCertifications.length && (
                    <TableRow>
                      <TableCell colSpan={canManage ? 9 : 8} className="h-20 text-center text-muted-foreground">{ui("لا توجد شهادات مطابقة للفلتر الحالي.")}</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {pager}
        </TabsContent>

        <TabsContent value="request" className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4" />{ui(" طلب دورة تدريبية")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={handleCreateRequest}>
                <div className="space-y-2">
                  <Label>{ui("الموظف")}</Label>
                  <Input
                    aria-label={ui("بحث الموظفين")}
                    placeholder={ui("ابحث بالاسم أو الرقم الوظيفي")}
                    value={term}
                    onChange={(e) => {
                      setTerm(e.target.value);
                      setSelectedEmployee("");
                      setEmployeeLabel("");
                    }}
                  />
                  {!selectedEmployee && term && (
                    <div className="max-h-52 overflow-auto">
                      {people.isFetching
                        ? ui("جارٍ البحث…")
                        : people.error
                          ? ui("تعذر البحث")
                          : !people.data?.length
                            ? ui("لا توجد نتائج")
                            : people.data.map((p) => {
                                const label = [
                                  p.full_name,
                                  p.employee_no,
                                  p.departments?.name ?? p.department_name,
                                ]
                                  .filter(Boolean)
                                  .join(" · ");
                                return (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    key={p.id}
                                    className="block"
                                    onClick={() => {
                                      setSelectedEmployee(p.id);
                                      setEmployeeLabel(label);
                                      setTerm("");
                                    }}
                                  >
                                    {ui(label)}
                                  </Button>
                                );
                              })}
                    </div>
                  )}
                  {employeeLabel}
                </div>

                <div className="space-y-2">
                  <Label>{ui("نوع الدورة")}</Label>
                  <Input placeholder="ابحث عن الدورة بالاسم" value={courseSearch} onChange={event=>{setCourseSearch(event.target.value);setSelectedCourse("")}}/>
                {courseOptions.isError&&<p role="alert">تعذر تحميل الدورات</p>}
                <Select value={selectedCourse} onValueChange={setSelectedCourse}>
                    <SelectTrigger>
                      <SelectValue placeholder={ui("اختر الدورة")} />
                    </SelectTrigger>
                    <SelectContent>
                      {courses
                        .filter((c) => c.is_active)
                        .map((course) => (
                          <SelectItem key={course.id} value={course.id}>
                            {course.name_ar}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>{ui("نوع الطلب")}</Label>
                  <Select
                    value={requestType}
                    onValueChange={(value) => setRequestType(value as "new" | "renewal")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="new">{ui("جديد")}</SelectItem>
                      <SelectItem value="renewal">{ui("تجديد")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>{ui("جهة الاعتماد")}</Label>
                  <Select value={approver} onValueChange={setApprover}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {assigned.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>{ui("ملاحظات الطلب")}</Label>
                  <Textarea
                    value={requestNote}
                    onChange={(e) => setRequestNote(e.target.value)}
                    rows={4}
                    placeholder={ui("أدخل تفاصيل الطلب أو سبب التحديث")}
                  />
                </div>

                <Button
                  disabled={busy || !selectedEmployee || !approver || !selectedCourse}
                  className="w-full"
                  type="submit"
                >
                  <BellRing className="ml-2 h-4 w-4" />{ui("إرسال الطلب")}</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui("ملخص المراجعة السريعة")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="font-semibold text-foreground">{ui("معلومات الطلب")}</p>
                <p className="mt-2">{ui("العضو: ")}{employeeLabel}</p>
                <p>{ui("الدورة: ")}{courses.find((course) => course.id === selectedCourse)?.name_ar}</p>
                <p>{ui("نوع الطلب: ")}{requestType === "new" ? ui("جديد") : ui("تجديد")}</p>
                <p>{ui("جهة الاعتماد: ")}{departments.find((d) => d.id === approver)?.name}</p>
              </div>
              <div className="rounded-xl border border-dashed p-3">
                <p className="font-medium text-foreground">{ui("التدفق المتاح")}</p>
                <ul className="mt-2 list-inside list-disc space-y-1">
                  <li>{ui("يرسل الطلب إلى جهة الاعتماد المختارة.")}</li>
                  <li>{ui("تفعيل الموافقة من قبل مدير القسم أو مسؤول التدريب.")}</li>
                  <li>{ui("تحديث السجل بعد إكمال الدورة وتسجيل الشهادة.")}</li>
                </ul>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="approvals" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4" />{ui(" الطلبات المحالة وقيد التدريب")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <select aria-label="مرحلة الطلب" className="min-h-10 rounded-lg border bg-background px-3" value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setSelectedRequestId("");setPage(0)}}>
                <option value="all">كل مراحل الطلب</option>{["pending_approval","approved","completed","rejected"].map(k=><option key={k} value={k}>{statusLabel[k]}</option>)}
              </select>
              {!requests.length && <p>{ui("لا توجد طلبات دورات.")}</p>}
              {requests.map((request) => (
                <div key={request.id} className="rounded-xl border p-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="font-semibold">
                        {request.employee_name} · {request.employee_no}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {request.course_type} ·{" "}
                        {request.request_type === "new" ? ui("طلب جديد") : ui("تجديد")}
                      </p>
                    </div>
                    <Badge
                      className={
                        statusTone[request.status as keyof typeof statusTone] ??
                        "bg-slate-500 text-white"
                      }
                    >
                      {statusLabel[request.status] ?? request.status}
                    </Badge>
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">{ui("جهة الاعتماد: ")}{request.approver}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{ui("ملاحظات: ")}{request.notes}</p>

                  {request.status === "pending_approval" &&
                    (canManage ||
                      (profile.data === request.target_approver_id && !!profile.data)) && (
                      <div className="mt-4 flex gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            handleDecision(request.id, "approve", "تمت الموافقة من جهة الاعتماد")
                          }
                        >{ui("موافقة")}</Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleDecision(request.id, "reject", "تم الرفض لعدم استيفاء الشروط")
                          }
                        >{ui("رفض")}</Button>
                      </div>
                    )}

                  {canManage && request.status === "approved" && (
                    <Button
                      className="mt-3"
                      size="sm"
                      onClick={() => {
                        setCompletion({ certificateNo: "", issueDate: "", expiryDate: "", renewalDate: "", attachmentUrl: "" });
                        setSelectedRequestId(request.id);
                        setCompletion({
                          certificateNo: "",
                          issueDate: "",
                          renewalDate: "",
                          expiryDate: "",
                          attachmentUrl: "",
                        });
                      }}
                    >
                      <TicketCheck className="ml-2 h-4 w-4" />{ui("ترحيل الشهادة")}</Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {pager}
          {selectedRequest && (
            <Card>
              <CardHeader>
                <CardTitle>{ui("إكمال الطلب المختار")}</CardTitle>
              </CardHeader>
              <CardContent>
                <form className="space-y-4" onSubmit={handleCompletion}>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label>{ui("رقم الشهادة")}</Label>
                      <Input
                        value={completion.certificateNo}
                        onChange={(e) =>
                          setCompletion((prev) => ({ ...prev, certificateNo: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>
                        {selectedRequest.request_type === "new" ? ui("تاريخ الإصدار") : ui("تاريخ التجديد")}
                      </Label>
                      <Input
                        required
                        type="date"
                        value={
                          selectedRequest.request_type === "new"
                            ? completion.issueDate
                            : completion.renewalDate
                        }
                        onChange={(e) =>
                          setCompletion((prev) => ({
                            ...prev,
                            [selectedRequest.request_type === "new" ? "issueDate" : "renewalDate"]:
                              e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>{ui("تاريخ الانتهاء، إن وجد")}</Label>
                      <Input
                        type="date"
                        value={completion.expiryDate}
                        onChange={(e) =>
                          setCompletion((prev) => ({ ...prev, expiryDate: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>{ui("رابط المرفق")}</Label>
                      <Input
                        value={completion.attachmentUrl}
                        onChange={(e) =>
                          setCompletion((prev) => ({ ...prev, attachmentUrl: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <Button disabled={busy} type="submit" className="w-full">
                    <CheckCircle2 className="ml-2 h-4 w-4" />{ui("حفظ وإنهاء الطلب")}</Button>
                </form>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="settings" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{"دليل الدورات وفترات الصلاحية"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {canManage && (
                <form
                  className="grid items-end gap-3 rounded-xl border bg-muted/30 p-4 md:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    const values = Object.fromEntries(new FormData(f));
                    void save(
                      () =>
                        db
                          .from("training_course_types")
                          .insert({
                            ...values,
                            default_validity_months: Number(values.default_validity_months),
                          }),
                      () => f.reset(),
                    );
                  }}
                >
                  <Input name="name_ar" placeholder={ui("اسم الدورة بالعربية")} required />
                  <Input name="code" placeholder={ui("رمز الدورة")} required />
                  <label>{ui("الصلاحية بالأشهر")}<Input type="number" name="default_validity_months" min="1" required />
                  </label>
                  <select required name="department_id" aria-label={ui("القسم")}>
                    <option value="">{ui("اختر القسم")}</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <Button disabled={busy}>{ui("إضافة نوع دورة")}</Button>
                </form>
              )}
              <Input placeholder="بحث بالاسم أو رمز الدورة" value={search} onChange={e=>{setPage(0);setSearch(e.target.value)}}/>
              {!courses.length && <p>{ui("لا توجد أنواع دورات مسجلة.")}</p>}
              {courses.map((course) => (
                <div
                  key={course.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                >
                  <div>
                    <p className="font-semibold">{course.name_ar}</p>
                    <p className="text-sm text-muted-foreground">{ui("الرمز: ")}{course.code} · {course.default_validity_months}{ui(" شهر")}</p>
                  </div>
                  <Badge
                    className={
                      course.is_active ? "bg-emerald-600 text-white" : "bg-slate-500 text-white"
                    }
                  >
                    {course.is_active ? ui("نشط") : ui("غير نشط")}
                  </Badge>
                  {canManage && (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void save(() =>
                          db
                            .from("training_course_types")
                            .update({
                              default_validity_months: Number(f.get("months")),
                              is_active: f.has("active"),
                            })
                            .eq("id", course.id)
                            .select("id")
                            .single(),
                        );
                      }}
                    >
                      <Input
                        aria-label={ui("مدة الصلاحية بالأشهر")}
                        type="number"
                        name="months"
                        min="1"
                        required
                        defaultValue={course.default_validity_months}
                      />
                      <label>
                        <input name="active" type="checkbox" defaultChecked={course.is_active} />{ui("نشط")}</label>
                      <Button disabled={busy}>{ui("حفظ")}</Button>
                    </form>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {pager}
        </TabsContent>
        </>}
      </Tabs>
    </div>
  );
}
