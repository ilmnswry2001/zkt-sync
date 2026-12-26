import { direction, displayLocale, ui } from "@/lib/ui-language";
import { ProjectExecutionPanel } from "@/components/ProjectExecutionPanel";
import { formatErrorMessage } from "@/lib/error-message";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { StaffNameChips } from "@/components/StaffNameChips";
import { ExecutivePlanSheet } from "@/components/ExecutivePlanSheet";
import { PlanImport } from "@/components/PlanImport";
import { MetricCard } from "@/components/MetricCard";
import { PlanEmployeePicker } from "@/components/PlanEmployeePicker";
import { PlanBiometricMatch } from "@/components/PlanBiometricMatch";
import { finalPlanReportMarkup } from "@/lib/operational-report-markup";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  Copy,
  FileCheck2,
  MapPin,
  MoreHorizontal,
  Minus,
  NotebookPen,
  Phone,
  Plus,
  Printer,
  Search,
  Pencil,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getDefaultWage } from "@/lib/wage-defaults";
import { PlanCourseRules } from "@/components/PlanCourseRules";
import {
  appendStaffEmployee,
  normalizeStaffAssignments,
  removeStaffEmployee,
  type AssignedStaffEmployee,
  type StaffAssignmentGroup,
} from "@/lib/planning-staff";
import { escapeHtml, printReport } from "@/lib/report-print";
import { PLAN_FULL_ROLES, canStaffSpecialty, usePlanStaffingPermission } from "@/lib/plan-permissions";

