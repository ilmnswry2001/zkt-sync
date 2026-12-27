import {RequestPreview,paidLabel,withdrawn} from "@/components/PersonnelRequestSheet";
import {usePageSelection} from "@/components/HrPrint";
import {
  AttendanceReview,

  type RevisionFields,
} from "@/components/AttendanceFormDocument";
import { direction, displayLocale, ui } from "@/lib/ui-language";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { formatErrorMessage } from "@/lib/error-message";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { actOnForm, createForm, getMyFormPowers } from "@/lib/forms.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MetricCard } from "@/components/MetricCard";
import { FormState, FormTrail } from "@/components/AttendanceFormDocument";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Check, Clock3, Eye, FileSignature, ListChecks, Plus, Play, Printer, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/attendance-forms")({
  head: () => ({
    meta: [
      { title: ui("الاستمارات الإلكترونية — موافقات الحضور والوقت الإضافي") },
      {
        name: "description",
        content:
          "إنشاء استمارات الحضور والوقت الإضافي والإجازات وتمريرها لمدير القسم ثم مدير الشركة ثم قسم التنفيذ لاحتسابها في التقرير الشهري.",
      },
      { property: "og:title", content: "الاستمارات الإلكترونية" },
      {
        property: "og:description",
        content: "دورة موافقات إلكترونية مرتبطة بالحضور الشهري والوقت الإضافي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FormsPage,
});

type FormRow = RevisionFields & {
  id: string;
  form_no: number;
  department_id: string | null;
  manager_approved_by: string | null;
  ceo_approved_by: string | null;
  work_date: string;
  kind: "attendance" | "overtime" | "leave" | "early_exit";
  day_status: string | null;
  overtime_hours: number;
  check_in: string | null;
  check_out: string | null;
  reason: string;
  status: "pending_manager" | "pending_ceo" | "pending_execution" | "executed" | "rejected";
  rejected_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  employees: { employee_no: string; full_name: string } | null;
  department: { name: string } | null;
  target: { name: string } | null;
};

const KIND_LABEL: Record<string, string> = {
  attendance: "حضور",
  overtime: "وقت إضافي",
  leave: "إجازة",
  early_exit: "خروج مبكر",
};
const STATUS_LABEL: Record<string, string> = {
  pending_manager: "بانتظار رئيس القسم",
  pending_ceo: "بانتظار مدير الشركة",
  pending_execution: "بانتظار إدخال البيانات",
  executed: "منفذة",
  rejected: "مرفوضة",
};
function FormsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [number, setNumber] = useState("");
  const [category, setCategory] = useState("all");
  const [filter, setFilter] = useState<string>("all");
  const [kind, setKind] = useState<"attendance" | "overtime" | "leave" | "early_exit">("attendance");
  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [employeeLabel, setEmployeeLabel] = useState("");
  const [search, setSearch] = useState("");
  const [preview,setPreview]=useState<FormRow[]>([]);
  const [selectedForm, setSelectedForm] = useState<FormRow | null>(null);

  const powersFn = useServerFn(getMyFormPowers);
  const createFn = useServerFn(createForm);
  const actFn = useServerFn(actOnForm);

  const { data: powers } = useQuery({ queryKey: ["form-powers"], queryFn: () => powersFn() });

  const { data: departments = [] } = useQuery({
    queryKey: ["departments-min"],
    queryFn: async () => {
      const { data, error } = await supabase.from("departments").select("id, name").order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });

  const lookup = useDirectorySearch(search);
  const { data: employeeResults, isError: employeeSearchFailed } = useQuery({
    queryKey: ["employees-search", lookup.term],
    enabled: open && lookup.valid && !lookup.waiting,
    queryFn: async ({ signal }) => {
      let query = supabase.from("employees").select("id, employee_no, full_name");
      for (const term of lookup.term.split(" ")) {
        query = query.or(`full_name.ilike.%${term}%,employee_no.ilike.%${term}%`);
      }
      const { data, error } = await query.order("employee_no").limit(20).abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const employees = lookup.valid && !lookup.waiting ? (employeeResults ?? []) : [];

  const { data: leaveTypes = [] } = useQuery({
    queryKey: ["forms", "leave-types"],
    enabled: kind === "leave",
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("leave_types")
        .select("id, name, is_paid")
        .eq("is_active", true)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return data as { id: string; name: string; is_paid: boolean }[];
    },
  });

  const list = useQuery({
    queryKey: ["forms", "register", filter, category, number, page],
    queryFn: async () => {
      let q = supabase
        .from("forms")
        .select(
          "id, form_no, department_id, manager_approved_by, ceo_approved_by, executed_by, print_layout, created_by, employee_id, updated_at, manager_approved_at, ceo_approved_at, executed_at, leave_end_date, leave_days, leave_types(name,is_paid), work_date, kind, day_status, overtime_hours, check_in, check_out, reason, status, rejection_reason, rejected_at, created_at, employees(employee_no, full_name), department:departments!forms_department_id_fkey(name), target:departments!forms_target_department_id_fkey(name)",
        )
        .order("created_at", { ascending: false })
        .order("id")
        .range(page * 25, page * 25 + 25);
      if (number) q = q.eq("form_no", Number(number));
      if (category !== "all") q = q.eq("kind", category as FormRow["kind"]);
      if (filter !== "all") q = q.eq("status", filter as FormRow["status"]);
      const { data, error } = await q;
      if (error) throw error;
      return data as unknown as FormRow[];
    },
  });

  const forms = list.data?.slice(0, 25) ?? [];
  const pick = usePageSelection(forms, JSON.stringify([filter,category,number,page]));
  const {
    data: statsRows = [],
    isLoading: statsLoading,
    isError: statsError,
  } = useQuery({
    queryKey: ["forms", "statistics"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("forms")
        .select("status, kind, overtime_hours")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data as { status: FormRow["status"]; kind: FormRow["kind"]; overtime_hours: number }[];
    },
  });

  const statistics = useMemo(
    () => ({
      total: statsRows.length,
      pending: statsRows.filter((f) => f.status.startsWith("pending_")).length,
      executed: statsRows.filter((f) => f.status === "executed").length,
      rejected: statsRows.filter((f) => f.status === "rejected").length,
      overtime: statsRows
        .filter((f) => f.kind === "overtime")
        .reduce((sum, f) => sum + Number(f.overtime_hours || 0), 0),
    }),
    [statsRows],
  );

  const create = useMutation({
    mutationFn: (payload: Parameters<typeof createForm>[0] extends never ? never : any) =>
      createFn({ data: payload }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["forms"] });
      setOpen(false);
      setEmployeeId("");
      setEmployeeLabel("");
      toast.success(ui("أُرسلت الاستمارة إلى رئيس القسم"));
    },
    onError: (e: any) => toast.error(ui(formatErrorMessage(e)) ?? ui("فشل إرسال الاستمارة")),
  });

  const act = useMutation({
    mutationFn: (payload: {
      form_id: string;
      expected_status: string;
      expected_updated: string;
      action: "approve" | "reject" | "execute" | "return";
      note?: string | null;
    }) => actFn({ data: payload }),
    onSuccess: ({ status }) => {
      qc.invalidateQueries({ queryKey: ["forms"] });
      qc.invalidateQueries({ queryKey: ["leaves"] });
      toast.success(ui(STATUS_LABEL[status as FormRow["status"]]));
    },
    onError: (e: any) => toast.error(ui(formatErrorMessage(e)) ?? ui("تعذر تنفيذ الإجراء")),
  });

  const decision = (row: FormRow) => ({ form_id: row.id, expected_status: row.status, expected_updated: row.updated_at });
  const missingApproval = (row: FormRow) => row.status === "pending_execution" &&
    !(row.manager_approved_at && row.manager_approved_by && row.ceo_approved_at && row.ceo_approved_by);
  const canAct = (row: FormRow) =>
    (row.status === "pending_manager" && powers?.manager && (powers.globalManager || powers.managerDepartmentIds.includes(row.department_id ?? ""))) ||
    (row.status === "pending_ceo" && powers?.ceo) ||
    (row.status === "pending_execution" && powers?.executor);

  return (
    <div dir={direction()} className="min-w-0 space-y-5">
      <header className="operations-banner flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-900 p-5 text-white sm:p-6">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-bold sm:text-3xl">
            <FileSignature className="size-7 text-teal-300" />
            {ui("الاستمارات الإلكترونية")}
          </h1>
          <p className="operations-date mt-2 text-sm text-slate-300">
            {ui("رئيس القسم ← مدير الشركة ← موظف إدخال البيانات · للموارد البشرية صلاحية كل مرحلة")}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="w-4 h-4 ml-2" />
              {ui(" استمارة جديدة")}
            </Button>
          </DialogTrigger>
          <DialogContent dir={direction()} className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileSignature className="text-primary" />
                {ui("استمارة إلكترونية جديدة")}
              </DialogTitle>
            </DialogHeader>
            <form
              className="grid grid-cols-2 gap-4 [&_label]:mb-2 [&>div]:min-w-0 [&_input]:bg-background [&_textarea]:bg-background"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (!employeeId) {
                  toast.error(ui("اختر الموظف"));
                  return;
                }
                create.mutate({
                  employee_id: employeeId,
                  target_department_id: (f.get("target_department_id") as string) || null,
                  work_date: f.get("work_date") as string,
                  leave_type_id: kind === "leave" ? leaveTypeId || leaveTypes[0]?.id : null,
                  kind,
                  day_status: kind === "leave" ? "leave" : kind === "attendance" ? "present" : null,
                  overtime_hours: kind === "overtime" ? Number(f.get("overtime_hours") || 0) : 0,
                  check_in: (f.get("check_in") as string) || null,
                  check_out: (f.get("check_out") as string) || null,
                  reason: f.get("reason") as string,
                });
              }}
            >
              <div className="col-span-2">
                <div className="mb-3 flex items-center gap-2 text-sm font-bold text-primary">
                  <span className="rounded-lg bg-primary/10 px-2 py-1">01</span>
                  {ui("بيانات الموظف")}
                </div>
                <Label>{ui("بحث الموظف (رقم أو اسم)")}</Label>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={ui("ابحث بحرفين أو رقمين على الأقل...")}
                />
              </div>
              <div className="col-span-2">
                <Label>{ui("الموظف")}</Label>
                {employeeSearchFailed && <p role="alert">{ui("تعذر البحث عن الموظفين.")}</p>}
                <Select
                  value={employeeId}
                  onValueChange={(id) => {
                    const employee = employees.find((item) => item.id === id);
                    if (employee) {
                      setEmployeeId(id);
                      setEmployeeLabel(`${employee.employee_no} — ${employee.full_name}`);
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={ui("اختر الموظف من قاعدة البيانات")}>
                      {employeeLabel || undefined}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.employee_no} — {e.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 flex items-center gap-2 border-t pt-3 text-sm font-bold text-primary">
                <span className="rounded-lg bg-primary/10 px-2 py-1">02</span>
                {ui("تفاصيل الطلب")}
              </div>
              <div>
                <Label>{ui("نوع الاستمارة")}</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="attendance">{ui("إثبات حضور")}</SelectItem>
                    <SelectItem value="overtime">{ui("وقت إضافي")}</SelectItem>
                    <SelectItem value="leave">{ui("إجازة")}</SelectItem>
                    <SelectItem value="early_exit">{ui("طلب خروج مبكر")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{ui("التاريخ")}</Label>
                <Input type="date" name="work_date" required />
              </div>
              {kind === "leave" && (
                <div className="col-span-2">
                  <Label>{ui("نوع الإجازة")}</Label>
                  <Select value={leaveTypeId || leaveTypes[0]?.id || ""} onValueChange={setLeaveTypeId}>
                    <SelectTrigger>
                      <SelectValue placeholder={ui("اختر نوع الإجازة")} />
                    </SelectTrigger>
                    <SelectContent>
                      {leaveTypes.map((type) => (
                        <SelectItem key={type.id} value={type.id}>
                          {type.name} · {type.is_paid ? ui("مدفوعة") : ui("بدون راتب")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="col-span-2">
                <Label>{ui("القسم المرسل إليه للموافقة")}</Label>
                <Select name="target_department_id">
                  <SelectTrigger>
                    <SelectValue placeholder={ui("اختر القسم")} />
                  </SelectTrigger>
                  <SelectContent>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {kind === "overtime" ? (
                <div>
                  <Label>{ui("ساعات الوقت الإضافي")}</Label>
                  <Input type="number" step="0.5" min="0" max="24" name="overtime_hours" defaultValue="1" />
                </div>
              ) : kind === "early_exit" ? (
                <div className="col-span-2">
                  <Label>{ui("وقت الخروج المطلوب")}</Label>
                  <Input type="time" name="check_out" required />
                </div>
              ) : (
                <>
                  <div>
                    <Label>{ui("وقت الدخول")}</Label>
                    <Input type="time" name="check_in" />
                  </div>
                  <div>
                    <Label>{ui("وقت الخروج")}</Label>
                    <Input type="time" name="check_out" />
                  </div>
                </>
              )}
              <div className="col-span-2">
                <Label>{ui("السبب")}</Label>
                <Textarea
                  name="reason"
                  required
                  minLength={3}
                  maxLength={1000}
                  rows={3}
                  placeholder={ui("مثال: تعذر تسجيل بصمة الخروج بسبب عمل ميداني")}
                />
              </div>
              <Button type="submit" className="col-span-2" disabled={create.isPending}>
                {create.isPending ? ui("جارٍ الإرسال...") : ui("إرسال الاستمارة")}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </header>

      {statsError ? (
        <p role="alert">{ui("تعذر تحميل الإحصاءات")}</p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <MetricCard
              title={ui("الاستمارات")}
              value={statistics.total}
              icon={ListChecks}
              loading={statsLoading}
            />
            <MetricCard
              title={ui("معلّقة")}
              value={statistics.pending}
              icon={Clock3}
              tone="warning"
              loading={statsLoading}
            />
            <MetricCard
              title={ui("منفذة")}
              value={statistics.executed}
              icon={Check}
              tone="success"
              loading={statsLoading}
            />
            <MetricCard
              title={ui("مرفوضة")}
              value={statistics.rejected}
              icon={X}
              tone="destructive"
              loading={statsLoading}
            />
            <MetricCard
              title={ui("ساعات إضافية")}
              value={statistics.overtime.toLocaleString(displayLocale())}
              icon={FileSignature}
              tone="info"
              loading={statsLoading}
              className="col-span-2 md:col-span-1"
            />
          </section>
          {statsRows.length === 1000 && (
            <p className="text-xs text-muted-foreground">{ui("الإحصاءات لأحدث 1000 استمارة متاحة فقط")}</p>
          )}
        </>
      )}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="gap-4 border-b bg-muted/15 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <CardTitle className="me-auto flex items-center gap-2 text-lg">
              <ListChecks className="size-5 text-primary" />
              {ui("سجل الاستمارات")}
            </CardTitle>
            <Input
              className="w-full sm:w-44"
              aria-label={ui("رقم الاستمارة")}
              placeholder={ui("رقم الاستمارة")}
              inputMode="numeric"
              value={number}
              onChange={(e) => {
                const v = e.target.value.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16));
                if (/^\d{0,15}$/.test(v)) {
                  setNumber(v);
                  setPage(0);
                }
              }}
            />
            <select
              aria-label={ui("نوع الاستمارة")}
              className="h-10 w-full rounded-xl border bg-background px-3 text-sm sm:w-auto"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">{ui("كل الأنواع")}</option>
              {Object.entries(KIND_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {ui(label)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={ui("حالة الاستمارة")}>
            {["all", ...Object.keys(STATUS_LABEL)].map((k) => (
              <Button
                key={k}
                size="sm"
                aria-pressed={filter === k}
                variant={filter === k ? "default" : "outline"}
                onClick={() => {
                  setPage(0);
                  setFilter(k);
                }}
              >
                {k === "all" ? ui("الكل") : ui(STATUS_LABEL[k])}
                {k !== "all" && !statsLoading && !statsError && statsRows.length < 1000 && (
                  <span className="rounded-md bg-foreground/10 px-1.5 tabular-nums">
                    {statsRows.filter((r) => r.status === k).length}
                  </span>
                )}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {list.isLoading ? (
            <p role="status" className="p-8 text-center">
              {ui("جارٍ تحميل الاستمارات…")}
            </p>
          ) : list.isError ? (
            <div className="p-6 text-center" role="alert">
              {ui("تعذر تحميل الاستمارات")}{" "}
              <Button variant="outline" onClick={() => void list.refetch()}>
                {ui("إعادة المحاولة")}
              </Button>
            </div>
          ) : (
            <div className="divide-y">
              <div className="flex flex-wrap items-center gap-3 bg-muted/20 px-5 py-3">
                <label className="flex items-center gap-2 text-sm">{pick.control} تحديد الصفحة</label>
                <Button variant="outline" disabled={!pick.chosen.length} onClick={()=>setPreview(pick.chosen)}>
                  <Printer className="size-4"/> معاينة المحدد ({pick.chosen.length})
                </Button>
              </div>
              {preview.length>0 && <RequestPreview rows={preview} close={()=>setPreview([])}
                label={row=>STATUS_LABEL[row.status as FormRow["status"]]??row.status}/>}

              <div className="hidden grid-cols-[1.3fr_1fr_1fr_1.15fr_auto] gap-4 bg-muted/50 px-5 py-3 text-xs font-bold text-muted-foreground xl:grid">
                <span>{ui("الاستمارة والموظف")}</span>
                <span>{ui("القسم والوجهة")}</span>
                <span>{ui("تاريخ الاستحقاق")}</span>
                <span>{ui("حالة المستند")}</span>
                <span className="w-44">{ui("الإجراءات")}</span>
              </div>
              {forms.map((row) => (
                <article
                  key={row.id}
                  className="grid min-w-0 gap-3 p-4 transition-colors hover:bg-muted/25 sm:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1fr_1.15fr_auto] xl:items-center xl:gap-4 xl:px-5 [&>div]:min-w-0 [overflow-wrap:anywhere]"
                >
                  <div>
                    <input type="checkbox" className="float-start me-2 mt-1" aria-label={"تحديد استمارة "+row.form_no}
                      checked={pick.ids.has(row.id)} onChange={()=>pick.toggle(row.id)}/>
                    <button
                      className="mb-1 flex items-center gap-2 rounded-md text-sm font-semibold text-primary hover:underline focus-visible:ring-2"
                      onClick={() => setSelectedForm(row)}
                    >
                      <bdi dir="ltr">#{row.form_no}</bdi> · {ui(KIND_LABEL[row.kind])}
                    </button>
                    <p className="font-bold">{row.employees?.full_name ?? "—"}</p>
                    <bdi className="text-xs text-muted-foreground">{row.employees?.employee_no}</bdi>
                  </div>
                  <div className="text-sm">
                    <p>{row.department?.name ?? "—"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {ui("مرسلة إلى")} · {row.target?.name ?? "—"}
                    </p>
                  </div>
                  <div className="text-sm tabular-nums">
                    <bdi>{row.work_date}</bdi>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {row.kind === "overtime" ? (
                        row.overtime_hours + ui(" ساعة")
                      ) : row.kind === "early_exit" ? (
                        ui("خروج مطلوب ") + (row.check_out ?? "—")
                      ) : row.kind === "leave" ? (
                        [row.leave_types?.name || "نوع غير محدد",paidLabel(row.leave_types),"لغاية " + (row.leave_end_date ?? row.work_date)].join(" · ")
                      ) : (
                        <bdi dir="ltr">
                          {row.check_in ?? "—"} → {row.check_out ?? "—"}
                        </bdi>
                      )}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs" title={row.reason}>
                      {row.reason}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <FormState state={row.status} label={withdrawn(row)?"مسحوب من الموظف":STATUS_LABEL[row.status]} />
                    {missingApproval(row) && <p className="text-xs text-destructive">الموافقات غير مكتملة · راجع الموارد البشرية</p>}
                    {row.rejection_reason && (
                      <p className="text-xs text-destructive dark:text-red-300">{row.rejection_reason}</p>
                    )}
                  </div>
                  <div className="sm:col-span-2 xl:col-span-1 xl:w-44">
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="icon"
                        variant="outline"
                        title={ui("استعراض الاستمارة وتعديلها")}
                        onClick={() => setSelectedForm(row)}
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="outline"
                        title={ui("طباعة / تصدير PDF")}
                        onClick={() => setPreview([row])}
                      >
                        <Printer className="w-4 h-4" />
                      </Button>
                      {missingApproval(row) && powers?.hr && !row.manager_approved_at && !row.ceo_approved_at && !row.manager_approved_by && !row.ceo_approved_by && (
                        <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ ...decision(row), action: "return" })}>إعادة للرئيس</Button>
                      )}
                      {canAct(row) && !missingApproval(row) ? (
                        <>
                          <Button
                            size="icon"
                            disabled={act.isPending || powers?.employeeId === row.employee_id}
                            variant="outline"
                            title={powers?.employeeId === row.employee_id ? ui("يتطلب مسؤولاً مستقلاً") : row.status === "pending_execution" ? ui("تنفيذ") : ui("موافقة")}
                            onClick={() =>
                              act.mutate({
                                ...decision(row),
                                action: row.status === "pending_execution" ? "execute" : "approve",
                              })
                            }
                          >
                            {row.status === "pending_execution" ? (
                              <Play className="w-4 h-4 text-primary" />
                            ) : (
                              <Check className="w-4 h-4 text-primary" />
                            )}
                          </Button>
                          <Button
                            size="icon"
                            disabled={act.isPending}
                            variant="outline"
                            title={ui("رفض")}
                            onClick={() => {
                              const note = prompt(ui("سبب الرفض؟"))?.trim();
                              if (note == null) return;
                              if (note.length < 3) return toast.error(ui("اكتب سبب الرفض"));
                              act.mutate({ ...decision(row), action: "reject", note });
                            }}
                          >
                            <X className="w-4 h-4 text-destructive" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
              {!forms.length && (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  {ui("لا توجد استمارات مطابقة")}
                </p>
              )}
            </div>
          )}
          {(page > 0 || (list.data?.length ?? 0) > 25) && (
            <div className="flex items-center justify-between border-t p-3 text-sm">
              <Button variant="outline" disabled={!page || list.isFetching} onClick={() => setPage(page - 1)}>
                {ui("السابق")}
              </Button>
              {page + 1}
              <Button
                variant="outline"
                disabled={(list.data?.length ?? 0) <= 25 || list.isFetching}
                onClick={() => setPage(page + 1)}
              >
                {ui("التالي")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedForm} onOpenChange={(value) => !value && setSelectedForm(null)}>
        <DialogContent dir={direction()} className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{ui("استعراض الاستمارة الإلكترونية")}</DialogTitle>
          </DialogHeader>
          {selectedForm && <FormTrail row={selectedForm} label={withdrawn(selectedForm)?"مسحوب من الموظف":STATUS_LABEL[selectedForm.status]} />}
          {selectedForm && (
            <AttendanceReview
              row={selectedForm}

              status={STATUS_LABEL[selectedForm.status]}
              close={() => setSelectedForm(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {powers?.admin && <FormRolesCard />}
    </div>
  );
}

function FormRolesCard() {
  const qc = useQueryClient();
  const { data: users = [] } = useQuery({
    queryKey: ["profiles-min"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email").order("email");
      if (error) throw error;
      return data as { id: string; full_name: string | null; email: string | null }[];
    },
  });
  const { data: assignments = [] } = useQuery({
    queryKey: ["form-roles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("form_role_assignments").select("id, user_id, role");
      if (error) throw error;
      return data as { id: string; user_id: string; role: string }[];
    },
  });

  const toggle = useMutation({
    mutationFn: async (p: { user_id: string; role: string; existing?: string }) => {
      if (p.existing) {
        const { error } = await supabase.from("form_role_assignments").delete().eq("id", p.existing);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("form_role_assignments")
          .insert({ user_id: p.user_id, role: p.role as any });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["form-roles"] });
      qc.invalidateQueries({ queryKey: ["form-powers"] });
      toast.success(ui("تم تحديث الصلاحيات"));
    },
    onError: (e: any) => toast.error(ui(formatErrorMessage(e))),
  });

  const roles = [
    { key: "dept_manager", label: "مدير قسم" },
    { key: "ceo", label: "مدير الشركة" },
    { key: "executor", label: "تنفيذ الاستمارات" },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ui("صلاحيات دورة الاستمارات")}</CardTitle>
        <p className="text-xs text-muted-foreground">يحتاج رئيس القسم إلى ربط حسابه بالقسم الذي يديره. تتولى الموارد البشرية أي مرحلة عند الحاجة.</p>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{ui("المستخدم")}</TableHead>
              {roles.map((r) => (
                <TableHead key={r.key}>{ui(r.label)}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="text-sm">{u.full_name ?? u.email}</TableCell>
                {roles.map((r) => {
                  const existing = assignments.find((a) => a.user_id === u.id && a.role === r.key);
                  return (
                    <TableCell key={r.key}>
                      <Button
                        size="sm"
                        variant={existing ? "default" : "outline"}
                        onClick={() => toggle.mutate({ user_id: u.id, role: r.key, existing: existing?.id })}
                      >
                        {existing ? ui("مفعّل") : ui("تعيين")}
                      </Button>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
