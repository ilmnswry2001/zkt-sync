import { OutsidePlan } from "@/components/OutsidePlan";
import { DailyInventoryBoard } from "@/components/DailyInventoryBoard";
import { useAuth } from "@/hooks/use-auth";
import { direction, displayLocale, ui } from "@/lib/ui-language";
import { useProjectExecution } from "@/lib/use-project-execution";
import { MetricCard, type MetricTone } from "@/components/MetricCard";
import { formatErrorMessage } from "@/lib/error-message";
import { clearBiometricApproval } from "@/lib/project-execution-costs";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useState } from "react";
import { seedReport } from "@/lib/site-report-defaults";
import { getDailyReport } from "@/lib/attendance.functions";
import { ShutdownReport } from "@/components/ShutdownReport";
import { COMPANY_TIME_ZONE, todayInBaghdad } from "@/lib/date-time";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffNameChips } from "@/components/StaffNameChips";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ShieldCheck,
  Loader2,
  ClipboardList,
  ClipboardCheck,
  AlertTriangle,
  FileDown,
  FileText,
  HardHat,
  Pencil,
  Save,
  Trash2,
  Truck,
  UsersRound,
  Smartphone,
} from "lucide-react";
import { DailyPage } from "@/components/OperationsSheet";
import { DocumentPrintPreview } from "@/components/DocumentPrintPreview";
import { toast } from "sonner";
import { readLocalCatalog, type CatalogItem, type CatalogKind } from "@/lib/report-catalog";
import { normalizeStaffAssignments } from "@/lib/planning-staff";
import { DailyWorkshopInventory } from "@/components/DailyWorkshopInventory";
import { getDefaultWage } from "@/lib/wage-defaults";
import { PlanBiometricMatch, type BiometricMatchResults } from "@/components/PlanBiometricMatch";

