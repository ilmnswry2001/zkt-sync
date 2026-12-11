import { direction, displayLocale, ui } from "@/lib/ui-language";
import { formatErrorMessage } from "@/lib/error-message";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Banknote,
  ChevronDown,
  MapPin,
  MoreHorizontal,
  Minus,
  NotebookPen,
  Plus,
  Printer,
  Search,
  Pencil,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { getDefaultWage } from "@/lib/wage-defaults";
import {
  appendStaffNames,
  normalizeStaffAssignments,
  parsePersonNames,
  type StaffAssignmentGroup,
} from "@/lib/planning-staff";
import { escapeHtml, printReport } from "@/lib/report-print";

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

function planPdfMarkup(plan: SiteWorkPlan, site?: Site) {
  const specialties = plan.final_plan?.specialties ?? plan.specialties ?? [];
  const assigned = new Map(plan.assigned_staff.map((group) => [group.specialty, group.names]));
  const totalRequired = specialties.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const totalAssigned = specialties.reduce(
    (sum, item) => sum + (assigned.get(item.specialty)?.length ?? 0),
    0,
  );
  const rows = specialties
    .map((item) => {
      const names = assigned.get(item.specialty) ?? [];
      const color = item.color || "#0f766e";
      return `<tr>
      <td style="border-right:5px solid ${escapeHtml(color)}"><strong>${escapeHtml(item.specialty)}</strong><br><span style="color:#64748b;font-size:11px">${item.heavy_equipment ? `آلية: ${escapeHtml(item.equipment_name || "مطلوبة")} · العدد ${Math.max(1, Number(item.equipment_quantity) || 1)}` : ""}</span></td>
      <td style="text-align:center;font-weight:700">${Number(item.quantity || 0)}</td>
      <td>${names.length ? names.map((name) => `<span class="name-chip" style="border-color:${escapeHtml(color)};color:${escapeHtml(color)}">${escapeHtml(name)}</span>`).join(" ") : '<span style="color:#94a3b8">لم يتم تخصيص أسماء</span>'}</td>
    </tr>`;
    })
    .join("");

  return `<section class="plan-sheet">
    <header class="plan-header">
      <div><div class="eyebrow">${ui("الخطة النهائية المعتمدة")}</div><h2>${escapeHtml(plan.final_plan?.title || `الخطة النهائية - ${plan.site_name}`)}</h2><p>${escapeHtml(plan.site_name)}${site?.ctr_code ? ` · CTR ${escapeHtml(site.ctr_code)}` : ""}</p></div>
      <div class="status">${escapeHtml(planStatusLabel[plan.status])}</div>
    </header>
    <div class="meta-grid">
      <div><span>${ui("تاريخ الخطة")}</span><strong>${escapeHtml(plan.request_date)}</strong></div>
      <div><span>${ui("منشئ الخطة")}</span><strong>${escapeHtml(planCreatorLabel(plan))}</strong></div>
      <div><span>${ui("طالب الخطة")}</span><strong>${escapeHtml(plan.applicant_name || "غير محدد")}</strong></div>
      <div><span>${ui("إجمالي المطلوب")}</span><strong>${totalRequired}</strong></div>
      <div><span>${ui("الأسماء المخصصة")}</span><strong>${totalAssigned}</strong></div>
    </div>
    <table class="plan-table"><thead><tr><th>${ui("التخصص")}</th><th>${ui("المطلوب")}</th><th>${ui("الأسماء المخصصة")}</th></tr></thead><tbody>${rows || `<tr><td colspan="3">${ui("لا توجد تخصصات")}</td></tr>`}</tbody></table>
    <div class="note"><strong>${ui("ملاحظات المهندس:")}</strong> ${escapeHtml(plan.engineer_notes || plan.final_plan?.notes || plan.management_notes || plan.planning_notes || "لا توجد ملاحظات")}</div>
  </section>`;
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
          className="inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold shadow-sm"
          style={{ borderColor: `${color}66`, backgroundColor: `${color}12`, color }}
        >
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
          {name}
        </span>
      ))}
    </div>
  );
}