export const Route = createFileRoute("/_authenticated/planning")({
  beforeLoad: async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw redirect({ to: "/auth" });
    const [{ data, error }, companyResult, membership] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", auth.user.id),
      supabase
        .from("form_role_assignments")
        .select("role")
        .eq("user_id", auth.user.id)
        .eq("role", "ceo"),
      supabase.rpc("is_planning_department_member" as never),
    ]);
    if (error || companyResult.error) throw redirect({ to: "/project-plans" });
    const roles = new Set<string>((data ?? []).map((row) => row.role));
    const companyManager = (companyResult.data?.length ?? 0) > 0;
    if (
      !companyManager && membership.data !== true &&
      ![
        "admin",
        "hr",
        "supervisor",
        "department_manager",
        "planning_officer",
        "engineer",
        "site_admin",
      ].some((role) => roles.has(role))
    )
      throw redirect({ to: "/project-plans" });
  },
  head: () => ({
    meta: [
      { title: ui("الخطط | EMAD_tc") },
      {
        name: "description",
        content: "إعداد خطط المشاريع واعتماد الاحتياج وتوزيع الكوادر.",
      },
      { property: "og:title", content: "الخطط | EMAD_tc" },
      {
        property: "og:description",
        content: "إعداد خطط المشاريع واعتماد الاحتياج وتوزيع الكوادر.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlanningPage,
});

type Site = {
  id: string;
  name: string;
  ctr_code: string;
  client: string | null;
  location: string | null;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  site_admin_employee_id?: string | null;
};

type WorkPlanSpecialty = {
  specialty: string;
  quantity: number;
  heavy_equipment: boolean;
  equipment_name: string;
  equipment_quantity?: number;
  notes: string;
  color: string;
};

type SiteWorkPlan = {
  id: string;
  site_id: string;
  site_name: string;
  requested_by: string | null;
  requested_by_name: string;
  applicant_name: string;
  request_date: string;
  status: "requested" | "planning_approved" | "management_review" | "finalized";
  request_notes: string | null;
  ctr_overrun_reason: string | null;
  planning_notes: string | null;
  management_notes: string | null;
  engineer_notes: string | null;
  specialties: WorkPlanSpecialty[];
  assigned_staff: StaffAssignmentGroup[];
  final_plan: {
    title: string;
    summary: string;
    notes: string;
    specialties: WorkPlanSpecialty[];
  } | null;
  created_at: string;
  updated_at: string;
};

const WORK_PLAN_SPECIALTIES = [
  "عامل بناء",
  "حداد",
  "نجار",
  "كهربائي",
  "سباك",
  "عامل تجهيز",
  "مقاول/مشرف",
  "مشرف موقع",
  "مهندس موقع",
  "آليات ثقيلة",
  "عامل خراطة",
  "مدخل بيانات",
];
const EMPTY_SPECIALTY_CATALOG: string[] = [];
const EMPTY_EQUIPMENT_CATALOG: string[] = [];

type WorkPlanTab = "request" | "requested" | "management" | "final";

const WORK_PLAN_COLORS = [
  "#dc2626",
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#8b5cf6",
  "#14b8a6",
  "#ef4444",
  "#f97316",
  "#0ea5e9",
  "#84cc16",
  "#a855f7",
  "#ec4899",
];

const planStatusLabel: Record<SiteWorkPlan["status"], string> = {
  requested: "في انتظار التخطيط",
  planning_approved: "موافق عليه من التخطيط",
  management_review: "قيد إدراج الكوادر",
  finalized: "الخطة النهائية",
};
const siteStatusLabel: Record<string, string> = {
  active: "نشط",
  planned: "مخطط",
  completed: "منتهي",
  suspended: "متوقف",
};

function planCreatorLabel(plan: SiteWorkPlan) {
  return plan.requested_by_name?.trim() || "حساب غير محدد";
}

function getPlanCoverage(plan: SiteWorkPlan, search = "") {
  const specialties = plan.final_plan?.specialties ?? plan.specialties ?? [];
  const allRows = specialties.map((item) => {
    const names = plan.assigned_staff.find((group) => group.specialty === item.specialty)?.names ?? [];
    const required = Number(item.quantity) || 0;
    const assigned = names.length;
    const missing = Math.max(0, required - assigned);
    return {
      item,
      names,
      required,
      assigned,
      missing,
      complete: missing === 0,
    };
  });
  const query = search.trim().toLocaleLowerCase("ar");
  const rows = query
    ? allRows.filter((row) =>
        `${row.item.specialty} ${row.names.join(" ")}`.toLocaleLowerCase("ar").includes(query),
      )
    : allRows;
  const requiredTotal = allRows.reduce((sum, row) => sum + row.required, 0);
  const assignedTotal = allRows.reduce((sum, row) => sum + row.assigned, 0);
  const remainingTotal = Math.max(0, requiredTotal - assignedTotal);
  const progress = requiredTotal
    ? Math.min(100, Math.round((assignedTotal / requiredTotal) * 100))
    : 100;
  return { specialties, allRows, rows, requiredTotal, assignedTotal, remainingTotal, progress };
}

function newPlanSpecialty(index = 0): WorkPlanSpecialty {
  return {
    specialty: WORK_PLAN_SPECIALTIES[index % WORK_PLAN_SPECIALTIES.length],
    quantity: 0,
    heavy_equipment: false,
    equipment_name: "",
    equipment_quantity: 0,
    notes: "",
    color: WORK_PLAN_COLORS[index % WORK_PLAN_COLORS.length],
  };
}

function ResponsivePlanAction({
  label,
  onAction,
  variant = "default",
}: {
  label: string;
  onAction: () => void;
  variant?: "default" | "outline";
}) {
  return (
    <>
      <Button
        type="button"
        variant={variant}
        className="hidden min-h-11 sm:inline-flex"
        onClick={onAction}
      >
        {ui(label)}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-11 w-11 sm:hidden"
            aria-label={ui(label)}
          >
            <MoreHorizontal className="h-5 w-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="min-h-11" onSelect={onAction}>
            {ui(label)}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function ColoredNameChips({ names, color }: { names: string[]; color: string }) {
  if (!names.length)
    return <span className="text-sm text-muted-foreground">{ui("لم يتم تخصيص أسماء")}</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {names.map((name) => (
        <span
          key={name}
          className="rounded-full border px-2.5 py-1 text-xs font-medium"
          style={{ borderColor: `${color}66`, backgroundColor: `${color}12`, color }}
        >
          {name}
        </span>
      ))}
    </div>
  );
}

const PLAN_PROCESS_STEPS: { status: SiteWorkPlan["status"]; label: string }[] = [
  { status: "requested", label: "طلب الاحتياج" },
  { status: "planning_approved", label: "اعتماد التخطيط" },
  { status: "management_review", label: "توزيع الكوادر" },
  { status: "finalized", label: "إصدار الخطة" },
];

function PlanProcessTrack({ status }: { status: SiteWorkPlan["status"] }) {
  const current = PLAN_PROCESS_STEPS.findIndex((step) => step.status === status);
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {PLAN_PROCESS_STEPS.map((step, index) => {
        const done = status === "finalized" || index < current;
        const active = status !== "finalized" && index === current;
        return (
          <li
            key={step.status}
            className={cn(
              "flex items-center gap-2 rounded-md border px-2.5 py-2 text-[11px] font-semibold sm:text-xs",
              done && "border-emerald-700/20 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100",
              active && "border-primary/40 bg-primary/10 text-foreground",
              !done && !active && "border-border/70 bg-muted/30 text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] tabular-nums",
                done && "bg-emerald-700 text-white",
                active && "bg-primary text-primary-foreground",
                !done && !active && "bg-muted text-muted-foreground",
              )}
            >
              {done ? <Check className="h-3 w-3" /> : index + 1}
            </span>
            {ui(step.label)}
          </li>
        );
      })}
    </ol>
  );
}

function RosterNames({ names }: { names: string[] }) {
  if (!names.length) {
    return <span className="text-xs text-muted-foreground">{ui("لم يُسند أحد لهذا التخصص")}</span>;
  }
  return (
    <ol className="columns-1 gap-x-8 sm:columns-2">
      {names.map((name, index) => (
        <li
          key={`${name}-${index}`}
          className="flex break-inside-avoid items-baseline gap-2 py-0.5 text-sm leading-6"
        >
          <span className="w-5 shrink-0 text-[11px] tabular-nums text-muted-foreground">
            {index + 1}.
          </span>
          <span dir="auto">{name}</span>
        </li>
      ))}
    </ol>
  );
}

function FinalPlanDocument({
  plan,
  site,
  staffSearch = "",
  onStaffSearchChange,
  onExport,
  issued,
  children,
}: {
  plan: SiteWorkPlan;
  site?: Site;
  staffSearch?: string;
  onStaffSearchChange?: (value: string) => void;
  onExport?: () => void;
  issued: boolean;
  children?: ReactNode;
}) {
  const coverage = getPlanCoverage(plan, staffSearch);
  const title = plan.final_plan?.title || `الخطة النهائية - ${plan.site_name}`;
  const engineerNotes = plan.engineer_notes?.trim();
  const planNotes = (plan.final_plan?.notes || plan.management_notes || plan.planning_notes || "").trim();

  return (
    <section dir={direction()} className="planning-final-print overflow-hidden rounded-lg border bg-card">
      <header className="border-b">
        <div className="h-1 bg-primary" />
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="min-w-0 space-y-2">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-primary">{ui("وثيقة توزيع تشغيلية")}</p>
            <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h3>
            <p className="text-sm text-muted-foreground">
              {plan.site_name}
              {site?.ctr_code ? ` · ${site.ctr_code}` : ""}
              {site?.location ? ` · ${site.location}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Badge variant={issued ? "default" : "outline"} className="rounded-md px-2.5 py-1">
              {issued ? (
                <span className="inline-flex items-center gap-1">
                  <FileCheck2 className="h-3.5 w-3.5" />{ui(" صادرة")}</span>
              ) : (
                ui("بانتظار الإصدار")
              )}
            </Badge>
            <span className="text-sm tabular-nums text-muted-foreground">{plan.request_date}</span>
            {onExport && (
              <Button
                type="button"
                variant="outline"
                className="planning-final-controls min-h-10"
                onClick={onExport}
              >
                <Printer className="ml-2 h-4 w-4" />{ui(" تصدير")}</Button>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t sm:grid-cols-4">
          {[
            { label: "طالب الخطة", value: plan.applicant_name || "غير محدد" },
            { label: "منشئ الطلب", value: planCreatorLabel(plan) },
            { label: "تاريخ التشغيل", value: plan.request_date },
            { label: "حالة الوثيقة", value: planStatusLabel[plan.status] },
          ].map((item) => (
            <div key={item.label} className="border-b px-5 py-3 sm:border-b-0 sm:border-l sm:last:border-l-0">
              <dt className="text-[11px] text-muted-foreground">{ui(item.label)}</dt>
              <dd className="mt-1 truncate text-sm font-medium">{item.value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="space-y-5 p-5 sm:p-6">
        <PlanProcessTrack status={plan.status} />

        <div className="grid grid-cols-3 overflow-hidden rounded-md border">
          <div className="px-4 py-3">
            <p className="text-[11px] text-muted-foreground">{ui("الاحتياج")}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{coverage.requiredTotal}</p>
          </div>
          <div className="border-x px-4 py-3">
            <p className="text-[11px] text-muted-foreground">{ui("تم التوزيع")}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">
              {coverage.assignedTotal}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[11px] text-muted-foreground">{ui("المتبقي")}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-800 dark:text-amber-300">
              {coverage.remainingTotal}
            </p>
          </div>
          <div className="col-span-3 border-t px-4 py-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{ui("اكتمال التوزيع")}</span>
              <span className="tabular-nums text-foreground">{coverage.progress}٪</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${coverage.progress}%` }} />
            </div>
          </div>
        </div>

        <div>
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h4 className="text-base font-semibold">{ui("كشف التوزيع حسب التخصص")}</h4>
              <p className="text-xs text-muted-foreground">{ui("العدد المطلوب مقابل الأسماء المسندة لكل بند تشغيلي")}</p>
            </div>
            {onStaffSearchChange && (
              <div className="planning-final-controls relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  className="min-h-10 rounded-md pr-9"
                  value={staffSearch}
                  onChange={(event) => onStaffSearchChange(event.target.value)}
                  placeholder={ui("تصفية التخصص أو الاسم...")}
                  aria-label={ui("بحث في الخطة النهائية")}
                />
              </div>
            )}
          </div>

          {!coverage.rows.length ? (
            <div className="rounded-md border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              {coverage.specialties.length
                ? ui("لا توجد تخصصات مطابقة للبحث.")
                : ui("لا توجد تخصصات في هذه الخطة.")}
            </div>
          ) : (
            <div className="planning-final-desktop overflow-x-auto rounded-md border">
              <Table className="planning-final-table min-w-[720px]">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="w-[22%] text-right">{ui("التخصص")}</TableHead>
                    <TableHead className="w-20 text-center">{ui("المطلوب")}</TableHead>
                    <TableHead className="w-20 text-center">{ui("الموزَّع")}</TableHead>
                    <TableHead className="w-24 text-center">{ui("الحالة")}</TableHead>
                    <TableHead className="text-right">{ui("كشف الأسماء")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {coverage.rows.map((row, index) => (
                    <TableRow
                      key={`${plan.id}-${row.item.specialty}`}
                      className={cn(
                        !row.complete && "bg-amber-50/40 dark:bg-amber-950/15",
                        index % 2 && row.complete && "planning-final-stripe",
                      )}
                    >
                      <TableCell className="align-top">
                        <div className="flex gap-2">
                          <span
                            className="mt-1 h-8 w-1 shrink-0 rounded-full"
                            style={{ backgroundColor: row.item.color || "#0f766e" }}
                          />
                          <div>
                            <div className="font-semibold">{row.item.specialty}</div>
                            {row.item.heavy_equipment && (
                              <p className="text-[11px] text-muted-foreground">{ui("آلية: ")}{row.item.equipment_name || ui("مطلوبة")}
                              </p>
                            )}
                            {row.item.notes && (
                              <p className="text-[11px] text-muted-foreground">{row.item.notes}</p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-center align-top text-base font-semibold tabular-nums">
                        {row.required}
                      </TableCell>
                      <TableCell className="text-center align-top text-base font-semibold tabular-nums">
                        {row.assigned}
                      </TableCell>
                      <TableCell className="text-center align-top">
                        <span
                          className={cn(
                            "inline-flex rounded-md px-2 py-1 text-[11px] font-semibold",
                            row.complete
                              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                              : "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
                          )}
                        >
                          {row.complete ? ui("مكتمل") : (ui("نقص ") + (row.missing))}
                        </span>
                      </TableCell>
                      <TableCell className="align-top">
                        <RosterNames names={row.names} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-md border p-4">
            <p className="text-[11px] font-semibold text-muted-foreground">{ui("ملاحظات المهندس")}</p>
            <p className="mt-2 whitespace-pre-line text-sm leading-7">
              {engineerNotes || ui("لا توجد ملاحظات مرفقة.")}
            </p>
          </div>
          <div className="rounded-md border p-4">
            <p className="text-[11px] font-semibold text-muted-foreground">{ui("ملاحظات الخطة")}</p>
            <p className="mt-2 whitespace-pre-line text-sm leading-7">
              {planNotes || ui("لا توجد ملاحظات إضافية.")}
            </p>
          </div>
        </div>

        {children ? <div className="planning-final-controls">{children}</div> : null}
        <div className="sr-only">{ui("إجمالي الأسماء المضافة: ")}{coverage.assignedTotal}</div>
      </div>
    </section>
  );
}

function PlanningPage() {
  const qc = useQueryClient();
  const { isEngineer: isEngineerRole, user, roles } = useAuth();
  const planPermQuery = usePlanStaffingPermission(user?.id);
  const workflowPermissions = useQuery({
    queryKey: ["site-work-plan-permissions", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("current_work_plan_permissions" as never);
      if (error) throw error;
      return data as unknown as { can_approve: boolean; can_confirm: boolean; planning_member: boolean };
    },
  });
  const isEngineer =
    isEngineerRole ||
    !!planPermQuery.data?.can_request ||
    roles.some((r) => PLAN_FULL_ROLES.includes(r));
  const canStaff = (specialty: string) => Boolean(workflowPermissions.data?.can_confirm) && canStaffSpecialty(roles, planPermQuery.data, specialty);
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
  const [siteSearch, setSiteSearch] = useState("");
  const [siteStatusFilter, setSiteStatusFilter] = useState("all");
  const [requestSiteSearch, setRequestSiteSearch] = useState("");
  const [planSearch, setPlanSearch] = useState("");
  const [planDateFilter, setPlanDateFilter] = useState("");
  const [biometricPlan, setBiometricPlan] = useState<SiteWorkPlan | null>(null);
  const [biometricDate, setBiometricDate] = useState("");
  const [planCreatorFilter, setPlanCreatorFilter] = useState("all");
  const [planApplicantFilter, setPlanApplicantFilter] = useState("all");
  const [planSiteFilter, setPlanSiteFilter] = useState("all");
  const [finalStaffSearch, setFinalStaffSearch] = useState("");
  const [specialtySearch, setSpecialtySearch] = useState("");
  const [visibleSpecialtyNotes, setVisibleSpecialtyNotes] = useState<Record<string, boolean>>({});

  const {
    data: sites = [],
    isLoading: sitesLoading,
    error: sitesError,
  } = useQuery({
    queryKey: ["sites"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sites").select("*").order("name");
      if (error) throw error;
      return data as Site[];
    },
  });

  const { data: counts = {} } = useQuery({
    queryKey: ["site-emp-counts"],
    queryFn: async () => {
      const { data } = await supabase.from("employees").select("site_id");
      const map: Record<string, number> = {};
      (data ?? []).forEach((e: any) => {
        if (e.site_id) map[e.site_id] = (map[e.site_id] ?? 0) + 1;
      });
      return map;
    },
  });
  const { data: siteAdmins = [], error: siteAdminsError } = useQuery({
    queryKey: ["site-administrators"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name, employee_no, position, site_id")
        .eq("status", "active")
        .order("full_name")
        .limit(3000);
      if (error) throw error;
      // لا نرشح حسب المسمى؛ قاعدة البيانات لا تضمن أن كلمة إداري موجودة في position.
      // كل موظف نشط يمكن تعيينه كإداري موقع، ثم يُحفظ UUID الخاص به في sites.
      return data ?? [];
    },
  });
  const { data: wageRates = [] } = useQuery({
    queryKey: ["work-plan-wage-rates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wage_rates")
        .select("title, monthly_rate, daily_rate, currency");
      if (error) throw error;
      return data ?? [];
    },
  });

  const [activeWorkPlanTab, setActiveWorkPlanTab] = useState<WorkPlanTab>("requested");
  const [requestSiteId, setRequestSiteId] = useState<string>(sites[0]?.id ?? "");
  const [requestDate, setRequestDate] = useState(todayInBaghdad);
  const [applicantName, setApplicantName] = useState("");
  const [requestNotes, setRequestNotes] = useState("");
  const { data: specialtyCatalog = EMPTY_SPECIALTY_CATALOG } = useQuery({
    queryKey: ["work-plan-specialty-catalog", "wage-rates"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data: catalog, error: catalogError } = await supabase.from("report_catalog_items")
        .select("name").eq("kind", "worker_specialty").eq("is_archived", false);
      if (catalogError) throw catalogError;
      const { data, error } = await supabase.from("wage_rates").select("title").order("title");
      if (error) throw error;
      return Array.from(
        new Set([...(data ?? []).map(item => item.title.trim()), ...(catalog ?? []).map(item => item.name.trim())].filter(Boolean)),
      );
    },
  });
  const { data: equipmentCatalog = EMPTY_EQUIPMENT_CATALOG } = useQuery({
    queryKey: ["work-plan-equipment-catalog"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("report_catalog_items")
        .select("name")
        .eq("kind", "equipment_type")
        .eq("is_archived", false)
        .order("sort_order");
      if (error || !data?.length) {
        return ["حفارة", "جرافة", "لودر", "سيارة حمل", "مقطورة", "آلة رصف", "مكبس"].filter(Boolean);
      }
      return Array.from(new Set([...data.map((item: any) => item.name)]));
    },
  });
  const specialtyOptions = useMemo(() => specialtyCatalog ?? [], [specialtyCatalog]);
  const equipmentOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...(equipmentCatalog ?? []),
          "حفارة",
          "جرافة",
          "لودر",
          "سيارة حمل",
          "مقطورة",
          "آلة رصف",
          "مكبس",
        ]),
      ).filter(Boolean),
    [equipmentCatalog],
  );
  const [draftSpecialties, setDraftSpecialties] = useState<WorkPlanSpecialty[]>([]);
  const [managementNote, setManagementNote] = useState<Record<string, string>>({});
  const assignmentSaveQueue = useRef(new Map<string, Promise<void>>());
  const [finalPlanTitle, setFinalPlanTitle] = useState<Record<string, string>>({});
  const [finalPlanNotes, setFinalPlanNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (sites.length && !requestSiteId) setRequestSiteId(sites[0].id);
  }, [sites, requestSiteId]);

  useEffect(() => {
    if (!specialtyOptions.length) return;
    setDraftSpecialties((current) => {
      const currentNames = current.map((item) => item.specialty);
      const hasSameItems =
        currentNames.length === specialtyOptions.length &&
        currentNames.every((name, index) => name === specialtyOptions[index]);

      if (hasSameItems) return current;

      const previousByName = new Map(current.map((item) => [item.specialty, item]));
      return specialtyOptions.map(
        (specialty, index) =>
          previousByName.get(specialty) ?? { ...newPlanSpecialty(index), specialty },
      );
    });
  }, [specialtyOptions]);

  const workPlansQuery = useQuery({
    queryKey: ["planning-project-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_work_plans")
        .select("*")
        .order("request_date", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row: any) => ({
        id: row.id,
        site_id: row.site_id,
        site_name: row.site_name ?? row.site?.name ?? "موقع غير محدد",
        requested_by: row.requested_by ?? null,
        requested_by_name: row.requested_by_name ?? "غير محدد",
        applicant_name: row.applicant_name ?? row.requested_by_name ?? "غير محدد",
        request_date: row.request_date,
        status: row.status,
        request_notes: row.request_notes ?? null,
        ctr_overrun_reason: row.ctr_overrun_reason ?? null,
        planning_notes: row.planning_notes ?? null,
        management_notes: row.management_notes ?? null,
        engineer_notes: row.engineer_notes ?? row.final_plan?.notes ?? null,
        specialties: Array.isArray(row.specialties) ? row.specialties : [],
        assigned_staff: normalizeStaffAssignments(row.assigned_staff),
        final_plan: row.final_plan ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
      })) as SiteWorkPlan[];
    },
    refetchOnMount: "always",
    retry: 1,
  });

  const workPlans = workPlansQuery.data ?? [];
  const requestedPlans = workPlans.filter((plan) => plan.status === "requested");
  const planningApprovedPlans = workPlans.filter((plan) => plan.status === "planning_approved");
  const managementReviewPlans = workPlans.filter((plan) => plan.status === "management_review");
  const finalPlans = workPlans.filter((plan) => plan.status === "finalized");
  const visiblePlans = (plans: SiteWorkPlan[]) =>
    plans.filter((plan) => {
      const matchesSearch = `${plan.site_name} ${plan.requested_by_name} ${plan.applicant_name}`
        .toLocaleLowerCase("ar")
        .includes(planSearch.trim().toLocaleLowerCase("ar"));
      return (
        matchesSearch &&
        (!planDateFilter || plan.request_date === planDateFilter) &&
        (planCreatorFilter === "all" || plan.requested_by_name === planCreatorFilter) &&
        (planApplicantFilter === "all" || plan.applicant_name === planApplicantFilter) &&
        (planSiteFilter === "all" || plan.site_id === planSiteFilter)
      );
    });
  const filteredSites = sites.filter(
    (site) =>
      (siteStatusFilter === "all" || site.status === siteStatusFilter) &&
      `${site.name} ${site.ctr_code} ${site.client ?? ""}`
        .toLocaleLowerCase("ar")
        .includes(siteSearch.trim().toLocaleLowerCase("ar")),
  );
  const visibleRequestedPlans = visiblePlans(requestedPlans);
  const visiblePlanningApprovedPlans = visiblePlans(planningApprovedPlans);
  const visibleManagementReviewPlans = visiblePlans(managementReviewPlans);
  const visibleFinalPlans = visiblePlans(finalPlans);
  const planCreators = Array.from(new Set(workPlans.map((plan) => plan.requested_by_name)))
    .filter(Boolean)
    .sort();
  const planApplicants = Array.from(new Set(workPlans.map((plan) => plan.applicant_name)))
    .filter(Boolean)
    .sort();
  const filteredSpecialties = draftSpecialties.filter((item) =>
    item.specialty.toLocaleLowerCase("ar").includes(specialtySearch.trim().toLocaleLowerCase("ar")),
  );
  const selectedSpecialties = draftSpecialties.filter((item) => Number(item.quantity) > 0);
  const workPlanTabCounts: Record<WorkPlanTab, number> = {
    request: selectedSpecialties.length,
    requested: requestedPlans.length,
    management: planningApprovedPlans.length,
    final: managementReviewPlans.length + finalPlans.length,
  };
  const requestedHeadcount = selectedSpecialties.reduce(
    (sum, item) => sum + Number(item.quantity),
    0,
  );
  const estimatedPlanCost = selectedSpecialties.reduce((sum, item) => {
    const rate = wageRates.find((entry: any) => entry.title?.trim() === item.specialty.trim());
    const defaults = getDefaultWage(item.specialty);
    const dailyRate =
      Number(rate?.daily_rate) > 0
        ? Number(rate?.daily_rate)
        : Number(rate?.monthly_rate) > 0
          ? Number(rate?.monthly_rate) / 26
          : defaults.daily_rate;
    return sum + dailyRate * Number(item.quantity);
  }, 0);
  const exportPlanPdf = (plan: SiteWorkPlan) => {
    const ok = printReport(
      `الخطة النهائية - ${plan.site_name}`,
      `<div class="pdf-report">${finalPlanReportMarkup(
        plan,
        sites.find((site) => site.id === plan.site_id),
      )}</div>`,
    );
    if (!ok) toast.error(ui("تعذر فتح نافذة تصدير PDF؛ اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى."));
  };

  const exportAllPlansPdf = () => {
    if (!finalPlans.length) {
      toast.info(ui("لا توجد خطط نهائية لتصديرها"));
      return;
    }
    const ok = printReport(
      "الخطط النهائية المعتمدة",
      `<div class="pdf-report">${finalPlans
        .map((plan) =>
          finalPlanReportMarkup(
            plan,
            sites.find((site) => site.id === plan.site_id),
          ),
        )
        .join("")}</div>`,
    );
    if (!ok) toast.error(ui("تعذر فتح نافذة تصدير PDF؛ اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى."));
  };

  const createWorkPlanRequest = useMutation({
    mutationFn: async () => {
      if (!isEngineer) throw new Error("ليست لديك صلاحية طلب خطة");
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      const validSpecialties = draftSpecialties.filter(
        (item) => item.specialty.trim() && Number(item.quantity) > 0,
      );
      if (!requestSiteId) throw new Error("اختر موقعاً أولاً");
      if (!validSpecialties.length) throw new Error("أدخل تخصص واحد على الأقل");
      if (!user) throw new Error("يجب تسجيل الدخول أولاً");

      const selectedSite = sites.find((site) => site.id === requestSiteId);
      const payload = {
        site_id: requestSiteId,
        site_name: selectedSite?.name ?? "موقع غير محدد",
        requested_by: user.id,
        requested_by_name: user.user_metadata?.full_name || user.email || "مهندس مسؤول",
        applicant_name:
          applicantName.trim() || user.user_metadata?.full_name || user.email || "غير محدد",
        request_date: requestDate,
        status: "requested",
        request_notes: requestNotes.trim() || null,
        planning_notes: null,
        management_notes: null,
        engineer_notes: null,
        specialties: validSpecialties.map((item) => ({
          specialty: item.specialty.trim(),
          quantity: Number(item.quantity),
          heavy_equipment: Boolean(item.heavy_equipment),
          equipment_name: item.heavy_equipment ? item.equipment_name || "آلة" : "",
          equipment_quantity: item.heavy_equipment ? Math.max(1, Number(item.equipment_quantity) || 1) : 0,
          notes: item.notes.trim(),
          color: item.color,
        })),
        assigned_staff: [],
        final_plan: null,
      };

      // applicant_name and engineer_notes arrive after the migration refreshes generated types.
      const { error } = await (supabase as any).from("site_work_plans").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["planning-project-plans"] });
      qc.invalidateQueries({ queryKey: ["project-execution"] });
      void qc.invalidateQueries({ queryKey: ["projects-dashboard"] });
      setActiveWorkPlanTab("requested");
      setRequestNotes("");
      setRequestDate(todayInBaghdad());
      setRequestSiteSearch("");
      setDraftSpecialties(
        specialtyOptions.map((specialty, index) => ({
          ...newPlanSpecialty(index),
          specialty,
        })),
      );
      setSpecialtySearch("");
      setVisibleSpecialtyNotes({});
      toast.success(ui("تم إرسال الخطة إلى قسم التخطيط"));
    },
    onError: (error: any) =>
      toast.error(
        error?.message?.includes("site_work_plans")
          ? ui("جدول خطط الأعمال غير موجود في قاعدة البيانات. نفّذ Migration الخاص به أولاً في Lovable Cloud.")
          : (ui(error?.message) ?? ui("تعذر إرسال الخطة")),
      ),
  });

  const batchImportPlans = useMutation({
    mutationFn: async (
      items: {
        siteId: string;
        siteName: string;
        plan: import("@/lib/plan-import").ParsedImportedPlan;
        quantities: Map<string, number>;
      }[],
    ) => {
      const { data: userData } = await supabase.auth.getUser();
      const currentUser = userData.user;
      if (!currentUser) throw new Error("يجب تسجيل الدخول أولاً");

      let saved = 0;
      for (const entry of items) {
        const plan = entry.plan;
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",
          new TextEncoder().encode(JSON.stringify(["excel",currentUser.id,plan.id,plan.date]))));
        const token = Array.from(hash.slice(0,16), b=>b.toString(16).padStart(2,"0")).join("");
        const submission = [token.slice(0,8),token.slice(8,12),"5"+token.slice(13,16),"a"+token.slice(17,20),token.slice(20)].join("-");
        const { error } = await supabase.rpc("submit_site_work_plan" as never, {
          p_submission: submission, p_site: entry.siteId, p_date: plan.date,
          p_applicant: plan.engineerName || plan.creatorName || "مستورد من Excel",
          p_notes: plan.notes, p_ctr_overrun_reason: null,
          p_specialties: Array.from(entry.quantities, ([specialty, quantity], i)=>({
            specialty, quantity, heavy_equipment:false, equipment_name:"", equipment_quantity:0,
            notes:plan.jobItems.find(j=>j.name===specialty)?.engineerNotes ?? "",
            color:WORK_PLAN_COLORS[i % WORK_PLAN_COLORS.length],
          })),
        } as never);
        if (error) throw new Error(`تم حفظ ${saved} · توقفت الدفعة عند ${plan.id} · ${error.message}`);
        saved++;
      }
      return saved;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["site-work-plans"] });
      void qc.invalidateQueries({ queryKey: ["planning-project-plans"] });
    },
    onSuccess: (count) => {
      void qc.invalidateQueries({ queryKey: ["project-execution"] });
      void qc.invalidateQueries({ queryKey: ["projects-dashboard"] });
      setActiveWorkPlanTab("requested");
      toast.success(`${ui("تم استيراد")} ${count} ${ui("خطة بنجاح")}`);
    },
    onError: (error: any) => toast.error(ui(formatErrorMessage(error, "تعذر استيراد الخطط"))),
  });

  const updatePlanStatus = useMutation({
    mutationFn: async ({
      id,
      status,
      planningNotes,
      managementNotes,
    }: {
      id: string;
      status: SiteWorkPlan["status"];
      planningNotes?: string;
      managementNotes?: string;
    }) => {
      const payload: any = {};
      if (planningNotes !== undefined) payload.planning_notes = planningNotes.trim() || null;
      if (managementNotes !== undefined) payload.management_notes = managementNotes.trim() || null;
      payload.status = status;

      const expectedStatus = status === "planning_approved" ? "requested" : "planning_approved";
      if (status === "management_review") await assignmentSaveQueue.current.get(id);
      const { data, error } = await supabase.from("site_work_plans").update(payload)
        .eq("id", id).eq("status", expectedStatus).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("تغيرت حالة الخطة أو لم تعد لديك صلاحية تنفيذ الإجراء.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["planning-project-plans"] });
      qc.invalidateQueries({ queryKey: ["project-execution"] });
      void qc.invalidateQueries({ queryKey: ["projects-dashboard"] });
      toast.success(ui("تم تحديث حالة الخطة"));
    },
    onError: (error: any) => toast.error(ui(formatErrorMessage(error, "تعذر تحديث الخطة"))),
  });
  const deleteWorkPlan = useMutation({
    mutationFn: async (plan: SiteWorkPlan) => {
      const { error } = await supabase.from("site_work_plans").delete().eq("id", plan.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["planning-project-plans"] });
      void qc.invalidateQueries({ queryKey: ["project-execution"] });
      void qc.invalidateQueries({ queryKey: ["projects-dashboard"] });
      toast.success(ui("تم حذف خطة العمل"));
    },
    onError: (error: any) => toast.error(ui(formatErrorMessage(error, "تعذر حذف خطة العمل"))),
  });

  const finalizePlan = useMutation({
    mutationFn: async ({
      id,
      finalTitle,
      finalNotes,
    }: {
      id: string;
      finalTitle: string;
      finalNotes: string;
    }) => {
      const plan = workPlans.find((item) => item.id === id);
      const payload = {
        status: "finalized",
        engineer_notes: finalNotes.trim() || null,
        final_plan: {
          title: finalTitle.trim() || `الخطة النهائية - ${plan?.site_name ?? "الموقع"}`,
          summary: finalTitle.trim() || `الخطة النهائية - ${plan?.site_name ?? "الموقع"}`,
          notes: finalNotes.trim() || "-",
          specialties: plan?.specialties ?? [],
        },
      };
      // applicant_name and engineer_notes arrive after the migration refreshes generated types.
      let { data, error } = await (supabase as any)
        .from("site_work_plans")
        .update(payload)
        .eq("id", id)
        .eq("status", "management_review")
        .select("id")
        .maybeSingle();
      if (
        error &&
        /(engineer_notes|column .* does not exist|schema cache)/i.test(error.message ?? "")
      ) {
        const legacyPayload = { ...payload } as Record<string, unknown>;
        delete legacyPayload.engineer_notes;
        const retry = await (supabase as any)
          .from("site_work_plans")
          .update(legacyPayload)
          .eq("id", id)
          .select("id")
          .maybeSingle();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw error;
      if (!data)
        throw new Error("لم يتم تحديث الخطة. تحقق من صلاحية الاعتماد وحالة الخطة الحالية.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["planning-project-plans"] });
      qc.invalidateQueries({ queryKey: ["project-execution"] });
      void qc.invalidateQueries({ queryKey: ["projects-dashboard"] });
      setActiveWorkPlanTab("final");
      toast.success(ui("تم تأكيد الخطة النهائية واستعراضها في قسم الخطة النهائية"));
    },
    onError: (error: any) => toast.error(ui(formatErrorMessage(error, "تعذر إغلاق الخطة النهائية"))),
  });

  const updateDraftSpecialty = (
    index: number,
    field: keyof WorkPlanSpecialty,
    value: string | number | boolean,
  ) => {
    setDraftSpecialties((current) =>
      current.map((item, idx) => {
        if (idx !== index) return item;
        return { ...item, [field]: value } as WorkPlanSpecialty;
      }),
    );
  };

  const queueStaffAssignmentUpdate = (
    planId: string,
    update: (current: StaffAssignmentGroup[]) => StaffAssignmentGroup[],
    successMessage: string | (() => string),
  ) => {
    const previous = assignmentSaveQueue.current.get(planId) ?? Promise.resolve();
    const queued = previous
      .catch(() => undefined)
      .then(async () => {
        const cachedPlans = qc.getQueryData<SiteWorkPlan[]>(["planning-project-plans"]);
        const plan =
          cachedPlans?.find((item) => item.id === planId) ??
          workPlans.find((item) => item.id === planId);
        if (!plan) throw new Error("تعذر العثور على الخطة.");
        const current = normalizeStaffAssignments(plan.assigned_staff);
        const nextAssignments = update(current);
        if (nextAssignments === current) return;
        const { data, error } = await supabase
          .from("site_work_plans")
          .update({ assigned_staff: nextAssignments })
          .eq("id", planId).eq("updated_at", plan.updated_at).eq("status", plan.status)
          .select("updated_at").maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("عدّل مستخدم آخر الخطة؛ حُدّثت القائمة، أعد المحاولة.");

        qc.setQueryData<SiteWorkPlan[]>(["planning-project-plans"], (plans) =>
          plans?.map((item) =>
            item.id === planId ? { ...item, assigned_staff: nextAssignments, updated_at: data.updated_at } : item,
          ),
        );
        toast.success(typeof successMessage === "function" ? ui(successMessage()) : ui(successMessage));
      })
      .catch((error: any) => {
        void qc.invalidateQueries({ queryKey: ["planning-project-plans"] });
        void qc.invalidateQueries({ queryKey: ["project-execution"] });
      void qc.invalidateQueries({ queryKey: ["projects-dashboard"] });
        toast.error(ui(formatErrorMessage(error, "تعذر حفظ الكوادر")));
      });

    assignmentSaveQueue.current.set(planId, queued);
    void queued.finally(() => {
      if (assignmentSaveQueue.current.get(planId) === queued) {
        assignmentSaveQueue.current.delete(planId);
      }
    });
  };

  const addManagementEmployee = (
    planId: string,
    specialtyName: string,
    employee: AssignedStaffEmployee,
  ) => {
    if (!canStaff(specialtyName)) {
      toast.error((ui("لا تملك صلاحية إدراج كوادر تخصص ") + (specialtyName)));
      return;
    }
    queueStaffAssignmentUpdate(
      planId,
      (current) => {
        const result = appendStaffEmployee(current, specialtyName, employee);
        if (result.duplicate) {
          toast.warning(ui("هذا الموظف مسكّن مسبقًا ضمن الخطة"));
          return current;
        }

        const required = Number(
          workPlans
            .find((item) => item.id === planId)
            ?.specialties.find((item) => item.specialty === specialtyName)?.quantity ?? 0,
        );
        const assigned =
          result.assignments.find((item) => item.specialty === specialtyName)?.names.length ?? 0;
        if (assigned > required)
          toast.warning((ui("تم تجاوز العدد المطلوب بمقدار ") + (assigned - required)));
        return result.assignments;
      },
      () => `تم تسكين ${employee.full_name} ضمن ${specialtyName}`,
    );
  };

  const removeManagementName = (planId: string, specialtyName: string, name: string) => {
    if (!canStaff(specialtyName)) {
      toast.error((ui("لا تملك صلاحية إدراج كوادر تخصص ") + (specialtyName)));
      return;
    }
    queueStaffAssignmentUpdate(
      planId,
      (current) =>
        current
          .map((group) =>
            group.specialty === specialtyName
              ? {
                  ...group,
                  names: group.names.filter((item) => item !== name),
                  employees: group.employees.filter((employee) => employee.full_name !== name),
                }
              : group,
          )
          .filter((group) => group.names.length > 0),
      "تم حذف الاسم من التخصص",
    );
  };

  const removeManagementEmployee = (
    planId: string,
    specialtyName: string,
    employee: AssignedStaffEmployee,
  ) => {
    if (!canStaff(specialtyName)) {
      toast.error((ui("لا تملك صلاحية إدراج كوادر تخصص ") + (specialtyName)));
      return;
    }
    queueStaffAssignmentUpdate(
      planId,
      (current) => removeStaffEmployee(current, specialtyName, employee.id),
      `تم إلغاء تسكين ${employee.full_name}`,
    );
  };

  const clearManagementNames = (planId: string, specialtyName: string) => {
    if (!canStaff(specialtyName)) {
      toast.error((ui("لا تملك صلاحية إدراج كوادر تخصص ") + (specialtyName)));
      return;
    }
    const group = workPlans
      .find((item) => item.id === planId)
      ?.assigned_staff.find((item) => item.specialty === specialtyName);
    if (!group?.names.length) return;
    if (!window.confirm((ui("مسح جميع الأسماء المضافة لتخصص ") + (specialtyName) + "؟"))) return;

    queueStaffAssignmentUpdate(
      planId,
      (current) => current.filter((item) => item.specialty !== specialtyName),
      `تم مسح أسماء ${specialtyName}`,
    );
  };

  const save = useMutation({
    mutationFn: async (d: any) => {
      if (editing) {
        const { error } = await supabase.from("sites").update(d).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("sites").insert(d);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sites"] });
      setOpen(false);
      setEditing(null);
      toast.success(ui("تم الحفظ"));
    },
    onError: (e: any) => toast.error(ui(formatErrorMessage(e))),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("sites").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sites"] });
      toast.success(ui("تم الحذف"));
    },
    onError: (e: any) => toast.error(ui(formatErrorMessage(e))),
  });

  const siteForm = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const value = (key: string) => (formData.get(key) as string)?.trim() || null;
        const siteAdminId = value("site_admin_employee_id");
        if (!siteAdminId || siteAdminId === "none") {
          toast.error(ui("اختيار إداري الموقع مطلوب"));
          return;
        }
        save.mutate({
          name: formData.get("name") as string,
          ctr_code: (formData.get("ctr_code") as string).trim(),
          client: value("client"),
          location: value("location"),
          description: value("description"),
          start_date: value("start_date"),
          end_date: value("end_date"),
          status: formData.get("status") as string,
          site_admin_employee_id: siteAdminId,
        });
      }}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
    >
      <div className="sm:col-span-2">
        <Label>{ui("اسم الموقع")}</Label>
        <Input name="name" required defaultValue={editing?.name} className="mt-1 min-h-11" />
      </div>
      <div>
        <Label>{ui("كود التكلفة CTR")}</Label>
        <Input
          name="ctr_code"
          required
          defaultValue={editing?.ctr_code}
          className="mt-1 min-h-11 font-mono"
        />
      </div>
      <div>
        <Label>{ui("الجهة / العميل")}</Label>
        <Input name="client" defaultValue={editing?.client ?? ""} className="mt-1 min-h-11" />
      </div>
      <div>
        <Label>{ui("الموقع الجغرافي")}</Label>
        <Input name="location" defaultValue={editing?.location ?? ""} className="mt-1 min-h-11" />
      </div>
      <div>
        <Label>{ui("الحالة")}</Label>
        <Select name="status" defaultValue={editing?.status ?? "active"}>
          <SelectTrigger className="mt-1 min-h-11">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">{ui("نشط")}</SelectItem>
            <SelectItem value="planned">{ui("مخطط")}</SelectItem>
            <SelectItem value="completed">{ui("منتهي")}</SelectItem>
            <SelectItem value="suspended">{ui("متوقف")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label>{ui("تاريخ البدء")}</Label>
        <Input
          type="date"
          name="start_date"
          defaultValue={editing?.start_date ?? ""}
          className="mt-1 min-h-11"
        />
      </div>
      <div>
        <Label>{ui("تاريخ الانتهاء")}</Label>
        <Input
          type="date"
          name="end_date"
          defaultValue={editing?.end_date ?? ""}
          className="mt-1 min-h-11"
        />
      </div>
      <div className="sm:col-span-2">
        <Label>{ui("إداري الموقع المسؤول عن التقرير *")}</Label>
        <Select
          name="site_admin_employee_id"
          defaultValue={editing?.site_admin_employee_id ?? "none"}
        >
          <SelectTrigger className="mt-1 min-h-11">
            <SelectValue placeholder={ui("اختر إداري الموقع")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{ui("— اختر إداري الموقع —")}</SelectItem>
            {(siteAdmins as any[]).map((employee) => (
              <SelectItem key={employee.id} value={employee.id}>
                {employee.full_name} — {employee.employee_no}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!siteAdmins.length && (
          <p className="mt-1 text-xs text-warning">{ui("لا توجد أسماء موظفين نشطين متاحة.")}</p>
        )}
      </div>
      <div className="sm:col-span-2">
        <Label>{ui("وصف")}</Label>
        <Input
          name="description"
          defaultValue={editing?.description ?? ""}
          className="mt-1 min-h-11"
        />
      </div>
      <Button type="submit" className="min-h-11 sm:col-span-2" disabled={save.isPending}>
        {save.isPending ? ui("جارٍ الحفظ...") : ui("حفظ الموقع")}
      </Button>
    </form>
  );
  const planFilters = (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
      <div className="relative">
        <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          className="min-h-11 pr-9"
          value={planSearch}
          onChange={(event) => setPlanSearch(event.target.value)}
          placeholder={ui("بحث شامل في الخطط...")}
          aria-label={ui("بحث في الخطط")}
        />
      </div>
      <Input
        className="min-h-11"
        type="date"
        value={planDateFilter}
        onChange={(event) => setPlanDateFilter(event.target.value)}
        aria-label={ui("تصفية الخطط حسب التاريخ")}
      />
      <select
        className="min-h-11 rounded-md border bg-background px-3 text-sm"
        value={planCreatorFilter}
        onChange={(event) => setPlanCreatorFilter(event.target.value)}
      >
        <option value="all">{ui("كل منشئي الخطط")}</option>
        {planCreators.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <select
        className="min-h-11 rounded-md border bg-background px-3 text-sm"
        value={planApplicantFilter}
        onChange={(event) => setPlanApplicantFilter(event.target.value)}
      >
        <option value="all">{ui("كل طالبي الخطط")}</option>
        {planApplicants.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <select
        className="min-h-11 rounded-md border bg-background px-3 text-sm"
        value={planSiteFilter}
        onChange={(event) => setPlanSiteFilter(event.target.value)}
      >
        <option value="all">{ui("كل المواقع")}</option>
        {sites.map((site) => (
          <option key={site.id} value={site.id}>
            {site.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div dir={direction()} className="space-y-6">
      {siteAdminsError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{ui("تعذر تحميل أسماء الإداريين من قاعدة البيانات:")}{" "}
          {(siteAdminsError as any).message ?? ui("تحقق من اتصال Lovable Cloud")}
        </div>
      )}
      {sitesError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >{ui("تعذر تحميل المواقع: ")}{(sitesError as any).message ?? ui("تحقق من اتصال قاعدة البيانات")}
        </div>
      )}
      <section className="operations-banner relative isolate overflow-hidden rounded-2xl border bg-card p-6 text-foreground sm:p-8">
        <div className="pointer-events-none absolute -left-12 -top-20 -z-10 h-64 w-64 rounded-full border border-white/10" />
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary">
              <Banknote className="h-4 w-4" />{ui(" مراجعة واعتماد الخطط")}</div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{ui("الخطط")}</h1>
            <p className="mt-2 text-sm leading-7 text-muted-foreground sm:text-base">{ui("راجع احتياج المشروع واعتمد الكميات، ثم وزّع الكوادر على الخطة التنفيذية.")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <PlanImport
              sites={sites}
              options={specialtyOptions}
              existing={workPlans.map((plan) => plan.request_notes)}
              triggerLabel="استيراد الخطط"
              triggerVariant="outline"
              onBatchImport={async (items) => {
                await batchImportPlans.mutateAsync(items);
              }}
              apply={(siteId, plan, quantities) => {
                const siteObj = sites.find((s) => s.id === siteId);
                batchImportPlans.mutate([
                  { siteId, siteName: siteObj?.name ?? plan.location, plan, quantities },
                ]);
              }}
            />
            <Button asChild className="min-h-11 shrink-0 rounded-xl">
              <Link to="/project-plans"><Plus className="size-4" />{ui("طلب خطة")}</Link>
            </Button>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-2 border-t border-border pt-4 sm:grid-cols-4">
          {[
            {
              label: "مواقع مسجلة",
              value: sites.length.toLocaleString(displayLocale()),
              tone: "text-foreground",
            },
            {
              label: "بانتظار الاعتماد",
              value: requestedPlans.length.toLocaleString(displayLocale()),
              tone: "text-warning",
            },
            {
              label: "بانتظار توزيع الكوادر",
              value: planningApprovedPlans.length.toLocaleString(displayLocale()),
              tone: "text-primary",
              onClick: () => setActiveWorkPlanTab("management"),
            },
            {
              label: "خطط نهائية",
              value: finalPlans.length.toLocaleString(displayLocale()),
              tone: "text-success",
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="rounded-xl border border-border bg-card/80 px-3 py-2.5 text-right transition hover:bg-accent"
            >
              <p className="text-xs text-muted-foreground">{ui(item.label)}</p>
              <p className={`mt-1 text-lg font-extrabold tabular-nums ${item.tone}`}>
                {item.value}
              </p>
            </button>
          ))}
        </div>
      </section>
      <ProjectExecutionPanel sites={sites} />


      {isMobile ? (
        <Drawer
          open={open}
          onOpenChange={(value) => {
            setOpen(value);
            if (!value) setEditing(null);
          }}
        >
          <DrawerContent dir={direction()} className="max-h-[92dvh] overflow-y-auto">
            <DrawerHeader className="text-right">
              <DrawerTitle>{editing ? ui("تعديل موقع") : ui("موقع عمل جديد")}</DrawerTitle>
            </DrawerHeader>
            <div className="overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {siteForm}
            </div>
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog
          open={open}
          onOpenChange={(value) => {
            setOpen(value);
            if (!value) setEditing(null);
          }}
        >
          <DialogContent dir={direction()} className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editing ? ui("تعديل موقع") : ui("موقع عمل جديد")}</DialogTitle>
            </DialogHeader>
            {siteForm}
          </DialogContent>
        </Dialog>
      )}


      <Card className="border-primary/20">
        <CardHeader>
          <CardTitle>{ui("خطط الأعمال")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="sticky top-0 z-20 -mx-6 flex snap-x gap-2 overflow-x-auto border-b bg-card px-4 py-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
            {(["requested", "management", "final"] as WorkPlanTab[]).map((tab) => (
              <Button
                key={tab}
                type="button"
                variant={activeWorkPlanTab === tab ? "default" : "ghost"}
                size="sm"
                className="min-h-11 shrink-0 snap-start gap-2 rounded-full"
                onClick={() => setActiveWorkPlanTab(tab)}
              >
                {tab === "request" && ui("طلب خطة")}
                {tab === "requested" && ui("موافقة التخطيط")}
                {tab === "management" && ui("توزيع الكوادر")}
                {tab === "final" && ui("مراجعة التوزيع والخطة النهائية")}
                <Badge
                  variant={activeWorkPlanTab === tab ? "secondary" : "outline"}
                  className="min-w-6 justify-center px-1.5"
                >
                  {workPlanTabCounts[tab]}
                </Badge>
              </Button>
            ))}
          </div>
          {workPlansQuery.error && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >{ui("تعذر تحميل خطط الأعمال:")}{" "}
              {(workPlansQuery.error as any).message ?? ui("تحقق من الاتصال بقاعدة البيانات")}
            </div>
          )}
          {user && workflowPermissions.data?.planning_member && workflowPermissions.data.can_approve && <PlanCourseRules userId={user.id} />}
          {workflowPermissions.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 p-3 text-sm">
              <span>{ui("تعذر تحميل صلاحيات إجراءات الخطة.")}</span>
              <Button size="sm" variant="outline" onClick={() => void workflowPermissions.refetch()}>{ui("إعادة المحاولة")}</Button>
            </div>
          )}
          {workPlansQuery.isLoading && activeWorkPlanTab !== "request" && (
            <div className="space-y-2" aria-label={ui("جارٍ تحميل الخطط")}>
              {[0, 1].map((item) => (
                <div key={item} className="h-20 animate-pulse rounded-xl border bg-muted/40" />
              ))}
            </div>
          )}

          {activeWorkPlanTab === "request" && isEngineer && (
            <div className="space-y-5 pb-28 md:pb-4">
              <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_0.8fr_1.5fr]">
                <div className="space-y-2">
                  <Label>{ui("موقع العمل")}</Label>
                  <Input
                    value={requestSiteSearch}
                    onChange={(event) => setRequestSiteSearch(event.target.value)}
                    placeholder={ui("ابحث عن موقع...")}
                    aria-label={ui("ابحث عن موقع للخطة")}
                  />
                  <Select value={requestSiteId} onValueChange={setRequestSiteId}>
                    <SelectTrigger className="min-h-11">
                      <SelectValue placeholder={ui("اختر الموقع")} />
                    </SelectTrigger>
                    <SelectContent>
                      {sites
                        .filter((site) =>
                          `${site.name} ${site.ctr_code}`
                            .toLocaleLowerCase("ar")
                            .includes(requestSiteSearch.trim().toLocaleLowerCase("ar")),
                        )
                        .map((site) => (
                          <SelectItem key={site.id} value={site.id}>
                            {site.name} ({site.ctr_code})
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>{ui("تاريخ الخطة")}</Label>
                  <Input
                    className="min-h-11"
                    type="date"
                    value={requestDate}
                    onChange={(event) => setRequestDate(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{ui("طالب الخطة")}</Label>
                  <Input
                    className="min-h-11"
                    value={applicantName}
                    onChange={(event) => setApplicantName(event.target.value)}
                    placeholder={ui("اسم طالب الخطة")}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2 lg:col-span-1">
                  <Label>{ui("ملاحظات الطلب")}</Label>
                  <Input
                    className="min-h-11"
                    value={requestNotes}
                    onChange={(event) => setRequestNotes(event.target.value)}
                    placeholder={ui("الأولويات أو متطلبات الموقع...")}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold">{ui("التخصصات والآليات")}</h2>
                  <p className="text-sm text-muted-foreground">{ui("أدخل العدد المطلوب، واترك الباقي صفرًا.")}</p>
                </div>
                <div className="relative w-full sm:max-w-xs">
                  <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="min-h-11 pr-9"
                    value={specialtySearch}
                    onChange={(event) => setSpecialtySearch(event.target.value)}
                    placeholder={ui("تصفية التخصصات...")}
                    aria-label={ui("تصفية التخصصات")}
                  />
                </div>
              </div>

              {specialtyOptions.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">{ui("لا توجد تخصصات نشطة في دليل النظام.")}</div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredSpecialties.map((item) => {
                    const index = draftSpecialties.findIndex(
                      (entry) => entry.specialty === item.specialty,
                    );
                    const chosen = Number(item.quantity) > 0;
                    return (
                      <div
                        key={item.specialty}
                        className={`rounded-xl border p-3 transition-colors ${chosen ? "border-primary/50 bg-primary/5" : "bg-card"}`}
                      >
                        <div className="flex min-h-11 items-center justify-between gap-2">
                          <span className="font-semibold leading-snug">{item.specialty}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-11 w-11 shrink-0"
                            aria-label={((visibleSpecialtyNotes[item.specialty] ? "إخفاء" : "إظهار") + ui(" ملاحظات ") + (item.specialty))}
                            onClick={() =>
                              setVisibleSpecialtyNotes((current) => ({
                                ...current,
                                [item.specialty]: !current[item.specialty],
                              }))
                            }
                          >
                            <NotebookPen className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1" dir="ltr">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-11 w-11"
                              aria-label={(ui("تقليل عدد ") + (item.specialty))}
                              disabled={item.quantity <= 0}
                              onClick={() =>
                                updateDraftSpecialty(
                                  index,
                                  "quantity",
                                  Math.max(0, item.quantity - 1),
                                )
                              }
                            >
                              <Minus className="h-4 w-4" />
                            </Button>
                            <Input
                              className="h-11 w-16 text-center text-lg font-bold tabular-nums"
                              aria-label={(ui("العدد المطلوب من ") + (item.specialty))}
                              type="number"
                              min={0}
                              value={item.quantity}
                              onChange={(event) =>
                                updateDraftSpecialty(
                                  index,
                                  "quantity",
                                  Math.max(0, Number(event.target.value) || 0),
                                )
                              }
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-11 w-11"
                              aria-label={(ui("زيادة عدد ") + (item.specialty))}
                              onClick={() =>
                                updateDraftSpecialty(index, "quantity", item.quantity + 1)
                              }
                            >
                              <Plus className="h-4 w-4" />
                            </Button>
                          </div>
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm">
                            <input
                              type="checkbox"
                              checked={item.heavy_equipment}
                              onChange={(event) => {
                                updateDraftSpecialty(index, "heavy_equipment", event.target.checked);
                                updateDraftSpecialty(index, "equipment_quantity", event.target.checked ? Math.max(1, item.equipment_quantity || 1) : 0);
                              }}
                            />{ui("آلية")}</label>
                        </div>
                        {item.heavy_equipment && (
                          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <Select
                            value={item.equipment_name || equipmentOptions[0]}
                            onValueChange={(value) =>
                              updateDraftSpecialty(index, "equipment_name", value)
                            }
                          >
                            <SelectTrigger className="min-h-11">
                              <SelectValue placeholder={ui("نوع الآلية")} />
                            </SelectTrigger>
                            <SelectContent>
                              {equipmentOptions.map((option) => (
                                <SelectItem key={option} value={option}>
                                  {option}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <div>
                            <Label htmlFor={`plan-equipment-quantity-${index}`} className="text-xs">{ui("عدد الآليات المطلوبة")}</Label>
                            <Input id={`plan-equipment-quantity-${index}`} type="number" min={1} className="min-h-11" value={item.equipment_quantity || 1} onChange={(event) => updateDraftSpecialty(index, "equipment_quantity", Math.max(1, Number(event.target.value) || 1))} />
                          </div>
                          </div>
                        )}
                        {visibleSpecialtyNotes[item.specialty] && (
                          <Input
                            className="mt-2 min-h-11"
                            value={item.notes}
                            onChange={(event) =>
                              updateDraftSpecialty(index, "notes", event.target.value)
                            }
                            placeholder={ui("ملاحظات اختيارية لهذا التخصص")}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur md:sticky md:bottom-0 md:rounded-xl md:border md:px-4">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="text-sm">
                    <span className="text-muted-foreground">{ui("التخصصات:")}</span>{" "}
                    <b>{selectedSpecialties.length}</b>
                  </div>
                  <div className="text-sm">
                    <span className="text-muted-foreground">{ui("إجمالي العدد:")}</span>{" "}
                    <b>{requestedHeadcount}</b>
                  </div>
                  <div className="text-sm">
                    <span className="text-muted-foreground">{ui("التكلفة اليومية التقديرية:")}</span>{" "}
                    <b>{estimatedPlanCost.toLocaleString()}{ui(" د.ع")}</b>
                  </div>
                  <Button
                    type="button"
                    className="min-h-11 w-full sm:mr-auto sm:w-auto"
                    onClick={() => createWorkPlanRequest.mutate()}
                    disabled={
                      !requestSiteId ||
                      selectedSpecialties.length === 0 ||
                      createWorkPlanRequest.isPending
                    }
                  >
                    {createWorkPlanRequest.isPending
                      ? ui("جارٍ الإرسال...")
                      : ui("إرسال الخطة إلى التخطيط")}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {activeWorkPlanTab === "requested" && !workPlansQuery.isLoading && (
            <div className="space-y-3">
              {planFilters}
              {visibleRequestedPlans.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                  {requestedPlans.length
                    ? ui("لا توجد نتائج مطابقة للبحث والتاريخ.")
                    : ui("لا توجد خطط جديدة في انتظار اعتماد قسم التخطيط.")}
                </div>
              ) : (
                visibleRequestedPlans.map((plan) => (
                  <details key={plan.id} className="group rounded-xl border bg-card shadow-sm">
                    <summary className="flex min-h-16 cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
                      <div className="flex min-w-0 items-center gap-3">
                        <MapPin className="h-5 w-5 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <h3 className="truncate font-bold">{plan.site_name}</h3>
                          <p className="text-sm text-muted-foreground">
                            {plan.request_date} · {plan.requested_by_name}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(plan.specialties ?? []).slice(0, 2).map((item) => (
                              <Badge
                                key={`${plan.id}-summary-${item.specialty}`}
                                variant="outline"
                                className="text-xs"
                              >
                                {item.specialty} · {item.quantity}
                              </Badge>
                            ))}
                            {(plan.specialties?.length ?? 0) > 2 && (
                              <Badge variant="outline" className="text-xs">
                                +{(plan.specialties?.length ?? 0) - 2}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{planStatusLabel[plan.status]}</Badge>
                        <Badge variant="outline">
                          {(plan.specialties ?? []).reduce(
                            (sum, item) => sum + Number(item.quantity || 0),
                            0,
                          )}{" "}{ui("فرد")}</Badge>
                        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                      </div>
                    </summary>
                    <div className="space-y-4 border-t p-4">
                      <div className="overflow-x-auto rounded-lg border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{ui("التخصص")}</TableHead>
                              <TableHead>{ui("العدد")}</TableHead>
                              <TableHead>{ui("الآلية")}</TableHead>
                              <TableHead>{ui("الملاحظات")}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(plan.specialties ?? []).map((item, index) => (
                              <TableRow key={`${plan.id}-${item.specialty}-${index}`}>
                                <TableCell className="font-medium">{item.specialty}</TableCell>
                                <TableCell>{item.quantity}</TableCell>
                                <TableCell>
                                  {item.heavy_equipment ? ((item.equipment_name || "آلية") + " (" + (Math.max(1, Number(item.equipment_quantity) || 1)) + ")") : "—"}
                                </TableCell>
                                <TableCell>{item.notes || "—"}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      <div className="rounded-lg bg-muted/30 p-3 text-sm">
                        {plan.request_notes || ui("لا توجد ملاحظات للطلب.")}
                      </div>
                      {plan.ctr_overrun_reason && (
                        <div className="rounded-lg border border-destructive/40 p-3 text-sm">
                          <h4 className="font-semibold text-destructive">{ui("سبب تجاوز CTR")}</h4>
                          <p className="mt-1 whitespace-pre-wrap break-words">{plan.ctr_overrun_reason}</p>
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                        <Input
                          className="min-h-11"
                          value={managementNote[plan.id] ?? plan.planning_notes ?? ""}
                          onChange={(event) =>
                            setManagementNote((current) => ({
                              ...current,
                              [plan.id]: event.target.value,
                            }))
                          }
                          placeholder={ui("ملاحظة التخطيط...")}
                        />
                        {workflowPermissions.data?.can_approve && <ResponsivePlanAction
                          label={ui("اعتماد من قسم التخطيط")}
                          onAction={() =>
                            updatePlanStatus.mutate({
                              id: plan.id,
                              status: "planning_approved",
                              planningNotes: managementNote[plan.id] ?? plan.planning_notes ?? "",
                            })
                          }
                        />}
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 text-destructive"
                          disabled={!workflowPermissions.data?.can_approve || deleteWorkPlan.isPending}
                          onClick={() => {
                            if (
                              confirm(
                                (ui("حذف خطة «") + (plan.site_name) + ui("»؟ لا يمكن التراجع عن هذا الإجراء.")),
                              )
                            ) {
                              deleteWorkPlan.mutate(plan);
                            }
                          }}
                        >
                          <Trash2 className="ml-2 h-4 w-4" />{ui(" حذف الخطة")}</Button>
                      </div>
                    </div>
                  </details>
                ))
              )}
            </div>
          )}

          {activeWorkPlanTab === "management" && !workPlansQuery.isLoading && (
            <div className="space-y-3">
              {planFilters}
              {visiblePlanningApprovedPlans.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                  {planningApprovedPlans.length
                    ? ui("لا توجد نتائج مطابقة للبحث والتاريخ.")
                    : ui("لا توجد خطط تمت الموافقة عليها من قسم التخطيط حتى الآن.")}
                </div>
              ) : (
                visiblePlanningApprovedPlans.map((plan) => (
                  <details key={plan.id} className="group rounded-xl border bg-card shadow-sm">
                    <summary className="flex min-h-16 cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
                      <div className="flex min-w-0 items-center gap-3">
                        <MapPin className="h-5 w-5 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <h3 className="truncate font-bold">{plan.site_name}</h3>
                          <p className="text-sm text-muted-foreground">
                            {plan.request_date} ·{" "}
                            {(plan.specialties ?? []).reduce(
                              (sum, item) => sum + Number(item.quantity || 0),
                              0,
                            )}{" "}{ui("مطلوب")}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(plan.specialties ?? []).slice(0, 2).map((item) => (
                              <Badge
                                key={`${plan.id}-summary-${item.specialty}`}
                                variant="outline"
                                className="text-xs"
                              >
                                {item.specialty} · {item.quantity}
                              </Badge>
                            ))}
                            {(plan.specialties?.length ?? 0) > 2 && (
                              <Badge variant="outline" className="text-xs">
                                +{(plan.specialties?.length ?? 0) - 2}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{ui("موافق عليه")}</Badge>
                        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                      </div>
                    </summary>
                    <div className="space-y-4 border-t p-4">
                      <PlanBiometricMatch
                        planDate={plan.request_date}
                        assignments={plan.assigned_staff}
                        siteId={plan.site_id}
                      />
                      <div className="space-y-3">
                        {(plan.specialties ?? []).map((item) => {
                          const names =
                            plan.assigned_staff.find((group) => group.specialty === item.specialty)
                              ?.names ?? [];
                          const required = Number(item.quantity) || 0;
                          const complete = names.length >= required;

                          return (
                            <div
                              key={`${plan.id}-${item.specialty}`}
                              className="rounded-xl border bg-background p-3"
                            >
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <div className="font-bold">
                                  {item.specialty}
                                  {!canStaff(item.specialty) && (
                                    <span className="mr-2 text-xs font-normal text-muted-foreground">{ui("(يملؤه القسم المختص)")}</span>
                                  )}
                                </div>
                                <Badge
                                  className={
                                    complete
                                      ? "bg-emerald-600 text-white"
                                      : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                                  }
                                >
                                  {names.length} / {required}
                                </Badge>
                              </div>

                              {canStaff(item.specialty) && <PlanEmployeePicker
                                specialty={item.specialty}
                                assignments={plan.assigned_staff}
                                onSelect={(employee) =>
                                  addManagementEmployee(plan.id, item.specialty, employee)
                                }
                              />}

                              {names.length > 0 ? (
                                <div className="mt-3 space-y-2">
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {(plan.assigned_staff.find((group) => group.specialty === item.specialty)
                                      ?.employees ?? []
                                    ).map((employee) => (
                                      <div
                                        key={employee.id}
                                        className="rounded-lg border bg-background p-3"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <p className="truncate font-bold">{employee.full_name}</p>
                                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                              <span>{ui("رقم: ")}{employee.employee_no || "—"}</span>
                                              <Badge variant="outline">{item.specialty}</Badge>
                                            </div>
                                          </div>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            disabled={!canStaff(item.specialty)}
                                            className="h-8 w-8 shrink-0 text-destructive"
                                            aria-label={(ui("إلغاء تسكين ") + (employee.full_name))}
                                            title={ui("إلغاء التسكين")}
                                            onClick={() =>
                                              removeManagementEmployee(plan.id, item.specialty, employee)
                                            }
                                          >
                                            <X className="h-4 w-4" />
                                          </Button>
                                        </div>
                                        <div className="mt-2 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                                          <Phone className="h-3.5 w-3.5 shrink-0" />
                                          <span dir="ltr" className="min-w-0 flex-1 truncate text-right">
                                            {employee.phone || ui("رقم الهاتف غير مسجل")}
                                          </span>
                                          {employee.phone && (
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="icon"
                                              className="h-7 w-7 shrink-0"
                                              aria-label={(ui("نسخ رقم ") + (employee.full_name))}
                                              title={ui("نسخ رقم الهاتف")}
                                              onClick={async () => {
                                                try {
                                                  await navigator.clipboard.writeText(employee.phone!);
                                                  toast.success(ui("تم نسخ رقم الهاتف"));
                                                } catch {
                                                  toast.error(ui("تعذر نسخ رقم الهاتف"));
                                                }
                                              }}
                                            >
                                              <Copy className="h-3.5 w-3.5" />
                                            </Button>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  {(() => {
                                    const employeeNames = new Set(
                                      (plan.assigned_staff.find((group) => group.specialty === item.specialty)
                                        ?.employees ?? []
                                      ).map((employee) => employee.full_name.toLocaleLowerCase("ar")),
                                    );
                                    const legacyNames = names.filter(
                                      (name) => !employeeNames.has(name.toLocaleLowerCase("ar")),
                                    );
                                    return legacyNames.length ? (
                                      <StaffNameChips
                                        names={legacyNames}
                                        onRemove={(name) =>
                                          removeManagementName(plan.id, item.specialty, name)
                                        }
                                      />
                                    ) : null;
                                  })()}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    className="min-h-11 px-2 text-destructive"
                                    onClick={() => clearManagementNames(plan.id, item.specialty)}
                                  >{ui("مسح الكل")}</Button>
                                </div>
                              ) : (
                                <p className="mt-2 text-sm text-muted-foreground">{ui("لم تُضف أسماء بعد")}</p>
                              )}
                              {names.length > required && (
                                <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{ui("تم تجاوز العدد المطلوب بمقدار ")}{names.length - required}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="rounded-xl border bg-muted/30 p-3">
                        <div className="mb-2 font-bold">{ui("تأكيد توزيع الكوادر")}</div>
                        <div className="flex flex-col md:flex-row gap-2">
                          <Input
                            className="min-h-11"
                            value={managementNote[plan.id] ?? ""}
                            onChange={(e) =>
                              setManagementNote((current) => ({
                                ...current,
                                [plan.id]: e.target.value,
                              }))
                            }
                            placeholder={ui("ملاحظات الإدارة...")}
                          />
                          {workflowPermissions.data?.can_confirm && <ResponsivePlanAction
                            label={ui("تأكيد توزيع الكوادر")}
                            onAction={() =>
                              updatePlanStatus.mutate({
                                id: plan.id,
                                status: "management_review",
                                managementNotes: managementNote[plan.id] ?? "",
                              })
                            }
                          />}
                        </div>
                      </div>

                      {(plan.assigned_staff ?? []).some((group) => group.names.length > 0) && (
                        <div className="rounded-xl border bg-background p-3">
                          <div className="mb-2 font-bold">{ui("الكوادر الحالية")}</div>
                          <div className="space-y-3">
                            {(plan.assigned_staff ?? [])
                              .filter((group) => group.names.length > 0)
                              .map((group) => (
                                <div key={`${plan.id}-${group.specialty}`}>
                                  <div className="mb-1 text-sm font-medium">{group.specialty}</div>
                                  <ColoredNameChips
                                    color={
                                      plan.specialties.find(
                                        (item) => item.specialty === group.specialty,
                                      )?.color ?? "#0f766e"
                                    }
                                    names={group.names}
                                  />
                                </div>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </details>
                ))
              )}
            </div>
          )}

          {activeWorkPlanTab === "final" && !workPlansQuery.isLoading && (
            <div className="space-y-6">
              <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold">{ui("مراجعة التوزيع والإصدار")}</p>
                  <p className="text-xs text-muted-foreground">{ui("قارن الاحتياج بالأسماء المسندة، ثم أصدر الوثيقة أو صدّرها ككشف تشغيلي.")}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0"
                  onClick={exportAllPlansPdf}
                >
                  <Printer className="ml-2 h-4 w-4" />{ui(" تصدير جميع الخطط")}</Button>
              </div>
              {planFilters}
              {visibleManagementReviewPlans.length === 0 && visibleFinalPlans.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
                  {managementReviewPlans.length || finalPlans.length
                    ? ui("لا توجد نتائج مطابقة للبحث والتاريخ.")
                    : ui("لا توجد خطط في مرحلة التحضير أو الإغلاق النهائي بعد إدراج الكوادر.")}
                </div>
              ) : null}

              {visibleManagementReviewPlans.length > 0 && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold">{ui("بانتظار إصدار الخطة")}</h3>
                    <p className="text-xs text-muted-foreground">{ui("راجع الكشف ثم ثبّت العنوان والملاحظات قبل الإصدار النهائي.")}</p>
                  </div>
                  {visibleManagementReviewPlans.map((plan) => (
                    <ExecutivePlanSheet
                      key={plan.id}
                      plan={plan}
                      site={sites.find((site) => site.id === plan.site_id)}
                      staffSearch={finalStaffSearch}
                      onStaffSearchChange={setFinalStaffSearch}
                      issued={false}
                    >
                      <div className="rounded-md border bg-muted/20 p-4">
                        <p className="mb-3 text-sm font-semibold">{ui("إصدار الوثيقة النهائية")}</p>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label htmlFor={`final-title-${plan.id}`}>{ui("عنوان الخطة")}</Label>
                            <Input
                              id={`final-title-${plan.id}`}
                              value={finalPlanTitle[plan.id] ?? ""}
                              onChange={(e) =>
                                setFinalPlanTitle((current) => ({
                                  ...current,
                                  [plan.id]: e.target.value,
                                }))
                              }
                              placeholder={(ui("الخطة النهائية - ") + (plan.site_name))}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor={`final-notes-${plan.id}`}>{ui("ملاحظات الإصدار")}</Label>
                            <Input
                              id={`final-notes-${plan.id}`}
                              value={finalPlanNotes[plan.id] ?? ""}
                              onChange={(e) =>
                                setFinalPlanNotes((current) => ({
                                  ...current,
                                  [plan.id]: e.target.value,
                                }))
                              }
                              placeholder={ui("تظهر مع الوثيقة المعتمدة")}
                            />
                          </div>
                        </div>
                        <div className="mt-3">
                          {workflowPermissions.data?.can_approve && <ResponsivePlanAction
                            label={ui("تأكيد الخطة النهائية ليوم")}
                            onAction={() =>
                              finalizePlan.mutate({
                                id: plan.id,
                                finalTitle:
                                  finalPlanTitle[plan.id] ?? `الخطة النهائية - ${plan.site_name}`,
                                finalNotes: finalPlanNotes[plan.id] ?? "",
                              })
                            }
                          />}
                        </div>
                      </div>
                    </ExecutivePlanSheet>
                  ))}
                </div>
              )}

              {visibleFinalPlans.length > 0 && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold">{ui("الخطط الصادرة")}</h3>
                    <p className="text-xs text-muted-foreground">{ui("الوثيقة المعتمدة للتوزيع اليومي حسب التخصص.")}</p>
                  </div>
                  {visibleFinalPlans.map((plan) => (
                    <div key={plan.id} className="space-y-3">
                      <ExecutivePlanSheet
                        plan={plan}
                        site={sites.find((site) => site.id === plan.site_id)}
                        staffSearch={finalStaffSearch}
                        onStaffSearchChange={setFinalStaffSearch}
                        onExport={() => exportPlanPdf(plan)}
                        issued
                      />
                      <Button type="button" variant="outline" onClick={() => {
                        setBiometricDate(plan.request_date);
                        setBiometricPlan(plan);
                      }}>{ui("مطابقة حضور الكادر الميداني")}</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <Dialog open={biometricPlan !== null} onOpenChange={(open) => { if (!open) setBiometricPlan(null); }}>
        <DialogContent dir={direction()} className="max-h-[90dvh] max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>{ui("مطابقة حضور الكادر الميداني")}</DialogTitle></DialogHeader>
          {biometricPlan && (
            <div className="space-y-4">
              <p className="font-medium">{biometricPlan.site_name}</p>
              <div className="flex max-w-xs flex-col gap-3">
                <Label htmlFor="final-plan-match-date">{ui("تاريخ المطابقة")}</Label>
                <Input id="final-plan-match-date" type="date" min={biometricPlan.request_date} max={todayInBaghdad()}
                  value={biometricDate} onChange={(event) => setBiometricDate(event.target.value)} />
              </div>
              {biometricDate >= biometricPlan.request_date && biometricDate <= todayInBaghdad() ? (
                <>
                  {biometricPlan.assigned_staff.some((group) => group.employees.length) ? (
                    <PlanBiometricMatch key={biometricDate} planDate={biometricDate} assignments={biometricPlan.assigned_staff} siteId={biometricPlan.site_id} autoLoad />
                  ) : <p className="text-sm text-muted-foreground">{ui("لا يوجد موظفون مسندون بأرقام وظيفية لهذه الخطة.")}</p>}
                  <Button variant="outline" asChild>
                    <Link to="/attendance" search={{ site: biometricPlan.site_id, date: biometricDate, publish: true }}>{ui("فتح اعتماد التقرير الميداني")}</Link>
                  </Button>
                  <p className="text-xs text-muted-foreground">{ui("يعتمد التقرير أحدث خطة سارية للموقع في التاريخ المحدد.")}</p>
                </>
              ) : <p className="text-sm text-muted-foreground">{ui("اختر تاريخاً بين تاريخ سريان الخطة واليوم.")}</p>}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <p className="text-sm text-muted-foreground">{ui("لإدارة بيانات المواقع وإداريي المواقع، استخدم قسم «المواقع» المستقل من القائمة الجانبية.")}</p>
    </div>
  );
}