export const Route = createFileRoute("/_authenticated/attendance")({
  validateSearch: (search: Record<string,unknown>): {workshop?:string;site?:string;date?:string;publish?:boolean;exception?:"returned"|"missing"|"incomplete"} => ({
    exception: search.exception === "returned" || search.exception === "missing" || search.exception === "incomplete" ? search.exception : undefined,
    workshop: typeof search.workshop==="string" ? search.workshop : undefined,
    site: typeof search.site==="string" ? search.site : undefined,
    date: typeof search.date === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(search.date) ? search.date : undefined,
    publish: search.publish === true ? true : undefined,
  }),
  head: () => ({ meta: [
    { title: ui("التقارير اليومية") },
    { name: "description", content: ui("متابعة التقارير اليومية ومطابقة كادر الخطط بالبصمات والمواقع.") },
    { property: "og:title", content: ui("التقارير اليومية") },
    { property: "og:description", content: ui("متابعة التقارير اليومية ومطابقة كادر الخطط بالبصمات والمواقع.") },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AttendancePage,
});

type ReportType = "workers" | "equipment";
type Site = { id: string; name: string; ctr_code?: string | null };
type ReportLine = {
  id: string;
  catalog_item_id: string | null;
  kind: CatalogKind;
  item_name: string;
  total_count: number;
  working_count: number;
  idle_count: number;
  site_count: number | null;
  workshop_count: number | null;
  workforce_notes: string | null;
  legacy_unsplit?: boolean;
  had_split?: boolean;
};
type SiteReport = {
  id: string;
  site_id: string;
  report_date: string;
  plan_id?:string|null;
  plan_version?:string|null;
  notes: string | null;
  updated_at: string;
  lines: ReportLine[];
};
type PublishSummaryItem = {
  kind: "worker_specialty" | "equipment_type";
  specialty: string;
  quantity: number;
  reported: number;
  working: number;
  idle: number;
  missing: number;
  color: string;
  excessAssignments: ExcessAssignment[];
};
type ExcessAssignment = {
  id: string;
  employee_id: string | null;
  employee_name_snapshot: string;
  employee_no_snapshot: string;
  role_label: string | null;
  alreadyDeducted?: boolean;
};
type DailyCrewAssignment = ExcessAssignment & { site_id: string | null; attended: boolean };
type ResponsibleEmployee = { id: string; full_name: string; employee_no: string };
type AttendanceRow = {
  employee_no: string;
  full_name: string;
  active?: boolean;
  department?: string | null;
  check_in: string | null;
  check_out: string | null;
  hours: number;
  overtime_hours?: number;
  event_details?: { verify_time: string; type: "in" | "out" | "break_out" | "break_in" | "overtime_in" | "overtime_out" | null }[];
  devices?: number | string | null;
  mobile_self?: boolean;
  sources?: string[];
  suspicious?: boolean;
  suspicious_reason?: string | null;
  selfie_url?: string | null;
  late?: boolean;
  status: string;
};
const today = todayInBaghdad();

function AttendancePage() {
  const search=Route.useSearch();
  const [activeTab, setActiveTab] = useState<"attendance" | "sites" | "publish" | "inventory">(search.workshop ? "inventory" : search.publish ? "publish" : "sites");
  const [reportDate, setDate] = useState(() => search.date ?? todayInBaghdad());
  const [publishDate, setPublishDate] = useState(() => search.date ?? todayInBaghdad());
  const date = activeTab === "publish" ? publishDate : reportDate;
  const { user, roles, isHR } = useAuth();
  const canPublishBiometrics = isHR || roles.some(role => role === "supervisor" || role === "data_entry");
  const [publishSite, setPublishSite] = useState(search.publish ? search.site ?? "" : "");
  const [reportSite, setSiteId] = useState(search.site ?? "");
  const siteId = activeTab === "publish" ? publishSite : reportSite;
  const matching = activeTab === "publish" && !!publishSite && !!date;
  const execution = useProjectExecution(date, matching);
  useEffect(() => {
    if (!search.publish) return;
    setActiveTab("publish");
    setPublishSite(search.site ?? "");
    if (search.date) setPublishDate(search.date);
  }, [search.date, search.publish, search.site]);
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<ReportLine[]>([]);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [selectedOverage, setSelectedOverage] = useState<PublishSummaryItem | null>(null);
  const [responsibleSearch, setResponsibleSearch] = useState("");
  const [responsibleEmployeeId, setResponsibleEmployeeId] = useState("");
  const [savingDeduction, setSavingDeduction] = useState(false);
  const [matchState, setMatchState] = useState<{ key: string; results: BiometricMatchResults } | null>(null);
  const [approvingBiometric, setApprovingBiometric] = useState(false);
  const queryClient = useQueryClient();
  const fn = useServerFn(getDailyReport);
  const responsibleEmployeesQuery = useQuery<ResponsibleEmployee[]>({
    queryKey: ["daily-excess-deduction-responsibles", user?.id],
    queryFn: async () => {
      const rows: ResponsibleEmployee[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("employees")
          .select("id, full_name, employee_no")
          .eq("status", "active")
          .order("full_name")
          .range(from, from + 999);
        if (error) throw error;
        rows.push(...((data ?? []) as ResponsibleEmployee[]));
        if (!data || data.length < 1000) return rows;
      }
    },
    enabled: matching && isHR && !!selectedOverage,
  });
  const deductionPermissionQuery = useQuery({
    queryKey: ["daily-excess-deduction-permission", user?.id],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return false;
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", auth.user.id);
      if (error) throw error;
      return (data ?? []).some((row) => row.role === "admin" || row.role === "hr");
    },
    enabled: matching && isHR,
  });
  const deductionWagesQuery = useQuery({
    queryKey: ["daily-excess-deduction-wages", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wage_rates")
        .select("title, daily_rate, monthly_rate");
      if (error) throw error;
      return data ?? [];
    },
    enabled: matching && isHR && deductionPermissionQuery.data === true,
  });
  const sitesQuery = useQuery({
    queryKey: ["sites"],
    enabled: activeTab === "sites",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sites")
        .select("id, name, ctr_code")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Site[];
    },
  });
  const catalogQuery = useQuery({
    queryKey: ["report-catalogs", "all"],
    enabled: activeTab === "sites",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("report_catalog_items")
        .select("id, kind, name, sort_order, is_archived")
        .order("kind")
        .order("sort_order")
        .order("name");
      if (error || !data?.length) return { items: readLocalCatalog(), usingFallback: true };
      return { items: (data ?? []) as CatalogItem[], usingFallback: false };
    },
  });
  const reportsQuery = useQuery({
    queryKey: ["site-daily-reports", user?.id, matching ? publishSite : null, matching ? date : null],
    enabled: activeTab === "sites" || matching,
    queryFn: async () => {
      const request = supabase
        .from("site_daily_reports")
        .select("id, site_id, report_date, notes, updated_at")
        .order("report_date", { ascending: false });
      const { data: reports, error } = await (matching ? request.eq("site_id", publishSite).eq("report_date", date) : request);
      if (error) throw error;
      const ids = (reports ?? []).map((report) => report.id);
      if (!ids.length) return [] as SiteReport[];
      const { data: lines, error: linesError } = await supabase
        .from("site_daily_report_lines")
        .select(
          "id, report_id, catalog_item_id, kind, item_name, total_count, working_count, idle_count, site_count, workshop_count, workforce_notes",
        )
        .in("report_id", ids)
        .overrideTypes<(ReportLine & { report_id: string })[], { merge: false }>();
      if (linesError) throw linesError;
      return (reports ?? []).map((report) => ({
        ...report,
        lines: ((lines ?? []) as (ReportLine & { report_id: string })[]).filter(
          (line) => line.report_id === report.id,
        ),
      })) as SiteReport[];
    },
  });
  const sites = useMemo(() => sitesQuery.data ?? [], [sitesQuery.data]);
  const catalogs = useMemo(() => catalogQuery.data?.items ?? [], [catalogQuery.data]);
  const usingCatalogFallback = catalogQuery.data?.usingFallback ?? false;
  const reports = reportsQuery.data ?? [];
  const activeWorkers = useMemo(
    () => catalogs.filter((item) => item.kind === "worker_specialty" && !item.is_archived),
    [catalogs],
  );
  const activeEquipment = useMemo(
    () => catalogs.filter((item) => item.kind === "equipment_type" && !item.is_archived),
    [catalogs],
  );
  const selectedSite = sites.find((site) => site.id === siteId);
  const existingReport = reports.find(
    (report) => report.site_id === siteId && report.report_date === date,
  );
  const finalizedPlanQuery = useQuery({
    queryKey: ["site-finalized-plan-follow-up", siteId, date],
    queryFn: async () => {
      if (!siteId) return null;
      const { data, error } = await supabase
        .from("site_work_plans")
        .select("*")
        .eq("site_id", siteId)
        .eq("status", "finalized")
        .eq("request_date", date)
        .order("request_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1);
      if (error) throw error;
      const row = data?.[0];
      if (!row) return null;
      return {
        id: row.id,
        site_id: row.site_id,
        site_name: row.site_name,
        request_date: row.request_date,
        assigned_staff: normalizeStaffAssignments(row.assigned_staff),
        final_plan: row.final_plan ?? null,
        specialtySummary: Array.isArray((row.final_plan as any)?.specialties)
          ? (row.final_plan as any).specialties
          : Array.isArray(row.specialties)
            ? row.specialties
            : [],
      };
    },
    enabled: matching,
  });
  const matchKey = JSON.stringify([siteId, date, finalizedPlanQuery.data?.id, finalizedPlanQuery.data?.assigned_staff]);
  const biometricMatch = useMemo<BiometricMatchResults | null>(() => {
    if (execution.isError) return null;
    if (!execution.isSuccess) return matchState?.key === matchKey ? matchState.results : null;
    const people = (execution.data ?? []).filter((p) => p.site_id === siteId && !p.conflicting);
    const presentBySpecialty = new Map<string, number>();
    for (const person of people)
      presentBySpecialty.set(person.specialty, (presentBySpecialty.get(person.specialty) ?? 0) + 1);
    return {
      presentIds: new Set(people.map((p) => p.employee_id)),
      presentBySpecialty,
      totalPresent: people.length,
      totalPlanned:
        finalizedPlanQuery.data?.assigned_staff.reduce((s, g) => s + g.employees.length, 0) ?? 0,
    };
  }, [execution.data, execution.isSuccess, execution.isError, matchState, matchKey, siteId, finalizedPlanQuery.data]);
  const onMatchChange = useCallback((results: BiometricMatchResults | null) => {
    setMatchState(results ? { key: matchKey, results } : null);
  }, [matchKey]);
  const approveBiometric = async () => {
    if (approvingBiometric || !canPublishBiometrics) return;
    const plan = finalizedPlanQuery.data;
    if (!siteId || !date || !plan || plan.site_id !== siteId || plan.request_date !== date) {
      toast.error(ui("اعتمد خطة نهائية سارية للموقع والتاريخ المحددين أولاً"));
      return;
    }
    if (!execution.isSuccess || !biometricMatch) {
      toast.error(ui("أكمل تحميل نتائج مطابقة البصمة قبل اعتماد التقرير"));
      return;
    }
    setApprovingBiometric(true);
    try {
      const { error } = await supabase.rpc("approve_site_report_from_biometrics", {
        p_plan_id: plan.id, p_report_date: date,
      });
      if (error?.message.includes("No effective finalized plan")) {
        throw new Error("لا توجد خطة نهائية سارية لهذا التاريخ. راجع اعتماد الخطة وتاريخها.");
      }
      if (error?.code === "42501" || error?.message.includes("Not authorized")) {
        throw new Error("لا تملك صلاحية اعتماد التقرير الميداني لهذا الموقع.");
      }
      if (error) throw error;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["site-daily-reports"] }),
        queryClient.invalidateQueries({ queryKey: ["daily-inventory"] }),
        queryClient.invalidateQueries({ queryKey: ["projects-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["plan-biometric-match"] }),
        queryClient.invalidateQueries({ queryKey: ["project-execution", date] }),
      ]);
      toast.success(ui("تم اعتماد التقرير الميداني وتحديث تكاليف الموقع بنجاح"));
    } catch (error) {
      toast.error(ui(formatErrorMessage(error, "تعذر اعتماد التقرير من البصمة")));
    } finally { setApprovingBiometric(false); }
  };
  const dailyCrewQuery = useQuery<DailyCrewAssignment[]>({
    queryKey: ["daily-crew-assignments", date, siteId],
    queryFn: async () => {
      const { data: reports, error } = await supabase
        .from("daily_workshop_reports")
        .select("id")
        .eq("report_date", date);
      if (error) throw error;
      const ids = (reports ?? []).map((report) => report.id);
      if (!ids.length) return [];
      const { data, error: linesError } = await (supabase as any)
        .from("daily_workshop_report_lines")
        .select("id, site_id, role_label, attended, employee_id, employee_name_snapshot, employee_no_snapshot")
        .in("report_id", ids)
        .eq("attended", true)
        .eq("site_id", siteId)
        .order("employee_name_snapshot")
        .order("id");
      // Keep the overage order identical to the database validation order.
      if (linesError) throw linesError;
      return (data ?? []) as DailyCrewAssignment[];
    },
    enabled: matching,
  });
  const deductionSourcesQuery = useQuery<string[]>({
    queryKey: ["daily-excess-deduction-sources", date, dailyCrewQuery.data?.map((line) => line.id)],
    queryFn: async () => {
      const ids = (dailyCrewQuery.data ?? []).map((line) => line.id);
      if (!ids.length) return [];
      const { data, error } = await (supabase as any)
        .from("employee_penalties")
        .select("source_report_line_id")
        .in("source_report_line_id", ids);
      if (error) throw error;
      return (data ?? []).map((row: { source_report_line_id: string }) => row.source_report_line_id);
    },
    enabled: matching && deductionPermissionQuery.data === true && (dailyCrewQuery.data?.length ?? 0) > 0,
  });

  const buildRows = useCallback(
    (report?: SiteReport) => {
      const source = [...activeWorkers, ...activeEquipment];
      const existingLines = report?.lines ?? [];
      const result = source.map((item) => {
        const line = existingLines.find(
          (entry) =>
            entry.catalog_item_id === item.id ||
            (entry.kind === item.kind && entry.item_name === item.name),
        );
        return {
          id: line?.id ?? `${item.kind}-${item.id}`,
          catalog_item_id: usingCatalogFallback ? line?.catalog_item_id ?? null : item.id,
          kind: item.kind,
          item_name: line?.item_name ?? item.name,
          total_count: line?.total_count ?? 0,
          working_count: line?.working_count ?? 0,
          idle_count: line?.idle_count ?? 0,
          site_count: line?.site_count ?? null,
          workshop_count: line?.workshop_count ?? null,
          workforce_notes: line?.workforce_notes ?? null,
          legacy_unsplit: Boolean(line && line.site_count === null),
          had_split: line?.site_count != null,
        };
      });
      existingLines
        .filter(
          (line) =>
            !result.some(
              (entry) =>
                entry.id === line.id ||
                (entry.kind === line.kind && entry.item_name === line.item_name),
            ),
        )
        .forEach((line) =>
          result.push({ ...line, legacy_unsplit: line.site_count === null, had_split: line.site_count !== null }),
        );
      return result;
    },
    [activeEquipment, activeWorkers, usingCatalogFallback],
  );
  // Visiting the publication board must not discard unsaved counts for the same report.
  const [period,setPeriod] = useState<"morning"|"evening"|"closing">("closing");
  const [shift,setShift] = useState("");
  const observing = activeTab === "sites" && period !== "closing";
  const shiftList = useQuery({
    queryKey:["report-shifts",user?.id],enabled:observing,
    queryFn:async()=>{
      const {data,error}=await supabase.from("shifts").select("id,name,start_time,end_time").order("start_time");
      if(error) throw error;
      return data;
    }
  });
  const shiftLabel = shiftList.data?.find(s=>s.id===shift)?.name;
  const observationKey = ["shift-observations",user?.id,reportSite,reportDate,shift,period];
  const observation = useQuery({
    queryKey:observationKey,enabled:observing && !!shiftLabel && !!reportSite && !!reportDate,
    refetchOnWindowFocus:false,retry:false,
    queryFn:async()=>{
      const {data,error}=await supabase.from("site_shift_observations" as never).select("id,site_id,report_date,notes,lines,updated_at,plan_id,plan_version")
        .eq("site_id",reportSite).eq("report_date",reportDate).eq("shift_id",shift).eq("period",period).maybeSingle();
      if(error) throw error;
      if(!data) return null;
      const result=data as unknown as SiteReport;
      return {...result,lines:result.lines.map((l,i)=>({...l,id:result.id+"-"+i}))};
    }
  });
  const [compareKey,setCompareKey]=useState("");
  const closingKey=reportSite+":"+reportDate;
  const compareOpen=activeTab==="sites" && !observing && !!reportSite && compareKey===closingKey;
  const shiftReview=useQuery({
    queryKey:["shift-observations",user?.id,reportSite,reportDate,"review"],enabled:compareOpen,retry:false,
    queryFn:async()=>{
      const {data,error}=await supabase.from("site_shift_observations" as never)
        .select("id,period,shift_id,shifts(name),lines,updated_at").eq("site_id",reportSite).eq("report_date",reportDate).order("updated_at").limit(51);
      if(error) throw error;
      return data as unknown as {id:string;period:string;shift_id:string;shifts:{name:string}|null;lines:ReportLine[];updated_at:string}[];
    }
  });
  const formReport=observing ? observation.data ?? undefined : existingReport;

  const formKey = [period,shift,user?.id, reportSite, reportDate, formReport?.id, formReport?.updated_at].join(":");
  const [draft, setDraft] = useState<{ key: string; plan?:{id:string;updated_at:string};copied?:string; counts: Map<string, number>; unmatched: string[]; hasPlan: boolean; failed: boolean }>();
  const contextLabel=observing ? (period==="morning"?"صباحي أولي":"مسائي للوردية")+" · "+shiftLabel+((formReport ? formReport.plan_id : draft?.plan?.id)?" · "+(formReport ? formReport.plan_id : draft?.plan?.id)?.slice(0,8):"") : "إقفال الموقع · المساء";
  const scopeReady=!observing || (!!shiftLabel && observation.isSuccess);
  const ready = scopeReady && !!reportSite && !!reportDate && draft?.key === formKey && reportsQuery.isSuccess;
  const defaultPlan = useQuery({
    queryKey: ["site-report-defaults", user?.id, reportSite, reportDate,observing?shift:null],
    enabled: scopeReady && activeTab === "sites" && !!reportSite && !!reportDate && reportsQuery.isSuccess && !formReport && !ready,
    retry: 1,
    queryFn: async () => {
      if(observing){
        const {data,error}=await supabase.from("site_work_plans")
          .select("id,updated_at,specialties,final_plan,request_notes,published_plan_shifts!inner(shift_id)")
          .eq("site_id",reportSite).eq("request_date",reportDate).eq("status","finalized")
          .eq("published_plan_shifts.shift_id",shift).limit(2);
        if(error) throw error;
        if(data.length>1) throw new Error("تعدد خطط الوردية");
        return data[0]??null;
      }
      const { data, error } = await supabase.from("site_work_plans")
        .select("id,updated_at,specialties, final_plan, request_notes")
        .eq("site_id", reportSite).eq("request_date", reportDate).eq("status", "finalized")
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    if (!scopeReady || activeTab !== "sites" || !reportSite || !reportDate || ready || !catalogQuery.isSuccess ||
        !reportsQuery.isSuccess || reportsQuery.isFetching ||
        (!formReport && (defaultPlan.isPending || defaultPlan.isFetching))) return;
    const failed = !formReport && defaultPlan.isError;
    const { rows: initial, ...info } = seedReport(buildRows(formReport), failed ? null : defaultPlan.data, !!formReport);
    setRows(initial);
    setDraft({ key: formKey, failed, plan:defaultPlan.data??undefined, ...info });
    setNotes(formReport?.notes ?? "");
    setEditingReportId(formReport?.id ?? null);
  }, [scopeReady,observing,activeTab, reportSite, reportDate, ready, catalogQuery.isSuccess, reportsQuery.isSuccess,
    reportsQuery.isFetching, formReport, defaultPlan.isPending, defaultPlan.isFetching,
    defaultPlan.isError, defaultPlan.data, buildRows, formKey]);
  useEffect(() => {
    if (activeTab === "sites" && !siteId && sites[0]) setSiteId(sites[0].id);
  }, [activeTab, sites, siteId]);

  const updateCount = (
    id: string,
    field: "total_count" | "working_count" | "idle_count",
    value: string,
  ) => {
    const count = Number(value);
    if (!Number.isInteger(count) || count < 0 || count > 2147483647) return;
    setRows((current) => current.map((row) => {
      if (row.id !== id) return row;
      if (field === "total_count") {
        const working = Math.min(row.working_count, count);
        return { ...row, total_count: count, working_count: working, idle_count: Math.min(row.idle_count, count - working) };
      }
      if (field === "working_count") {
        const working = Math.min(count, row.total_count);
        return { ...row, working_count: working, idle_count: Math.min(row.idle_count, row.total_count - working) };
      }
      return { ...row, idle_count: Math.min(count, row.total_count - row.working_count) };
    }));
  };
  const [savingReport, setSavingReport] = useState(false);
  const updateWorkerCount = (id: string, field: "site_count" | "workshop_count", value: string) => {
    const count = value === "" ? null : Number(value);
    if (count !== null && (!Number.isInteger(count) || count < 0 || count > 2147483647)) return;
    setRows(current => current.map(row => row.id === id ? { ...row, [field]: count } : row));
  };
  const workerTotal = (row: ReportLine) =>
    row.site_count !== null && row.workshop_count !== null ? row.site_count + row.workshop_count
      : row.site_count === null && row.workshop_count === null && row.legacy_unsplit ? row.total_count : null;

  const saveReport = async () => {
    if (!ready || savingReport) return;
    if (!siteId) return toast.error(ui("اختر الموقع أولاً"));
    const incomplete = rows.find(row => row.kind === "worker_specialty" && (
      (row.site_count === null) !== (row.workshop_count === null) ||
      (row.site_count === null && !row.legacy_unsplit && (row.had_split || !!row.workforce_notes?.trim()))
    ));
    if (incomplete) return toast.error(ui("أدخل عددي الموقع والورشة للتخصص: ") + incomplete.item_name);
    const lines = rows.flatMap(row => {
      const total = row.kind === "worker_specialty" ? workerTotal(row) : row.total_count;
      if (total === null) return [];
      return [{
        catalog_item_id: row.catalog_item_id, kind: row.kind, item_name: row.item_name,
        total_count: total, working_count: row.working_count, idle_count: row.idle_count,
        site_count: row.site_count, workshop_count: row.workshop_count, workforce_notes: row.workforce_notes,
      }];
    });
    setSavingReport(true);
    try {
      if(observing){
        if(!shiftLabel || !observation.isSuccess || !lines.length) throw new Error("راجع الوردية والبنود");
        const payload={notes:clearBiometricApproval(notes)||null,lines};
        const table=supabase.from("site_shift_observations" as never);
        const write=formReport
          ? table.update(payload as never).eq("id",formReport.id).eq("updated_at",formReport.updated_at)
          : table.insert({...payload,plan_id:draft?.plan?.id??null,plan_version:draft?.plan?.updated_at??null,site_id:siteId,report_date:date,shift_id:shift,period} as never);
        const {error}=await write.select("id").single();
        if(error) throw new Error(error.code==="23505"||error.code==="PGRST116"?"تغيّر الكشف، أعد تحميله قبل الحفظ":error.message);
        await queryClient.invalidateQueries({queryKey:observationKey.slice(0,4)});
        toast.success(ui("حُفظ كشف الوردية دون تغيير الكلفة"));
        return;
      }
      const { data, error } = await supabase.rpc("save_site_daily_inventory" as never, {
        p_site: siteId, p_date: date, p_notes: clearBiometricApproval(notes) || null,
        p_expected_updated_at: formReport?.updated_at ?? null, p_lines: lines,
      } as never);
      if (error) throw error;
      setEditingReportId(data as unknown as string);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["site-daily-reports"] }),
        queryClient.invalidateQueries({ queryKey: ["daily-inventory"] }),
        queryClient.invalidateQueries({ queryKey: ["projects-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["project-ctr-comparison", siteId, date] }),
      ]);
      toast.success(ui("تم حفظ التقرير بنجاح"));
    } catch (error) {
      toast.error(ui(formatErrorMessage(error, "تعذر حفظ التقرير")));
    } finally {
      setSavingReport(false);
    }
  };
  const editReport = (report: SiteReport) => {
    setPeriod("closing");
    setSiteId(report.site_id);
    setDate(report.report_date);
    setNotes(report.notes ?? "");
    setRows(buildRows(report));
    setEditingReportId(report.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const deleteReport = async (report: SiteReport) => {
    const reportSite = sites.find((site) => site.id === report.site_id);
    if (
      !window.confirm(
        (ui("هل أنت متأكد من حذف تقرير ") + (reportSite?.name ?? "الموقع") + ui(" بتاريخ ") + (report.report_date) + ui("؟ سيتم حذف جميع بنوده.")),
      )
    )
      return;
    const { error } = await supabase.from("site_daily_reports").delete().eq("id", report.id);
    if (error) return toast.error(ui(formatErrorMessage(error)));
    await queryClient.invalidateQueries({ queryKey: ["site-daily-reports"] });
    await queryClient.invalidateQueries({ queryKey: ["daily-inventory"] });
    if (editingReportId === report.id) {
      setEditingReportId(null);
      setDraft(undefined);
      setNotes("");
    }
    toast.success(ui("تم حذف التقرير وبنوده"));
  };
  const [preview, setPreview] = useState<Parameters<typeof DailyPage>[0]["data"] | null>(null);
  const exportDailyPdf = (report: SiteReport | null = null) => {
    const reportSite = report ? sites.find((site) => site.id === report.site_id) : selectedSite;
    const reportDate = report?.report_date ?? date;
    const reportNotes = report ? report.notes : notes;
    const sourceRows = report?.lines ?? rows;
    const workers = sourceRows.filter(row => row.kind === "worker_specialty" &&
      (report || workerTotal(row) !== null || row.site_count !== null || row.workshop_count !== null || row.workforce_notes?.trim()));
    const equipment = sourceRows.filter((row) => row.kind === "equipment_type");
    setPreview({
      stage: !report || report===formReport ? contextLabel : undefined, saved: !!report, site_name: reportSite?.name ?? "—", ctr_code: reportSite?.ctr_code ?? "",
      day: reportDate, notes: reportNotes,
      items: workers.map(row => ({
        specialty: row.item_name, on_site: row.site_count, workshop: row.workshop_count,
        actual: report ? row.total_count : workerTotal(row), note: row.workforce_notes,
      })),
      equipment: equipment.map(row => ({
        name: row.item_name, total: row.total_count, working: row.working_count, idle: row.idle_count,
      })),
    });
  };
  const [ordinary, setOrdinary] = useState(false);
  const attendance = useQuery({
    queryKey: ["daily", date],
    queryFn: () => fn({ data: { date } }),
    enabled: activeTab === "attendance" && ordinary,
  });

  const publishSummary = useMemo<PublishSummaryItem[]>(() => {
    const finalizedPlan = finalizedPlanQuery.data;
    if (!finalizedPlan) return [];
    const requiredItems = Array.isArray(finalizedPlan.specialtySummary)
      ? finalizedPlan.specialtySummary
      : [];
    const reportLines = existingReport?.lines ?? [];
    const normalizeSpecialty = (value: string) => value.trim().toLocaleLowerCase("ar").replace(/[\u064B-\u065F\u0670\u0640]/g, "");
    const assignedBySpecialty = new Map<string, ExcessAssignment[]>();
    (dailyCrewQuery.data ?? [])
      .filter((line) => line.site_id === siteId)
      .forEach((line) => {
        const key = normalizeSpecialty(line.role_label || "بدون صفة");
        assignedBySpecialty.set(key, [...(assignedBySpecialty.get(key) ?? []), line]);
      });
    const totalsByName = new Map<string, number>();
    reportLines.forEach((line) => {
      const key = line.item_name.trim();
      totalsByName.set(key, (totalsByName.get(key) ?? 0) + Number(line.total_count || 0));
    });
    const summary = requiredItems.map((item: any) => {
      const requestedCount = Number(item.quantity ?? 0);
      const specialty = item.specialty?.trim() ?? item.name?.trim() ?? "";
      const assignments = assignedBySpecialty.get(normalizeSpecialty(specialty)) ?? [];
      const reportedCount = biometricMatch ? biometricMatch.presentBySpecialty.get(specialty) ?? 0 : existingReport?.notes?.includes("تم الاعتماد آلياً من مطابقة البصمة") ? totalsByName.get(specialty) ?? 0 : assignments.length > 0
        ? assignments.length
        : totalsByName.get(specialty) ?? 0;
      return {
        kind: "worker_specialty" as "worker_specialty" | "equipment_type",
        specialty: item.specialty ?? item.name ?? "غير محدد",
        quantity: requestedCount,
        reported: reportedCount,
        working: 0,
        idle: 0,
        missing: Math.max(0, requestedCount - reportedCount),
        color: item.color ?? "#ef4444",
        excessAssignments: !biometricMatch && assignments.length > 0
          ? assignments.slice(requestedCount).map((assignment) => ({
              ...assignment,
              alreadyDeducted: (deductionSourcesQuery.data ?? []).includes(assignment.id),
            }))
          : [],
      };
    });
    if (biometricMatch) {
      for (const [specialty, count] of biometricMatch.presentBySpecialty) {
        if (!summary.some((item: PublishSummaryItem) => item.specialty.trim() === specialty)) {
          summary.push({ kind: "worker_specialty", specialty, quantity: 0, reported: count, working: count, idle: 0, missing: 0, color: "", excessAssignments: [] });
        }
      }
    }
    if (!biometricMatch && !existingReport?.notes?.includes("تم الاعتماد آلياً من مطابقة البصمة") && assignedBySpecialty.size > 0) {
      const known = new Set(requiredItems.map((item: any) => normalizeSpecialty(item.specialty?.trim() ?? item.name?.trim() ?? "")));
      for (const [specialtyKey, assignments] of assignedBySpecialty) {
        if (!known.has(specialtyKey)) {
          summary.push({
            kind: "worker_specialty",
            specialty: assignments[0]?.role_label?.trim() || "بدون صفة",
            quantity: 0,
            reported: assignments.length,
            working: 0,
            idle: 0,
            missing: 0,
            color: "#d97706",
            excessAssignments: assignments.map((assignment) => ({
              ...assignment,
              alreadyDeducted: (deductionSourcesQuery.data ?? []).includes(assignment.id),
            })),
          });
        }
      }
    }
    const plannedEquipment = new Map<string, { name: string; quantity: number }>();
    requiredItems
      .filter((item: any) => item.heavy_equipment && (item.equipment_name || "").trim())
      .forEach((item: any) => {
        const name = String(item.equipment_name).trim();
        const key = normalizeSpecialty(name);
        const current = plannedEquipment.get(key);
        plannedEquipment.set(key, {
          name,
          quantity: (current?.quantity ?? 0) + Math.max(1, Number(item.equipment_quantity) || 1),
        });
      });
    const equipmentLines = reportLines.filter((line) => line.kind === "equipment_type");
    const equipmentKeys = new Set<string>();
    for (const [key, planned] of plannedEquipment) {
      equipmentKeys.add(key);
      const matching = equipmentLines.filter((line) => normalizeSpecialty(line.item_name) === key);
      const reported = matching.reduce((sum, line) => sum + Number(line.total_count || 0), 0);
      summary.push({
        kind: "equipment_type",
        specialty: planned.name,
        quantity: planned.quantity,
        reported,
        working: matching.reduce((sum, line) => sum + Number(line.working_count || 0), 0),
        idle: matching.reduce((sum, line) => sum + Number(line.idle_count || 0), 0),
        missing: Math.max(0, planned.quantity - reported),
        color: "#0ea5e9",
        excessAssignments: [],
      });
    }
    for (const line of equipmentLines) {
      const key = normalizeSpecialty(line.item_name);
      if (equipmentKeys.has(key)) continue;
      equipmentKeys.add(key);
      summary.push({
        kind: "equipment_type",
        specialty: line.item_name,
        quantity: 0,
        reported: Number(line.total_count || 0),
        working: Number(line.working_count || 0),
        idle: Number(line.idle_count || 0),
        missing: 0,
        color: "#d97706",
        excessAssignments: [],
      });
    }
    return summary;
  }, [dailyCrewQuery.data, deductionSourcesQuery.data, existingReport, finalizedPlanQuery.data, siteId, biometricMatch]);
  const wageByTitle = useMemo(
    () => new Map((deductionWagesQuery.data ?? []).map((wage) => [wage.title.trim().toLocaleLowerCase("ar"), wage])),
    [deductionWagesQuery.data],
  );
  const excessCost = (assignment: ExcessAssignment) => {
    const wage = wageByTitle.get((assignment.role_label?.trim() || "").toLocaleLowerCase("ar"));
    return Number(wage?.daily_rate) > 0
      ? Number(wage?.daily_rate)
      : Number(wage?.monthly_rate) > 0
        ? Math.round((Number(wage?.monthly_rate) / 26) * 100) / 100
        : null;
  };
  const matchingResponsibleEmployees = (responsibleEmployeesQuery.data ?? []).filter((employee) =>
    `${employee.full_name} ${employee.employee_no}`.toLocaleLowerCase("ar").includes(responsibleSearch.trim().toLocaleLowerCase("ar")),
  );
  const selectedResponsible = responsibleEmployeesQuery.data?.find((employee) => employee.id === responsibleEmployeeId);
  const saveExcessDeduction = async () => {
    if (!selectedOverage || !responsibleEmployeeId) return toast.error(ui("اختر الموظف المسؤول أولاً"));
    const pendingExcess = selectedOverage.excessAssignments.filter((assignment) => !assignment.alreadyDeducted);
    if (!pendingExcess.length) return toast.error(ui("سبق تسجيل الاستقطاع لجميع الأسماء الزائدة"));
    if (pendingExcess.some((assignment) => excessCost(assignment) === null)) {
      return toast.error(ui("أضف الأجر اليومي أو الشهري لهذا التخصص في إعدادات الأجور أولاً"));
    }
    setSavingDeduction(true);
    try {
      const { data, error } = await (supabase as any).rpc("record_daily_excess_staff_deductions", {
        _report_line_ids: pendingExcess.map((assignment) => assignment.id),
        _accountable_employee_id: responsibleEmployeeId,
      });
      if (error) throw error;
      toast.success(`تم تسجيل استقطاع إجمالي ${Number(data).toLocaleString(displayLocale())} د.ع على ${selectedResponsible?.full_name}`);
      setSelectedOverage(null);
      setResponsibleEmployeeId("");
      await queryClient.invalidateQueries({ queryKey: ["payroll"] });
      await queryClient.invalidateQueries({ queryKey: ["daily-excess-deduction-sources", date] });
    } catch (error) {
      toast.error(ui(formatErrorMessage(error, "تعذر تسجيل استقطاع الزيادة")));
    } finally {
      setSavingDeduction(false);
    }
  };
  const attendanceRows = (attendance.data?.rows ?? []) as AttendanceRow[];
  const fmtTime = (value: string | null) =>
    value
      ? new Date(value).toLocaleTimeString(displayLocale(), {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: COMPANY_TIME_ZONE,
        })
      : "—";
  const renderRows = (kind: CatalogKind) =>
    rows
      .filter((row) => row.kind === kind)
      .map((row) => (
        <TableRow
          key={row.id}
          className={
            row.catalog_item_id &&
            catalogs.find((item) => item.id === row.catalog_item_id)?.is_archived
              ? "bg-muted/40"
              : ""
          }
        >
          <TableCell className="font-medium">
            {row.item_name}
            {draft?.counts.has(row.id) && <Badge variant="outline" className="ms-2 border-primary/30 bg-primary/5 text-primary">{ui("الخطة")} · {draft.counts.get(row.id)}</Badge>}
            {row.catalog_item_id &&
              catalogs.find((item) => item.id === row.catalog_item_id)?.is_archived && (
                <Badge variant="secondary" className="mr-2">{ui("قديم مؤرشف")}</Badge>
              )}
          </TableCell>
          {kind === "worker_specialty" ? <>
            {(["site_count", "workshop_count"] as const).map((field) => (
              <TableCell key={field}>
                <Input type="number" min={0} step={1} max={2147483647} inputMode="numeric" className="min-w-20"
                  aria-label={(field === "site_count" ? ui("عدد الموقع ") : ui("عدد الورشة ")) + row.item_name}
                  value={row[field] ?? ""} onChange={event => updateWorkerCount(row.id, field, event.target.value)} />
              </TableCell>
            ))}
            <TableCell className="font-semibold tabular-nums">
              {workerTotal(row) ?? "—"}
              {row.legacy_unsplit && row.site_count === null && row.workshop_count === null &&
                <span className="block text-xs font-normal text-muted-foreground">{ui("قديم غير مفصّل")}</span>}
            </TableCell>
            <TableCell>
              <Input className="min-w-36" maxLength={500} value={row.workforce_notes ?? ""}
                aria-label={ui("ملاحظات ") + row.item_name}
                onChange={event => setRows(current => current.map(item => item.id === row.id ? { ...item, workforce_notes: event.target.value } : item))} />
            </TableCell>
          </> : <TableCell>
            <Input
              aria-label={(ui("عدد ") + (row.item_name))}
              type="number"
              min="0"
              value={row.total_count || ""}
              onChange={(e) => updateCount(row.id, "total_count", e.target.value)}
            />
          </TableCell>}
          {kind === "equipment_type" && (
            <>
              <TableCell>
                <Input
                  aria-label={(ui("الآليات العاملة من ") + (row.item_name))}
                  type="number"
                  min="0"
                  max={row.total_count}
                  value={row.working_count || ""}
                  onChange={(e) => updateCount(row.id, "working_count", e.target.value)}
                />
              </TableCell>
              <TableCell>
                <Input
                  aria-label={(ui("الآليات المتوقفة من ") + (row.item_name))}
                  type="number"
                  min="0"
                  max={row.total_count}
                  value={row.idle_count || ""}
                  onChange={(e) => updateCount(row.id, "idle_count", e.target.value)}
                />
              </TableCell>
            </>
          )}
        </TableRow>
      ));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{ui("التقارير اليومية")}</h1>
        <p className="text-muted-foreground mt-1">{ui("تقارير الحضور وأعمال المواقع حسب التاريخ")}</p>
      </div>
      {usingCatalogFallback && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div>
            <b>{ui("قائمة التخصصات جاهزة:")}</b>{ui(" يتم عرض التخصصات المحفوظة محلياً مؤقتاً إلى أن تتم مزامنة جداول التقارير مع قاعدة البيانات.")}</div>
        </div>
      )}
      {catalogQuery.error && (
        <p className="text-destructive">{ui("تعذر تحميل التخصصات: ")}{catalogQuery.error.message}</p>
      )}
      {reportsQuery.error && (
        <p className="text-destructive">{ui("تعذر تحميل التقارير المحفوظة: ")}{reportsQuery.error.message}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 max-sm:[&_button]:p-2.5 max-sm:[&_button]:text-sm max-sm:[&_button>div]:gap-1.5 max-sm:[&_button_.text-xs]:hidden sm:gap-3 xl:grid-cols-4">
        <button
          onClick={() => setActiveTab("sites")}
          className={`rounded-xl border p-4 text-right transition ${activeTab === "sites" ? "border-primary bg-accent shadow-sm" : "bg-card hover:bg-muted/50"}`}
        >
          <div className="flex items-center gap-3">
            <ClipboardList className="w-5 h-5 text-primary" />
            <div>
              <div className="font-semibold">{ui("تقرير المواقع")}</div>
              <div className="text-xs text-muted-foreground">{ui("العاملون والآليات")}</div>
            </div>
          </div>
        </button>
        <button
          onClick={() => { setPublishSite(""); setActiveTab("publish"); }}
          className={`rounded-xl border p-4 text-right transition ${activeTab === "publish" ? "border-primary bg-accent shadow-sm" : "bg-card hover:bg-muted/50"}`}
        >
          <div className="flex items-center gap-3">
            <FileText className="w-5 h-5 text-primary" />
            <div>
              <div className="font-semibold">{ui("متابعة النشر")}</div>
              <div className="text-xs text-muted-foreground">{ui("تقارير المشاريع وحالة المراجعة")}</div>
            </div>
          </div>
        </button>
        <button
          onClick={() => setActiveTab("inventory")}
          className={`rounded-xl border p-4 text-right transition ${activeTab === "inventory" ? "border-primary bg-accent shadow-sm" : "bg-card hover:bg-muted/50"}`}
        >
          <div className="flex items-center gap-3">
            <ClipboardCheck className="w-5 h-5 text-primary" />
            <div>
              <div className="font-semibold">{ui("الجرد اليومي")}</div>
              <div className="text-xs text-muted-foreground">{ui("حضور كوادر الورش")}</div>
            </div>
          </div>
        </button>
        <button
          onClick={() => { setActiveTab("attendance"); setOrdinary(false); }}
          className={`rounded-xl border p-4 text-right transition ${activeTab === "attendance" ? "border-primary bg-accent shadow-sm" : "bg-card hover:bg-muted/50"}`}
        >
          <div className="flex items-center gap-3">
            <UsersRound className="w-5 h-5 text-primary" />
            <div>
              <div className="font-semibold">{ui("تقرير الشداون")}</div>
              <div className="text-xs text-muted-foreground">{ui("المحطة الخامسة · الورديات الممتدة")}</div>
            </div>
          </div>
        </button>
      </div>
      {activeTab === "inventory" ? (
        <DailyWorkshopInventory initialWorkshopId={search.workshop} />
      ) : activeTab === "publish" && !publishSite ? (
        <DailyInventoryBoard initialState={search.exception} date={date} onDate={setPublishDate} onMatch={setPublishSite} />
      ) : activeTab === "publish" ? (
        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" />{ui("متابعة النشر")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {isHR && siteId && date && <OutsidePlan key={siteId+date} site={siteId} date={date} uid={user?.id??""} plan={finalizedPlanQuery.data?.id}/> }
            {dailyCrewQuery.error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{ui("تعذر تحميل إسنادات كادر اليوم: ")}{ui(formatErrorMessage(dailyCrewQuery.error))}
              </p>
            )}
            <Button variant="outline" onClick={() => setPublishSite("")}>{ui("العودة إلى كل المشاريع")}</Button>
            {!siteId || !date ? (
              <p>{ui("اختر الموقع والتاريخ")}</p>
            ) : finalizedPlanQuery.error || reportsQuery.error ? (
              <p role="alert" className="text-destructive">{ui("تعذّر تحميل المقارنة. أعد المحاولة.")}</p>
            ) : finalizedPlanQuery.isLoading || reportsQuery.isLoading ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">{ui("جارٍ تحميل الخطة النهائية...")}</div>
            ) : !finalizedPlanQuery.data ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">{ui("الخطة غير متاحة للتحقق")}</div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="rounded-xl border bg-muted/50 p-3 text-foreground">
                    <div className="text-xs text-muted-foreground">{ui("الموقع")}</div>
                    <div className="mt-1 font-bold">{finalizedPlanQuery.data.site_name}</div>
                  </div>
                  <div className="rounded-xl border bg-muted/50 p-3 text-foreground">
                    <div className="text-xs text-muted-foreground">{ui("تاريخ الخطة")}</div>
                    <div className="mt-1 font-bold">{finalizedPlanQuery.data.request_date}</div>
                  </div>
                  <div className="rounded-xl border bg-muted/50 p-3 text-foreground">
                    <div className="text-xs text-muted-foreground">{ui("الكوادر المطلوبة · فرد")}</div>
                    <div className="mt-1 font-bold">
                      {publishSummary.filter(item=>item.kind==="worker_specialty").reduce((sum, item) => sum + item.quantity, 0)}
                    </div>
                  </div>
                  <div className="rounded-xl border bg-muted/50 p-3 text-foreground">
                    <div className="text-xs text-muted-foreground">{ui("الكوادر المرصودة · فرد")}</div>
                    <div className="mt-1 font-bold">
                      {publishSummary.filter(item=>item.kind==="worker_specialty").reduce((sum, item) => sum + item.reported, 0)}
                    </div>
                  </div>
                </div>

                {execution.isError && <p role="alert" className="text-sm text-destructive">{ui("تعذر قراءة سجل التنفيذ الموحد. تحقق من تطبيق SQL التكامل قبل الاعتماد.")}</p>}
                <PlanBiometricMatch
                  key={matchKey}
                  onMatchChange={onMatchChange}
                  planDate={date}
                  assignments={finalizedPlanQuery.data.assigned_staff}
                  siteId={siteId}
                  autoLoad
                />

                {(() => {
                  const comparisonWorkers = publishSummary.filter((item) => item.kind === "worker_specialty");
                  const req = comparisonWorkers.reduce((s, i) => s + i.quantity, 0);
                  const rep = comparisonWorkers.reduce(
                    (s, i) => s + Math.min(i.reported, i.quantity),
                    0,
                  );
                  const extra = comparisonWorkers.reduce(
                    (s, i) => s + Math.max(0, i.reported - i.quantity),
                    0,
                  );
                  const dailyRate = (name: string) => {
                    const wage = wageByTitle.get(name.trim().toLocaleLowerCase("ar"));
                    return Number(wage?.daily_rate) > 0 ? Number(wage?.daily_rate) : Number(wage?.monthly_rate) > 0 ? Number(wage?.monthly_rate) / 26 : getDefaultWage(name).daily_rate;
                  };
                  const plannedCost = comparisonWorkers.reduce((s, i) => s + i.quantity * dailyRate(i.specialty), 0);
                  const actualCost = comparisonWorkers.reduce((s, i) => s + i.reported * dailyRate(i.specialty), 0);
                  const variance = plannedCost - actualCost;
                  const money = (value: number) => `${value.toLocaleString(displayLocale(), { maximumFractionDigits: 0 })} ${ui("د.ع")}`;
                  const pct = req ? Math.round((rep / req) * 100) : 0;
                  return (
                    <div className="rounded-2xl border bg-card p-4 shadow-sm">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-bold">{ui("مقارنة الخطة النهائية وتقرير الموقع")}</h3>
                          <p className="text-xs text-muted-foreground">
                            {existingReport
                              ? (ui("تقرير يوم ") + (date))
                              : (ui("لا يوجد تقرير مرفوع ليوم ") + (date))}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-16 w-16 items-center justify-center rounded-full text-sm font-bold"
                            style={{
                              background: `conic-gradient(var(--primary) ${pct * 3.6}deg, var(--muted) 0deg)`,
                            }}
                          >
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-card">
                              {pct}%
                            </span>
                          </div>
                          <div className="text-xs space-y-1">
                            <div>{ui("نسبة الالتزام بالخطة")}</div>
                            {extra > 0 && (
                              <div className="text-primary font-semibold">{ui("زيادة: ")}{extra}</div>
                            )}
                            <Badge
                              variant={
                                publishSummary.some((i) => i.missing > 0)
                                  ? "destructive"
                                  : extra > 0
                                    ? "secondary"
                                  : "default"
                              }
                              className={extra > 0 && !publishSummary.some((i) => i.missing > 0) ? "bg-amber-500 text-white hover:bg-amber-500" : ""}
                            >
                              {publishSummary.some((i) => i.missing > 0)
                                ? ui("يوجد نقص")
                                : extra > 0
                                  ? ui("يوجد تجاوز للعدد")
                                  : ui("مكتمل")}
                            </Badge>
                          </div>
                        </div>
                      </div>
                      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
                        {[
                          ["الكادر المطلوب", req],
                          [biometricMatch ? "الحاضر بالبصمة" : "الحضور المبلغ", comparisonWorkers.reduce((s, i) => s + i.reported, 0)],
                          ["النقص", comparisonWorkers.reduce((s, i) => s + i.missing, 0)],
                          ["الالتزام بالخطة", `${pct}%`],
                          ...(isHR && deductionWagesQuery.isSuccess ? [["تقدير كلفة البصمة والتكليفات", money(actualCost)]] : []),
                        ].map(([label, value], index) => <MetricCard key={label} title={String(label)} value={value} tone={(["info", "success", "destructive", "primary", "warning"] as MetricTone[])[index]} />)}
                      </div>
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/30 p-4">
                        {isHR && deductionWagesQuery.isSuccess && <div className="space-y-1 text-sm">
                          <p>{ui("التكلفة المخططة: ")}<b>{money(plannedCost)}</b></p>
                          <p className={variance > 0 ? "text-success" : variance < 0 ? "text-destructive" : "text-muted-foreground"}>{variance > 0 ? ui("وفر") : variance < 0 ? ui("زيادة") : ui("تطابق الميزانية")}: {money(Math.abs(variance))}</p>
                          <p className="text-xs text-muted-foreground">{ui("أجور يومية حسب التخصص؛ عند غياب الأجر يستخدم الأجر الافتراضي. الحضور والتكلفة يشملان الأفراد المسندين للموقع في سجل البصمة الموحد، بما فيهم تكليفات الورش.")}</p>
                        </div>}
                        {canPublishBiometrics && <Button onClick={approveBiometric} disabled={!execution.isSuccess || !biometricMatch || approvingBiometric || (isHR && (deductionWagesQuery.isPending || deductionWagesQuery.isError))}>
                          {approvingBiometric ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="ml-2 h-4 w-4" />}
                          {approvingBiometric ? ui("جارٍ اعتماد التقرير...") : ui("اعتماد التقرير الميداني من البصمة")}
                        </Button>}
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {publishSummary.map((item) => {
                          const p = item.quantity
                            ? Math.min(100, Math.round((item.reported / item.quantity) * 100))
                            : 100;
                          const over = item.reported - item.quantity;
                          return (
                            <div
                              key={`${item.specialty}-${item.quantity}`}
                              className="rounded-xl border p-3"
                            >
                              <div className="mb-2 flex items-center justify-between">
                                <span className="font-medium">{item.specialty}</span>
                                <Badge variant="outline" className="mr-auto ml-2">
                                  {item.kind === "equipment_type" ? ui("آليات") : ui("كادر")}
                                </Badge>
                                <span
                                  className={
                                    over > 0
                                      ? "text-amber-700 dark:text-amber-300 text-sm font-bold"
                                      : item.missing > 0
                                      ? "text-destructive text-sm font-bold"
                                      : "text-success text-sm font-bold"
                                  }
                                >
                                  {item.missing > 0
                                    ? (ui("ناقص ") + (item.missing))
                                    : over > 0
                                      ? (ui("زيادة ") + (over))
                                      : ui("مطابق")}
                                </span>
                              </div>
                              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                                <div
                                  className={
                                    over > 0
                                      ? "h-full rounded-full bg-amber-500"
                                      : item.missing > 0
                                      ? "h-full rounded-full bg-destructive"
                                      : "h-full rounded-full bg-success"
                                  }
                                  style={{ width: `${p}%` }}
                                />
                              </div>
                              <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                                <span>{ui("الخطة: ")}<b className="text-foreground">{item.quantity}</b>
                                </span>
                                <span>
                                  {biometricMatch && item.kind === "worker_specialty" ? ui("بالبصمة") : ui("المرفوع")}: <b className="text-foreground">{item.reported}</b>
                                </span>
                                <span>{p}%</span>
                              </div>
                              {isHR && deductionWagesQuery.isSuccess && item.kind === "worker_specialty" && <p className="mt-2 text-xs text-muted-foreground">{ui("تكلفة البند: ")}{money(item.reported * dailyRate(item.specialty))}{ui(" · النقص: ")}{item.missing}</p>}
                              {item.kind === "equipment_type" && (
                                <div className="mt-2 flex gap-3 rounded-md bg-muted/40 px-2 py-1.5 text-xs text-muted-foreground">
                                  <span>{ui("عاملة: ")}<b className="text-foreground">{item.working}</b></span>
                                  <span>{ui("متوقفة: ")}<b className="text-foreground">{item.idle}</b></span>
                                </div>
                              )}
                              {over > 0 && item.kind === "worker_specialty" && (
                                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/50 bg-amber-500/10 p-2">
                                  <span className="text-sm font-semibold text-amber-800 dark:text-amber-200">{ui("زيادة عن الخطة: ")}{over}{ui(" · تكلفة الفرد حسب أجر التخصص")}</span>
                                  {item.excessAssignments.some((assignment) => !assignment.alreadyDeducted) && deductionPermissionQuery.data && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="border-amber-500 text-amber-800 hover:bg-amber-500/15 dark:text-amber-200"
                                      onClick={() => {
                                        setSelectedOverage(item);
                                        setResponsibleEmployeeId("");
                                        setResponsibleSearch("");
                                      }}
                                    >{ui("⚠ تحديد المسؤول عن الكلفة")}</Button>
                                  )}
                                  {item.excessAssignments.some((assignment) => !assignment.alreadyDeducted) && !deductionPermissionQuery.data && (
                                    <span className="text-xs text-muted-foreground">{ui("تسجيل الاستقطاع متاح للموارد البشرية والإدارة")}</span>
                                  )}
                                  {item.excessAssignments.length > 0 && item.excessAssignments.every((assignment) => assignment.alreadyDeducted) && (
                                    <Badge variant="outline" className="border-emerald-600 text-emerald-700 dark:text-emerald-300">{ui("تم تسجيل استقطاع هذه الزيادة")}</Badge>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
                {(() => {
                  const staffGroups = (finalizedPlanQuery.data.assigned_staff ?? []).filter(
                    (group) => group.names.length > 0,
                  );
                  const staffCount = staffGroups.reduce(
                    (total, group) => total + group.names.length,
                    0,
                  );
                  return (
                    <section className="overflow-hidden rounded-2xl border bg-gradient-to-l from-emerald-50/70 via-background to-teal-50/60 shadow-sm dark:from-emerald-950/20 dark:via-card dark:to-teal-950/20">
                      <div className="flex flex-col gap-3 border-b px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                            <UsersRound className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="font-bold">{ui("الكادر المعتمد في الخطة النهائية")}</h3>
                            <p className="mt-0.5 text-sm text-muted-foreground">{ui("توزيع الأسماء حسب الاختصاص")}</p>
                          </div>
                        </div>
                        <Badge
                          variant="secondary"
                          className="w-fit gap-1.5 rounded-full px-3 py-1.5 text-sm"
                        >
                          <UsersRound className="h-4 w-4" />
                          {staffCount.toLocaleString(displayLocale())}{ui(" فرد")}</Badge>
                      </div>
                      {staffGroups.length ? (
                        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3 sm:p-5">
                          {staffGroups.map((group) => (
                            <article
                              key={group.specialty}
                              className="min-w-0 rounded-xl border bg-card p-4 shadow-sm"
                            >
                              <div className="mb-3 flex items-start justify-between gap-3">
                                <h4 className="font-semibold leading-6">{group.specialty}</h4>
                                <Badge variant="outline" className="shrink-0 rounded-full">
                                  {group.names.length.toLocaleString(displayLocale())}{ui(" أفراد")}</Badge>
                              </div>
                              <StaffNameChips names={group.names} />
                            </article>
                          ))}
                        </div>
                      ) : (
                        <div className="m-4 flex flex-col items-center justify-center rounded-xl border border-dashed bg-card/70 px-4 py-8 text-center sm:m-5">
                          <UsersRound className="mb-2 h-8 w-8 text-muted-foreground/60" />
                          <p className="font-medium">{ui("لا يوجد كادر مضاف إلى الخطة النهائية")}</p>
                          <p className="mt-1 text-sm text-muted-foreground">{ui("ستظهر الأسماء هنا عند اعتماد توزيع الموظفين.")}</p>
                        </div>
                      )}
                    </section>
                  );
                })()}
              </div>
            )}
          </CardContent>
        </Card>
      ) : activeTab === "sites" ? (
        <>
          <Card className="border-primary/20">
            <CardHeader>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-primary" />
                  {preview && <DocumentPrintPreview title={ui("تقرير الموقع اليومي")} count={1} onClose={() => setPreview(null)}>
                    <DailyPage data={preview} />
                  </DocumentPrintPreview>}
                  {editingReportId ? ui("تعديل تقرير الموقع") : ui("إدخال تقرير موقع")}
                </CardTitle>
                {formReport && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => exportDailyPdf(formReport)}
                  >
                    <FileDown className="w-4 h-4 ml-2" />{ui("معاينة المحفوظ")}</Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>{ui("الموقع")}</Label>
                  <select
                    className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
                    value={siteId}
                    onChange={(e) => setSiteId(e.target.value)}
                  >
                    <option value="">{ui("اختر الموقع")}</option>
                    {sites.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name}
                        {site.ctr_code ? ` — ${site.ctr_code}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>{ui("تاريخ التقرير")}</Label>
                  <Input
                    type="date"
                    max={today}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              </div>
              <section className="rounded-xl border bg-muted/20 p-3 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {(["morning","evening","closing"] as const).map((key,i)=>
                    <Button key={key} disabled={savingReport} aria-pressed={period===key}
                      variant={period===key?"default":"outline"} onClick={()=>{if(key!==period && window.confirm(ui("تبديل الكشف سيترك أي تعديلات غير محفوظة. متابعة؟"))) setPeriod(key)}}>
                      {ui(["صباحي · أولي","مسائي · وردية","إقفال المساء · الكلفة"][i])}
                    </Button>)}
                </div>
                {observing && <label className="block text-sm">{ui("الوردية · تاريخ بداية العمل")}
                  <select disabled={savingReport} className="mt-1 block w-full rounded-lg border bg-background p-2" value={shift} onChange={e=>{if(!shift || window.confirm(ui("تبديل الوردية سيترك التعديلات غير المحفوظة. متابعة؟"))) setShift(e.target.value)}}>
                    <option value="">{ui(shiftList.isError?"تعذر تحميل الورديات":shiftList.isPending?"تحميل…":shiftList.data?.length?"اختر الوردية":"لا توجد ورديات")}</option>
                    {shiftList.data?.map(s=><option key={s.id} value={s.id}>{s.name} · {s.start_time.slice(0,5)} – {s.end_time.slice(0,5)} {s.end_time<s.start_time?"(+1)":""}</option>)}
                  </select>
                </label>}
                <p className="text-sm text-muted-foreground">{ui(observing?"كشف مستقل للمتابعة فقط. لا يضاف إلى الكلفة أو الجرد النهائي.":"راجع عدد الأفراد الفريد للموقع طوال يوم العمل. لا تجمع الورديات عند تكرار الشخص. هذا الكشف وحده يذهب لاعتماد الكلفة.")}</p>
                {!observing && ready && <Button variant="outline" aria-expanded={compareOpen} onClick={()=>setCompareKey(compareOpen?"":closingKey)}>{compareOpen?"إخفاء الكشوف":"مراجعة كشوف الورديات"}</Button>}
                {compareOpen && ready && <div className="space-y-2">
                  {shiftReview.isError?"تعذر تحميل الكشوف":shiftReview.isPending?"تحميل الكشوف…":!shiftReview.data.length?"لا توجد كشوف وردية متاحة":shiftReview.data.length>50?"تجاوز عدد الكشوف حد المعاينة. راجع كل وردية على حدة.":shiftReview.data.map(item=>
                    <details className="rounded-lg border bg-background p-3" key={item.id}>
                      <summary className="cursor-pointer font-semibold">{item.shifts?.name??"وردية"} · {item.period==="morning"?"صباحي أولي":"مسائي"} · <bdi>{new Date(item.updated_at).toLocaleTimeString("ar-IQ",{timeZone:"Asia/Baghdad"})}</bdi></summary>
                      <table className="my-2 w-full text-sm tabular-nums"><thead><tr>{["التخصص","موقع","ورشة","الكلي"].map(h=><th className="p-1 text-start" key={h}>{h}</th>)}</tr></thead>
                      <tbody>{item.lines.filter(l=>l.kind==="worker_specialty").map((l,i)=><tr className="border-t" key={i}><td className="py-2 break-words">{l.item_name}</td><td>{l.site_count??"—"}</td><td>{l.workshop_count??"—"}</td><td>{l.total_count}</td></tr>)}</tbody></table>
                      {item.period==="evening" && !existingReport && !shiftReview.isFetching && <Button disabled={savingReport} onClick={()=>{
                        if(!confirm("استبدال بنود المسودة بكشف هذه الوردية وحده؟ راجع باقي الورديات قبل حفظ الإقفال.")) return;
                        setRows(buildRows({id:item.id,site_id:reportSite,report_date:reportDate,updated_at:item.updated_at,notes:null,lines:item.lines.map((l,i)=>({...l,id:item.id+"-"+i}))}));
                        setDraft(d=>d?{...d,counts:new Map(),hasPlan:false,failed:false,unmatched:[],copied:item.shifts?.name??"مسائية"}:d);
                      }}>نقل البنود للمراجعة</Button>}
                    </details>)}
                </div>}
              </section>
              {!ready ? <p role="status" className="text-sm text-muted-foreground">
                {!reportSite || !reportDate ? ui("اختر الموقع والتاريخ") : observing && !shiftLabel ? ui("حدد الوردية") : observation.isError || reportsQuery.isError ? ui("تعذر فتح التقرير") : ui("جارٍ تحميل التقرير وأعداد الخطة…")}
              </p> : <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  [ui("تخصصات مدخلة"), rows.filter(r => r.kind === "worker_specialty" && workerTotal(r) !== null).length],
                  [ui("بانتظار إكمال التفصيل"), rows.filter(r => r.kind === "worker_specialty" && (r.site_count === null) !== (r.workshop_count === null)).length],
                  [ui("آليات عاملة"), rows.reduce((n,r) => r.kind === "equipment_type" ? n + r.working_count : n, 0)],
                  [ui("آليات متوقفة"), rows.reduce((n,r) => r.kind === "equipment_type" ? n + r.idle_count : n, 0)],
                ].map(([label,value]) => <div key={label} className="rounded-xl border bg-muted/30 p-3">
                  <span className="text-xs text-muted-foreground">{label}</span>
                  <b className="mt-1 block text-xl tabular-nums">{value}</b>
                </div>)}
              </div>
              {!formReport && <div role="status" className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm leading-6">
                {draft.failed ? <span className="text-destructive">{ui("تعذر تحميل الخطة. أدخل الأعداد يدوياً أو أعد فتح التقرير.")}</span>
                  : draft.copied ? "نُقلت بنود وردية "+draft.copied+" · راجع الجرد قبل الحفظ" : observing && !draft.hasPlan ? ui("لا توجد خطة مطابقة متاحة. سجّل أعداد هذه الوردية فقط") : !draft.hasPlan ? ui("لا توجد خطة نهائية متاحة لهذا الموقع واليوم. أدخل الأعداد يدوياً.")
                  : <><strong>{ui("من الخطة النهائية")} · {draft.counts.size} {ui("بند")}</strong>
                    <p>{ui("وُضعت أعداد الكوادر في حقل الموقع، والورشة تبدأ بصفر. راجع الأعداد وحالة الآليات حسب التنفيذ قبل الحفظ.")}</p>
                    {draft.unmatched.length > 0 && <p className="break-words text-destructive">{ui("بنود لم تُعبّأ وتحتاج مراجعة")} · {draft.unmatched.join("، ")}</p>}
                  </>}
              </div>}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <HardHat className="w-5 h-5 text-primary" />
                  <h2 className="font-semibold">{ui("العاملون")}</h2>
                  <span className="text-xs text-muted-foreground">{ui("كل تخصص نشط يظهر تلقائياً")}</span>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{ui("التخصص")}</TableHead>
                      <TableHead>{ui("موقع")}</TableHead>
                      <TableHead>{ui("ورشة")}</TableHead>
                      <TableHead>{ui("الكلي")}</TableHead>
                      <TableHead>{ui("ملاحظات")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {renderRows("worker_specialty")}
                    {!activeWorkers.length && (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center text-muted-foreground">{ui("أضف التخصصات من إعدادات التقارير")}</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Truck className="w-5 h-5 text-primary" />
                  <h2 className="font-semibold">{ui("الآليات والمركبات")}</h2>
                  <span className="text-xs text-muted-foreground">{ui("الأعداد غير المعبأة تُحفظ كصفر")}</span>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{ui("الآلية / المركبة")}</TableHead>
                      <TableHead>{ui("العدد")}</TableHead>
                      <TableHead>{ui("عاملة")}</TableHead>
                      <TableHead>{ui("متوقفة")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {renderRows("equipment_type")}
                    {!activeEquipment.length && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground">{ui("أضف أنواع الآليات من إعدادات التقارير")}</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <div>
                <Label>{ui("ملاحظات الموقع (اختياري)")}</Label>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={ui("الأعمال المنجزة أو الملاحظات التشغيلية...")}
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 rounded-xl border bg-muted/30 p-3">
                <Button variant="outline" disabled={!ready || !selectedSite} onClick={() => exportDailyPdf()}>
                  <FileDown className="w-4 h-4 ml-2" />{ui("معاينة الإدخال الحالي")}</Button>
                <Button disabled={savingReport || reportsQuery.isError || reportsQuery.isLoading} onClick={() => void saveReport()}>
                  <Save className="w-4 h-4 ml-2" />
                  {observing ? ui("حفظ كشف الوردية") : editingReportId ? ui("حفظ التعديلات") : ui("حفظ التقرير")}
                </Button>
              </div>
              </>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{ui("التقارير المحفوظة")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{ui("الموقع")}</TableHead>
                    <TableHead>{ui("التاريخ")}</TableHead>
                    <TableHead>{ui("الملاحظات")}</TableHead>
                    <TableHead className="w-44">{ui("الإجراءات")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reports.map((report) => (
                    <TableRow key={report.id}>
                      <TableCell className="font-medium">
                        {sites.find((site) => site.id === report.site_id)?.name ?? ui("موقع غير معروف")}
                      </TableCell>
                      <TableCell>{report.report_date}</TableCell>
                      <TableCell className="max-w-xs truncate">{report.notes || "—"}</TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => editReport(report)}
                            aria-label={ui("تعديل")}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => exportDailyPdf(report)}
                            aria-label={ui("تصدير PDF")}
                          >
                            <FileDown className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => void deleteReport(report)}
                            aria-label={ui("حذف")}
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!reports.length && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">{ui("لا توجد تقارير محفوظة")}</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      ) : !ordinary ? (
        <>
          <Button variant="outline" onClick={() => setOrdinary(true)}>عرض الحضور والانصراف الاعتيادي</Button>
          {isHR ? <ShutdownReport uid={user?.id ?? ""} /> : <p>تقرير الشداون مخصص للإدارة والموارد البشرية.</p>}
        </>
      ) : (
        <>
          <Button variant="outline" onClick={() => setOrdinary(false)}>العودة إلى تقرير الشداون</Button>
          <Card>
            <CardContent className="p-4 flex items-end gap-4">
              <div>
                <Label>{ui("التاريخ")}</Label>
                <Input
                  type="date"
                  max={today}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-48"
                />
              </div>
              <div className="flex gap-3 mr-auto">
                <Badge className="bg-success">{ui("حاضر: ")}{attendanceRows.filter((row) => row.status === "present").length}
                </Badge>
                <Badge variant="destructive">{ui("غائب:")}{" "}
                  {attendanceRows.filter((row) => row.status === "absent").length}
                </Badge>
                <Badge className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">{ui("غير مكتمل: ")}{attendanceRows.filter((row) => row.status === "incomplete").length}
                </Badge>
                <Badge className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">{ui("متأخر: ")}{attendanceRows.filter((row) => row.late).length}
                </Badge>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{ui("تقرير الحضور والانصراف — ")}{date}</CardTitle>
            </CardHeader>
            <CardContent>
              {attendance.isLoading ? (
                <p className="text-muted-foreground">{ui("جارٍ التحميل...")}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{ui("الرقم")}</TableHead>
                      <TableHead>{ui("الاسم")}</TableHead>
                      <TableHead>{ui("القسم")}</TableHead>
                      <TableHead>{ui("أول دخول")}</TableHead>
                      <TableHead>{ui("آخر خروج")}</TableHead>
                      <TableHead>{ui("الساعات")}</TableHead>
                      <TableHead>{ui("إضافي")}</TableHead>
                      <TableHead>{ui("تفاصيل الحركات")}</TableHead>
                      <TableHead>{ui("أجهزة")}</TableHead>
                      <TableHead>{ui("مصدر الحركة")}</TableHead>
                      <TableHead>{ui("التحقق")}</TableHead>
                      <TableHead>{ui("الحالة")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {attendanceRows.map((row) => (
                      <TableRow key={row.employee_no}>
                        <TableCell>{row.employee_no}</TableCell>
                        <TableCell className="font-medium">{row.full_name}</TableCell>
                        <TableCell>{row.department ?? "-"}</TableCell>
                        <TableCell>{fmtTime(row.check_in)}</TableCell>
                        <TableCell>{fmtTime(row.check_out)}</TableCell>
                        <TableCell>{row.hours > 0 ? row.hours.toFixed(2) : "—"}</TableCell>
                        <TableCell>{row.overtime_hours ? ((row.overtime_hours.toFixed(2)) + ui(" س")) : "—"}</TableCell>
                        <TableCell className="min-w-52">
                          <div className="flex flex-wrap gap-1">
                            {(row.event_details ?? []).map((event, index) => {
                              const labels = { in: "دخول", out: "خروج", break_out: "استراحة خارج", break_in: "استراحة عودة", overtime_in: "إضافي دخول", overtime_out: "إضافي خروج" };
                              const label = event.type ? labels[event.type] : "حركة غير محددة";
                              return <Badge key={`${event.verify_time}-${index}`} variant="outline" className="gap-1 text-xs">{ui(label)} · {fmtTime(event.verify_time)}</Badge>;
                            })}
                            {!row.event_details?.length && "—"}
                          </div>
                        </TableCell>
                        <TableCell><span className="inline-flex items-center gap-1">{row.devices || "—"}{row.mobile_self && <Smartphone className="h-4 w-4 text-cyan-600" aria-label={ui("حضور ذاتي من الهاتف")} />}</span></TableCell>
                        <TableCell className="text-xs">{(row.sources ?? []).map((source) => source === "mobile_self" ? "الهاتف" : source === "zk_agent" || source === "zkteco_auto_agent" ? "البرنامج المحلي" : source === "manual" ? "يدوي" : "جهاز البصمة").join("، ") || "—"}</TableCell>
                        <TableCell>{row.suspicious && <div><Badge variant="destructive">{ui("مشبوه")}</Badge>{row.suspicious_reason && <p className="mt-1 max-w-40 text-xs text-destructive">{row.suspicious_reason}</p>}</div>}{row.selfie_url && <a className="mr-1 text-primary underline" href={row.selfie_url} target="_blank" rel="noreferrer">{ui("عرض الصورة")}</a>}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            <Badge
                              variant={row.status === "present" ? "default" : row.status === "incomplete" ? "outline" : "destructive"}
                              className={row.status === "present" ? "bg-success" : row.status === "incomplete" ? "border-amber-500 text-amber-700" : ""}
                            >
                              {row.status === "present" ? ui("حاضر") : row.status === "incomplete" ? ui("غير مكتمل") : ui("غائب")}
                            </Badge>
                            {row.late && <Badge className="bg-amber-500 text-white">{ui("متأخر")}</Badge>}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {!attendanceRows.length && (
                      <TableRow>
                        <TableCell colSpan={12} className="py-8 text-center text-muted-foreground">{ui("لا توجد بيانات لهذا التاريخ")}</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
      <Dialog
        open={!!selectedOverage}
        onOpenChange={(open) => {
          if (!open && !savingDeduction) setSelectedOverage(null);
        }}
      >
        <DialogContent dir={direction()} className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{ui("تسجيل تكلفة الكادر الزائد")}</DialogTitle>
          </DialogHeader>
          {selectedOverage && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{ui("سيتم تسجيل استقطاع يومي لكل اسم زائد أدناه على الموظف المسؤول الذي تختاره. يتراكم الاستقطاع في شهر العمل ويظهر مفصلاً في قصاصة الراتب. لا يمكن تسجيل السطر مرتين.")}</p>
              <div className="space-y-2 rounded-xl border border-amber-400/50 bg-amber-500/10 p-3">
                {selectedOverage.excessAssignments.map((assignment) => {
                  const cost = excessCost(assignment);
                  return (
                    <div key={assignment.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium">{assignment.employee_name_snapshot} · {assignment.employee_no_snapshot}{assignment.alreadyDeducted ? ui(" · مسجل مسبقاً") : ""}</span>
                      <span className="shrink-0">{assignment.alreadyDeducted ? ui("تم الاستقطاع") : cost === null ? ui("الأجر غير مهيأ") : `${cost.toLocaleString(displayLocale())} د.ع / يوم`}</span>
                    </div>
                  );
                })}
                <div className="border-t border-amber-500/30 pt-2 text-sm font-bold">{ui("المتبقي للتسجيل: ")}{selectedOverage.excessAssignments.filter((assignment) => !assignment.alreadyDeducted).reduce((sum, assignment) => sum + (excessCost(assignment) ?? 0), 0).toLocaleString(displayLocale())}{ui(" د.ع")}</div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="excess-responsible-search">{ui("ابحث عن الموظف المسؤول في سجل الموظفين")}</Label>
                <Input
                  id="excess-responsible-search"
                  value={responsibleSearch}
                  onChange={(event) => setResponsibleSearch(event.target.value)}
                  placeholder={ui("الاسم أو الرقم الوظيفي...")}
                />
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-1">
                  {matchingResponsibleEmployees.slice(0, 80).map((employee) => (
                    <button
                      key={employee.id}
                      type="button"
                      className={`flex min-h-10 w-full items-center justify-between rounded-md px-3 text-right text-sm hover:bg-accent ${responsibleEmployeeId === employee.id ? "bg-primary/10 font-semibold text-primary" : ""}`}
                      onClick={() => setResponsibleEmployeeId(employee.id)}
                    >
                      <span>{employee.full_name}</span>
                      <span className="text-xs text-muted-foreground">{employee.employee_no}</span>
                    </button>
                  ))}
                  {!matchingResponsibleEmployees.length && (
                    <p className="p-3 text-center text-sm text-muted-foreground">
                      {responsibleEmployeesQuery.isLoading ? ui("جارٍ تحميل الموظفين...") : ui("لا يوجد موظف مطابق")}
                    </p>
                  )}
                </div>
                {selectedResponsible && (
                  <p className="text-sm">{ui("سيُسجل الاستقطاع على: ")}<b>{selectedResponsible.full_name}</b></p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setSelectedOverage(null)} disabled={savingDeduction}>{ui("إلغاء")}</Button>
                <Button
                  type="button"
                  onClick={() => void saveExcessDeduction()}
                  disabled={savingDeduction || !responsibleEmployeeId || !selectedOverage.excessAssignments.some((assignment) => !assignment.alreadyDeducted) || selectedOverage.excessAssignments.some((assignment) => !assignment.alreadyDeducted && excessCost(assignment) === null)}
                >
                  {savingDeduction ? ui("جارٍ تسجيل الاستقطاع...") : ui("تسجيل الاستقطاع")}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