export default function PlanningPage({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const isEngineer = Boolean(userId);
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
  const [siteSearch, setSiteSearch] = useState("");
  const [siteStatusFilter, setSiteStatusFilter] = useState("all");
  const [requestSiteSearch, setRequestSiteSearch] = useState("");
  const [planSearch, setPlanSearch] = useState("");
  const [planDateFilter, setPlanDateFilter] = useState("");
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

  const [activeWorkPlanTab, setActiveWorkPlanTab] = useState<WorkPlanTab>(
    "request",
  );
  const [requestSiteId, setRequestSiteId] = useState<string>(sites[0]?.id ?? "");
  const [requestDate, setRequestDate] = useState(todayInBaghdad);
  const [applicantName, setApplicantName] = useState("");
  const [requestNotes, setRequestNotes] = useState("");
  const { data: specialtyCatalog = EMPTY_SPECIALTY_CATALOG } = useQuery({
    queryKey: ["work-plan-specialty-catalog", "wage-rates"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("wage_rates").select("title").order("title");
      if (error) throw error;
      return Array.from(
        new Set((data ?? []).map((item: any) => String(item.title ?? "").trim()).filter(Boolean)),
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
  const [managementAssignments, setManagementAssignments] = useState<
    Record<string, Record<string, string>>
  >({});
  const assignmentSaveQueue = useRef(new Map<string, Promise<void>>());
  const staffInputRefs = useRef(new Map<string, HTMLInputElement>());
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
    queryKey: ["site-work-plans", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_work_plans")
        .select("*")
        .eq("requested_by", userId)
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
  const getFinalSpecialtyRows = (plan: SiteWorkPlan) =>
    (plan.final_plan?.specialties ?? plan.specialties ?? [])
      .map((item) => ({
        item,
        names: plan.assigned_staff.find((group) => group.specialty === item.specialty)?.names ?? [],
      }))
      .filter(({ item, names }) => {
        const search = finalStaffSearch.trim().toLocaleLowerCase("ar");
        return (
          !search || `${item.specialty} ${names.join(" ")}`.toLocaleLowerCase("ar").includes(search)
        );
      });

  const exportPlanPdf = (plan: SiteWorkPlan) => {
    const ok = printReport(
      `الخطة النهائية - ${plan.site_name}`,
      `<div class="pdf-report">${planPdfMarkup(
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
          planPdfMarkup(
            plan,
            sites.find((site) => site.id === plan.site_id),
          ),
        )
        .join("")}</div>`,
    );
    if (!ok) toast.error(ui("تعذر فتح نافذة تصدير PDF؛ اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى."));
  };

  const [submissionKey, setSubmissionKey] = useState(() => crypto.randomUUID());
  const [ctrOverrunReason, setCtrOverrunReason] = useState("");
  const ctrLimits = useQuery({
    queryKey: ["plan-request-ctr", requestSiteId, requestDate],
    enabled: Boolean(requestSiteId && requestDate),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_site_request_ctr_limits" as never, {
        p_site: requestSiteId, p_date: requestDate,
      } as never);
      if (error) throw error;
      return new Map((data as unknown as { specialty: string; quantity: number }[]).map(row => [row.specialty, row.quantity]));
    },
  });
  const overrunSpecialties = selectedSpecialties.filter(item =>
    item.quantity > (ctrLimits.data?.get(item.specialty.trim()) ?? Infinity),
  );
  const exceedsCtr = overrunSpecialties.length > 0;

  const createWorkPlanRequest = useMutation({
    mutationFn: async () => {
      const specialties = draftSpecialties.filter(item => item.specialty.trim() && Number(item.quantity) > 0);
      const { error } = await supabase.rpc("submit_site_work_plan" as never, {
        p_submission: submissionKey,
        p_site: requestSiteId,
        p_date: requestDate,
        p_applicant: applicantName,
        p_notes: requestNotes,
        p_specialties: specialties,
        p_ctr_overrun_reason: ctrOverrunReason.trim() || null,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site-work-plans"] });
      setSubmissionKey(crypto.randomUUID());
      setCtrOverrunReason("");
      setActiveWorkPlanTab("request");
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
    onError: (error: { code?: string; message?: string }) => {
      // The database may see a newer CTR limit than the loaded request preview.
      if (error.code === "PCT01") void ctrLimits.refetch();
      toast.error(
        error?.message?.includes("site_work_plans")
          ? ui("جدول خطط الأعمال غير موجود في قاعدة البيانات. نفّذ Migration الخاص به أولاً في Lovable Cloud.")
          : (ui(error?.message) ?? ui("تعذر إرسال الخطة")),
      );
    },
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

      const { error } = await supabase.from("site_work_plans").update(payload).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site-work-plans"] });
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
      void qc.invalidateQueries({ queryKey: ["site-work-plans"] });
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
      // جرّب الحقول الكاملة أولاً، ثم أعد الحفظ بالحقول الأساسية إذا لم تُطبّق Migration بعد.
      let { data, error } = await (supabase as any)
        .from("site_work_plans")
        .update(payload)
        .eq("id", id)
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
      qc.invalidateQueries({ queryKey: ["site-work-plans"] });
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
        const cachedPlans = qc.getQueryData<SiteWorkPlan[]>(["site-work-plans"]);
        const plan =
          cachedPlans?.find((item) => item.id === planId) ??
          workPlans.find((item) => item.id === planId);
        const current = normalizeStaffAssignments(plan?.assigned_staff);
        const nextAssignments = update(current);
        if (nextAssignments === current) return;
        const { error } = await supabase
          .from("site_work_plans")
          .update({ assigned_staff: nextAssignments })
          .eq("id", planId);
        if (error) throw error;

        qc.setQueryData<SiteWorkPlan[]>(["site-work-plans"], (plans) =>
          plans?.map((item) =>
            item.id === planId ? { ...item, assigned_staff: nextAssignments } : item,
          ),
        );
        toast.success(typeof successMessage === "function" ? ui(successMessage()) : ui(successMessage));
      })
      .catch((error: any) => {
        void qc.invalidateQueries({ queryKey: ["site-work-plans"] });
        toast.error(ui(formatErrorMessage(error, "تعذر حفظ الكوادر")));
      });

    assignmentSaveQueue.current.set(planId, queued);
    void queued.finally(() => {
      if (assignmentSaveQueue.current.get(planId) === queued) {
        assignmentSaveQueue.current.delete(planId);
      }
    });
  };

  const addManagementAssignment = (planId: string, specialtyName: string, rawNames: string) => {
    const names = parsePersonNames(rawNames);
    if (!names.length) {
      toast.error(ui("اكتب اسمًا واحدًا على الأقل؛ افصل الأسماء المتعددة بفاصلة أو سطر جديد"));
      return;
    }

    const inputKey = `${planId}::${specialtyName}`;
    setManagementAssignments((current) => ({
      ...current,
      [planId]: { ...(current[planId] ?? {}), [specialtyName]: "" },
    }));
    requestAnimationFrame(() => staffInputRefs.current.get(inputKey)?.focus());

    let addedCount = 0;
    queueStaffAssignmentUpdate(
      planId,
      (current) => {
        const result = appendStaffNames(current, specialtyName, rawNames);
        const duplicateCount = result.duplicates.length;
        if (!result.added.length) {
          toast.warning(ui("هذا الاسم مضاف مسبقًا لهذا التخصص"));
          return current;
        }
        addedCount = result.added.length;
        if (duplicateCount) toast.warning(ui("تم تجاهل الاسم المكرر"));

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
      () => `تمت إضافة ${addedCount} اسم إلى ${specialtyName}`,
    );
  };

  const removeManagementName = (planId: string, specialtyName: string, name: string) => {
    queueStaffAssignmentUpdate(
      planId,
      (current) =>
        current
          .map((group) =>
            group.specialty === specialtyName
              ? { ...group, names: group.names.filter((item) => item !== name) }
              : group,
          )
          .filter((group) => group.names.length > 0),
      "تم حذف الاسم من التخصص",
    );
  };

  const clearManagementNames = (planId: string, specialtyName: string) => {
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
      <section className="relative isolate overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 p-6 text-white shadow-xl shadow-indigo-950/20 sm:p-8">
        <div className="pointer-events-none absolute -left-12 -top-20 -z-10 h-64 w-64 rounded-full border border-white/10" />
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-indigo-100">
              <NotebookPen className="h-4 w-4" />{ui(" بوابة إعداد خطط المشاريع")}</div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{ui("خطط المشاريع")}</h1>
            <p className="mt-2 text-sm leading-7 text-white/70 sm:text-base">{ui("جهّز احتياج الموقع وأرسله للاعتماد. بعد موافقة التخطيط، عيّن الكوادر حسب التخصص وأكمل الخطة التنفيذية.")}</p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { label: "بانتظار المراجعة", value: requestedPlans.length },
              { label: "بانتظار الكوادر", value: planningApprovedPlans.length },
              { label: "قيد التنفيذ", value: managementReviewPlans.length + finalPlans.length },
            ].map((item) => (
              <div
                key={item.label}
                className="min-w-24 rounded-2xl border border-white/10 bg-white/10 px-3 py-3 backdrop-blur"
              >
                <strong className="block text-2xl tabular-nums">
                  {item.value.toLocaleString(displayLocale())}
                </strong>
                <span className="text-[11px] text-white/65">{ui(item.label)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4 text-sm text-indigo-100/80">
          <span className="rounded-full bg-white/10 px-3 py-1.5">{ui("١ · إعداد الطلب")}</span>
          <span aria-hidden="true">←</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5">{ui("٢ · اعتماد التخطيط")}</span>
          <span aria-hidden="true">←</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5">{ui("٣ · توزيع الكوادر")}</span>
        </div>
      </section>

      <Card className="overflow-hidden border-indigo-200/70 shadow-lg shadow-indigo-950/5 dark:border-indigo-900">
        <CardHeader>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-300">{ui("إعداد ومتابعة الطلبات")}</p>
              <CardTitle className="text-xl sm:text-2xl">{ui("مسار خطط المشاريع")}</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">{ui("أرسل الاحتياج، استلمه بعد الاعتماد، ثم وزّع الكوادر.")}</p>
            </div>
            <Badge variant="outline" className="rounded-full px-3 py-1">
              {workPlans.length.toLocaleString(displayLocale())}{ui(" خطة")}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="sticky top-0 z-20 -mx-6 flex snap-x gap-2 overflow-x-auto border-b bg-card px-4 py-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
            {(isEngineer ? (["request"] as WorkPlanTab[]) : (["management"] as WorkPlanTab[])).map(
              (tab) => (
                <Button
                  key={tab}
                  type="button"
                  variant={activeWorkPlanTab === tab ? "default" : "ghost"}
                  size="sm"
                  className="min-h-11 shrink-0 snap-start gap-2 rounded-full"
                  onClick={() => setActiveWorkPlanTab(tab)}
                >
                  {tab === "request" && ui("طلب خطة")}
                  {tab === "management" && ui("تعيين الكوادر")}
                  <Badge
                    variant={activeWorkPlanTab === tab ? "secondary" : "outline"}
                    className="min-w-6 justify-center px-1.5"
                  >
                    {workPlanTabCounts[tab]}
                  </Badge>
                </Button>
              ),
            )}
          </div>
          {workPlansQuery.error && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >{ui("تعذر تحميل خطط الأعمال:")}{" "}
              {(workPlansQuery.error as any).message ?? ui("تحقق من الاتصال بقاعدة البيانات")}
            </div>
          )}
          {workPlansQuery.isLoading && activeWorkPlanTab !== "request" && (
            <div className="space-y-2" aria-label={ui("جارٍ تحميل الخطط")}>
              {[0, 1].map((item) => (
                <div key={item} className="h-20 animate-pulse rounded-xl border bg-muted/40" />
              ))}
            </div>
          )}

          {activeWorkPlanTab === "request" && ctrLimits.isError && (
            <p role="alert" className="text-destructive">{ui("تعذر تحميل معيار CTR لهذا الموقع والتاريخ.")}</p>
          )}
          {activeWorkPlanTab === "request" && exceedsCtr && (
            <section className="space-y-3 rounded-lg border border-destructive/40 p-4">
              <p role="status" className="text-sm font-medium text-destructive">
                {ui("الطلب يتجاوز كمية CTR. اذكر السبب ليتمكن قسم التخطيط من مراجعته.")}
              </p>
              <ul className="list-inside list-disc text-sm text-destructive">
                {overrunSpecialties.map(item => (
                  <li key={item.specialty}>{item.specialty} · {ui("أعلى من خطة CTR")} · {item.quantity} / {ctrLimits.data?.get(item.specialty.trim())}</li>
                ))}
              </ul>
              <div className="flex flex-col gap-2">
                <Label htmlFor="ctr-overrun-reason">{ui("سبب تجاوز CTR (إلزامي)")}</Label>
                <Textarea id="ctr-overrun-reason" required maxLength={1000} value={ctrOverrunReason}
                  onChange={event => setCtrOverrunReason(event.target.value)} />
              </div>
            </section>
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
                    const overrun = item.quantity > (ctrLimits.data?.get(item.specialty.trim()) ?? Infinity);
                    return (
                      <div
                        key={item.specialty}
                        className={`rounded-xl border p-3 transition-colors ${overrun ? "border-destructive/50" : chosen ? "border-primary/50 bg-primary/5" : "bg-card"}`}
                      >
                        <div className="flex min-h-11 items-center justify-between gap-2">
                          <span className={`font-semibold leading-snug ${overrun ? "text-destructive" : ""}`}>{item.specialty}</span>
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
                      (exceedsCtr && !ctrOverrunReason.trim()) ||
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

          {activeWorkPlanTab === "request" && (
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h2 className="font-semibold">{ui("طلباتي المرسلة")}</h2>
              {workPlansQuery.isLoading ? <p role="status">{ui("جارٍ تحميل الطلبات…")}</p> : !workPlansQuery.isError && (
                workPlans.length ? <ul className="divide-y">
                  {workPlans.map(plan => (
                    <li key={plan.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>{plan.site_name} · <bdi>{plan.request_date}</bdi></span>
                      <Badge variant="outline">{ui(planStatusLabel[plan.status])}</Badge>
                    </li>
                  ))}
                </ul> : <p className="text-sm text-muted-foreground">{ui("لا توجد طلبات مرسلة.")}</p>
              )}
            </section>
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
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 text-destructive"
                          disabled={deleteWorkPlan.isPending}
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
                      <div className="space-y-3">
                        {(plan.specialties ?? []).map((item) => {
                          const names =
                            plan.assigned_staff.find((group) => group.specialty === item.specialty)
                              ?.names ?? [];
                          const required = Number(item.quantity) || 0;
                          const complete = names.length >= required;
                          const inputKey = `${plan.id}::${item.specialty}`;

                          return (
                            <div
                              key={`${plan.id}-${item.specialty}`}
                              className="rounded-xl border bg-background p-3"
                            >
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <div className="font-bold">{item.specialty}</div>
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

                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                                <div>
                                  <Label>{ui("أسماء الكوادر لهذا التخصص")}</Label>
                                  <Input
                                    ref={(element) => {
                                      if (element) staffInputRefs.current.set(inputKey, element);
                                      else staffInputRefs.current.delete(inputKey);
                                    }}
                                    value={managementAssignments[plan.id]?.[item.specialty] ?? ""}
                                    onChange={(event) =>
                                      setManagementAssignments((current) => ({
                                        ...current,
                                        [plan.id]: {
                                          ...(current[plan.id] ?? {}),
                                          [item.specialty]: event.target.value,
                                        },
                                      }))
                                    }
                                    onKeyDown={(event) => {
                                      if (event.key === "Enter") {
                                        event.preventDefault();
                                        addManagementAssignment(
                                          plan.id,
                                          item.specialty,
                                          managementAssignments[plan.id]?.[item.specialty] ?? "",
                                        );
                                      }
                                    }}
                                    placeholder={ui("اكتب اسمًا، أو افصل الأسماء بفاصلة / سطر جديد")}
                                    className="min-h-11"
                                  />
                                </div>

                                <div className="flex items-end">
                                  <Button
                                    className="min-h-11 w-full sm:w-auto"
                                    type="button"
                                    onClick={() =>
                                      addManagementAssignment(
                                        plan.id,
                                        item.specialty,
                                        managementAssignments[plan.id]?.[item.specialty] ?? "",
                                      )
                                    }
                                  >
                                    <Plus className="ml-2 h-4 w-4" />{ui(" إضافة هذا الشخص")}</Button>
                                </div>
                              </div>

                              {names.length > 0 ? (
                                <div className="mt-3 space-y-2">
                                  <StaffNameChips
                                    names={names}
                                    onRemove={(name) =>
                                      removeManagementName(plan.id, item.specialty, name)
                                    }
                                  />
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
                          <ResponsivePlanAction
                            label={ui("تأكيد توزيع الكوادر")}
                            onAction={() =>
                              updatePlanStatus.mutate({
                                id: plan.id,
                                status: "management_review",
                                managementNotes: managementNote[plan.id] ?? "",
                              })
                            }
                          />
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
            <div className="space-y-3">
              <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/20 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-emerald-950 dark:text-emerald-100">{ui("تصدير الخطط النهائية")}</p>
                  <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">{ui("يتم إنشاء نافذة PDF تحتوي الخطط فقط، مع مقاس A4 وفاصل مستقل لكل خطة.")}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0 bg-background"
                  onClick={exportAllPlansPdf}
                >
                  <Printer className="ml-2 h-4 w-4" />{ui(" تصدير جميع الخطط")}</Button>
              </div>
              {planFilters}
              {visibleManagementReviewPlans.length === 0 && visibleFinalPlans.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                  {managementReviewPlans.length || finalPlans.length
                    ? ui("لا توجد نتائج مطابقة للبحث والتاريخ.")
                    : ui("لا توجد خطط في مرحلة التحضير أو الإغلاق النهائي بعد إدراج الكوادر.")}
                </div>
              ) : (
                visibleManagementReviewPlans.map((plan) => (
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
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge>{planStatusLabel[plan.status]}</Badge>
                        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                      </div>
                    </summary>
                    <div className="space-y-3 border-t p-4">
                      <div className="flex flex-wrap gap-2">
                        {(plan.specialties ?? []).map((item) => (
                          <Badge
                            key={`${plan.id}-final-${item.specialty}`}
                            style={{
                              backgroundColor: `${item.color}22`,
                              color: item.color,
                              borderColor: item.color,
                            }}
                          >
                            {item.specialty} ({item.quantity})
                          </Badge>
                        ))}
                      </div>

                      {(plan.assigned_staff ?? []).some((group) => group.names.length > 0) && (
                        <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
                          <div className="font-semibold">{ui("الكوادر المخصصة")}</div>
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

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <Input
                          value={finalPlanTitle[plan.id] ?? ""}
                          onChange={(e) =>
                            setFinalPlanTitle((current) => ({
                              ...current,
                              [plan.id]: e.target.value,
                            }))
                          }
                          placeholder={ui("عنوان الخطة النهائية")}
                        />
                        <Input
                          value={finalPlanNotes[plan.id] ?? ""}
                          onChange={(e) =>
                            setFinalPlanNotes((current) => ({
                              ...current,
                              [plan.id]: e.target.value,
                            }))
                          }
                          placeholder={ui("ملاحظات الخطة النهائية")}
                        />
                      </div>

                      <ResponsivePlanAction
                        label={ui("تأكيد الخطة النهائية ليوم")}
                        onAction={() =>
                          finalizePlan.mutate({
                            id: plan.id,
                            finalTitle:
                              finalPlanTitle[plan.id] ?? `الخطة النهائية - ${plan.site_name}`,
                            finalNotes: finalPlanNotes[plan.id] ?? "",
                          })
                        }
                      />
                    </div>
                  </details>
                ))
              )}

              {visibleFinalPlans.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-bold">{ui("الخطة النهائية المعتمدة")}</h3>
                  {visibleFinalPlans.map((plan) =>
                    (() => {
                      const rows = getFinalSpecialtyRows(plan);
                      const specialties = plan.final_plan?.specialties ?? plan.specialties ?? [];
                      const requiredTotal = specialties.reduce(
                        (sum, item) => sum + Number(item.quantity || 0),
                        0,
                      );
                      const assignedTotal = plan.assigned_staff.reduce(
                        (sum, group) => sum + group.names.length,
                        0,
                      );
                      const ctrCode = sites.find((site) => site.id === plan.site_id)?.ctr_code;

                      return (
                        <section
                          key={plan.id}
                          dir={direction()}
                          className="planning-final-print overflow-hidden rounded-xl border bg-card shadow-sm"
                        >
                          <header className="flex flex-col gap-4 bg-emerald-50 p-4 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                            <div className="min-w-0">
                              <div className="mb-2 flex flex-wrap items-center gap-2">
                                <Badge
                                  variant="outline"
                                  className="border-emerald-700/30 bg-background/70 font-mono text-emerald-900 dark:text-emerald-100"
                                >
                                  {ctrCode || plan.site_name}
                                </Badge>
                                <span className="text-sm">{plan.request_date}</span>
                                <Badge className="bg-emerald-700 text-white">
                                  {planStatusLabel[plan.status]}
                                </Badge>
                              </div>
                              <h4 className="truncate text-xl font-bold">
                                {plan.final_plan?.title ?? (ui("الخطة النهائية - ") + (plan.site_name))}
                              </h4>
                              <p className="mt-1 text-sm opacity-80">{plan.site_name}</p>
                              <div className="mt-2 flex flex-wrap gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
                                <Badge variant="outline">{ui("منشئ الخطة: ")}{planCreatorLabel(plan)}
                                </Badge>
                                <Badge variant="outline">{ui("طالب الخطة: ")}{plan.applicant_name || ui("غير محدد")}
                                </Badge>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="rounded-lg bg-white/70 px-3 py-2 text-sm dark:bg-black/20">
                                <span className="opacity-75">{ui("إجمالي المطلوب")}</span>
                                <strong className="mr-2 text-lg">{requiredTotal}</strong>
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                className="planning-final-controls min-h-11 shrink-0 bg-background"
                                onClick={() => exportPlanPdf(plan)}
                              >
                                <Printer className="ml-2 h-4 w-4" />{ui(" تصدير PDF")}</Button>
                            </div>
                          </header>

                          <div className="space-y-4 p-4 sm:p-5">
                            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/20">
                              <span className="font-semibold">{ui("ملاحظات المهندس:")}</span>{" "}
                              {plan.engineer_notes || plan.final_plan?.notes || ui("لا توجد ملاحظات")}
                            </div>
                            <div className="planning-final-controls flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <h5 className="font-bold">{ui("التخصصات والكوادر المخصصة")}</h5>
                                <p className="text-sm text-muted-foreground">
                                  {rows.length}{ui(" تخصص ظاهر")}</p>
                              </div>
                              <div className="relative w-full sm:max-w-xs">
                                <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                  className="min-h-11 pr-9"
                                  value={finalStaffSearch}
                                  onChange={(event) => setFinalStaffSearch(event.target.value)}
                                  placeholder={ui("ابحث عن تخصص أو اسم...")}
                                  aria-label={ui("بحث في الخطة النهائية")}
                                />
                              </div>
                            </div>

                            {!rows.length ? (
                              <div className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
                                {specialties.length
                                  ? ui("لا توجد تخصصات مطابقة للبحث.")
                                  : ui("لا توجد تخصصات في الخطة النهائية.")}
                              </div>
                            ) : (
                              <>
                                <div className="planning-final-desktop hidden max-h-[70vh] overflow-auto rounded-lg border md:block">
                                  <table className="planning-final-table w-full min-w-[700px] text-right text-sm">
                                    <thead className="sticky top-0 z-10 bg-muted text-foreground">
                                      <tr>
                                        <th className="px-4 py-3">{ui("التخصص")}</th>
                                        <th className="w-44 px-4 py-3">{ui("العدد المطلوب")}</th>
                                        <th className="px-4 py-3">{ui("الأسماء المضافة")}</th>
                                        <th className="px-4 py-3">{ui("ملاحظات التخصص")}</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {rows.map(({ item, names }, index) => {
                                        const required = Number(item.quantity) || 0;
                                        const missing = Math.max(0, required - names.length);
                                        const complete = missing === 0;
                                        const progress =
                                          required > 0
                                            ? Math.min(100, (names.length / required) * 100)
                                            : 100;
                                        return (
                                          <tr
                                            key={`${plan.id}-${item.specialty}`}
                                            className={`${missing ? "bg-amber-50 dark:bg-amber-950/25" : "bg-background"} ${index % 2 ? "planning-final-stripe" : ""}`}
                                          >
                                            <td className="px-4 py-4">
                                              <Badge
                                                variant="outline"
                                                className="min-w-32 justify-center px-3 py-1.5 text-sm"
                                              >
                                                {item.specialty}
                                              </Badge>
                                            </td>
                                            <td className="px-4 py-4">
                                              <div className="font-bold">{required}</div>
                                              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                                                <div
                                                  className={`h-full rounded-full ${complete ? "bg-emerald-600" : "bg-amber-500"}`}
                                                  style={{ width: `${progress}%` }}
                                                />
                                              </div>
                                              <div
                                                className={`mt-1 text-xs font-medium ${complete ? "text-emerald-700 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300"}`}
                                              >
                                                {complete
                                                  ? (ui("✓ مكتمل · ") + (names.length) + "/" + (required))
                                                  : (ui("ينقص ") + (missing) + " · " + (names.length) + "/" + (required))}
                                              </div>
                                            </td>
                                            <td className="px-4 py-4">
                                              <ColoredNameChips
                                                color={item.color || "#0f766e"}
                                                names={names}
                                              />
                                            </td>
                                            <td className="max-w-xs px-4 py-4 text-xs text-muted-foreground">
                                              {item.notes || "—"}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>

                                <div className="planning-final-mobile space-y-3 md:hidden">
                                  {rows.map(({ item, names }) => {
                                    const required = Number(item.quantity) || 0;
                                    const missing = Math.max(0, required - names.length);
                                    const complete = missing === 0;
                                    const progress =
                                      required > 0
                                        ? Math.min(100, (names.length / required) * 100)
                                        : 100;
                                    return (
                                      <article
                                        key={`${plan.id}-mobile-${item.specialty}`}
                                        className={`rounded-lg border p-3 ${missing ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/25" : "bg-card"}`}
                                      >
                                        <div className="flex items-center justify-between gap-3">
                                          <Badge
                                            variant="outline"
                                            className="max-w-[70%] truncate px-3 py-1.5"
                                          >
                                            {item.specialty}
                                          </Badge>
                                          <div className="text-sm">
                                            <span className="text-muted-foreground">{ui("مطلوب")}</span>{" "}
                                            <strong className="text-lg">{required}</strong>
                                          </div>
                                        </div>
                                        <div className="mt-3">
                                          <ColoredNameChips
                                            color={item.color || "#0f766e"}
                                            names={names}
                                          />
                                        </div>
                                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                                          <div
                                            className={`h-full rounded-full ${complete ? "bg-emerald-600" : "bg-amber-500"}`}
                                            style={{ width: `${progress}%` }}
                                          />
                                        </div>
                                        <div
                                          className={`mt-1 text-xs font-medium ${complete ? "text-emerald-700 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300"}`}
                                        >
                                          {complete
                                            ? (ui("✓ مكتمل · ") + (names.length) + "/" + (required))
                                            : (ui("ينقص ") + (missing) + " · " + (names.length) + "/" + (required))}
                                        </div>
                                      </article>
                                    );
                                  })}
                                </div>
                              </>
                            )}

                            <div className="rounded-lg border bg-muted/30 p-3 text-sm whitespace-pre-line">
                              <span className="font-semibold">{ui("ملاحظات الخطة: ")}</span>
                              {plan.final_plan?.notes ?? plan.management_notes ?? ui("لا توجد ملاحظات")}
                            </div>
                            <div className="sr-only">{ui("إجمالي الأسماء المضافة: ")}{assignedTotal}</div>
                          </div>
                        </section>
                      );
                    })(),
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">{ui("لإدارة بيانات المواقع والتكاليف وإداريي المواقع، استخدم قسم «المواقع» المستقل من القائمة الجانبية.")}</p>
    </div>
  );
}
