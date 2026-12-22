import { HrPrint, usePageSelection } from "@/components/HrPrint";
import { direction, displayLocale, ui } from "@/lib/ui-language";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { useServerFn } from "@tanstack/react-start";
import { getPenaltyTotals } from "@/lib/penalty-totals.functions";
import { formatErrorMessage } from "@/lib/error-message";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Check,
  FileWarning,
  Download,
  Plus,
  Search,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { todayInBaghdad } from "@/lib/date-time";

export const Route = createFileRoute("/_authenticated/penalties")({
  head: () => ({ meta: [{ title: ui("العقوبات والتغييب") }] }),
  component: PenaltiesPage,
});

type Employee = {
  id: string;
  employee_no: string;
  full_name: string;
  position: string | null;
};
type Penalty = {
  id: string;
  employee_id: string | null;
  employee_name: string;
  penalty_type: "absence" | "deduction" | "warning";
  penalty_date: string;
  deduction_amount: number;
  notes: string | null;
  executed_at: string | null;
  executed_by: string | null;
  source_report_line_id: string | null;
};
const today = todayInBaghdad();
const monthStart = (month: string) => `${month}-01`;
const monthEnd = (month: string) => {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value, 0)).toISOString().slice(0, 10);
};
const typeLabel: Record<Penalty["penalty_type"], string> = {
  absence: "غياب",
  deduction: "استقطاع",
  warning: "إنذار",
};

function PenaltiesPage() {
  const qc = useQueryClient();
  const { isAdmin, isHR } = useAuth();
  const canManageFinancialPenalties = isAdmin || isHR;
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedEmployees, setSelectedEmployees] = useState<Employee[]>([]);
  const [employeePickerOpen, setEmployeePickerOpen] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [penaltyType, setPenaltyType] = useState<Penalty["penalty_type"]>("absence");
  const [penaltyDate, setPenaltyDate] = useState(today);

  const { term: debouncedEmployeeSearch, valid: canSearchEmployees, waiting: waitingForSearch } =
    useDirectorySearch(employeeSearch);
  const employeesQuery = useQuery({
    queryKey: ["penalty-employees", debouncedEmployeeSearch],
    enabled: open && employeePickerOpen && canSearchEmployees && !waitingForSearch,
    queryFn: async ({ signal }) => {
      let query = supabase.from("employees").select("id, employee_no, full_name, position");
      for (const term of debouncedEmployeeSearch.split(" ")) {
        query = query.or(`full_name.ilike.%${term}%,employee_no.ilike.%${term}%,position.ilike.%${term}%`);
      }
      const { data, error } = await query.order("full_name").order("id").limit(20).abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const matchingEmployees = canSearchEmployees && !waitingForSearch ? (employeesQuery.data ?? []) : [];
  const employeeSearchMessage = !canSearchEmployees
    ? "اكتب حرفين أو رقمين على الأقل للبحث."
    : waitingForSearch || employeesQuery.isFetching
      ? "جارٍ البحث عن الموظفين..."
      : employeesQuery.isError
        ? "تعذر البحث عن الموظفين."
        : "لا يوجد موظف مطابق للبحث.";
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const readTotals = useServerFn(getPenaltyTotals);
  const totals = useQuery({
    queryKey: ["employee-penalties", "totals", month],
    queryFn: () => readTotals({ data: { month } }),
  });
  const [review, setReview] = useState("all");
  const filteredQuery = () => {
    let query = supabase.from("employee_penalties")
      .select("id, employee_id, employee_name, penalty_type, penalty_date, deduction_amount, notes, executed_at, executed_by, source_report_line_id", { count: "exact" })
      .gte("penalty_date", monthStart(month)).lte("penalty_date", monthEnd(month));
    if (review === "pending") query = query.eq("penalty_type", "absence").is("executed_at", null).not("employee_id", "is", null);
    if (review === "executed") query = query.not("executed_at", "is", null);
    if (review === "unlinked") query = query.is("employee_id", null);
    if (typeFilter !== "all") query = query.eq("penalty_type", typeFilter);
    if (search.trim()) query = query.ilike("employee_name", `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`);
    return query.order("penalty_date", { ascending: false }).order("created_at", { ascending: false }).order("id");
  };
  const penaltiesQuery = useQuery({
    queryKey: ["employee-penalties", month, typeFilter, search.trim(), review, page],
    queryFn: async ({ signal }) => {
      const { data, error, count } = await filteredQuery().range(page * pageSize, (page + 1) * pageSize - 1).abortSignal(signal);
      if (error) throw error;
      return { records: data as Penalty[], count: count ?? 0 };
    },
  });
  const visiblePenalties = penaltiesQuery.data?.records ?? [];
  const pick = usePageSelection(visiblePenalties, JSON.stringify([month, typeFilter, review, search, page]));
  const count = penaltiesQuery.data?.count ?? 0;
  useEffect(() => {
    if (penaltiesQuery.data && page > 0 && page * pageSize >= count) setPage(Math.max(0, Math.ceil(count / pageSize) - 1));
  }, [count, page, penaltiesQuery.data]);
  const exportPenalties = async () => {
    setExporting(true);
    try {
      const { downloadPenaltiesExcel } = await import("@/lib/penalties-export");
      const records: Penalty[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await filteredQuery().range(offset, offset + 499);
        if (error) throw error;
        records.push(...(data as Penalty[]));
        if (data.length < 500) break;
      }
      await downloadPenaltiesExcel(
        records.map((penalty) => ({
          employee: penalty.employee_name,
          type: typeLabel[penalty.penalty_type],
          date: penalty.penalty_date,
          amount: Number(penalty.deduction_amount || 0),
          status: penalty.executed_at
            ? "تم التنفيذ"
            : !penalty.employee_id ? "بلا ربط بموظف" : penalty.penalty_type === "absence"
              ? "لم يُنفذ"
              : "مسجلة",
          notes: penalty.notes,
        })),
        {
          month,
          type: typeFilter === "all" ? "الكل" : typeLabel[typeFilter as Penalty["penalty_type"]],
          review: ({ pending: "غياب بانتظار التنفيذ", executed: "تم التنفيذ", unlinked: "بلا ربط بموظف" } as Record<string, string>)[review] ?? "الكل",
          search: search.trim(),
        },
      );
    } catch (error) {
      toast.error(ui(formatErrorMessage(error, "تعذر تصدير العقوبات إلى Excel")));
    } finally {
      setExporting(false);
    }
  };
  const stats = totals.data ?? { total: 0, absence: 0, deduction: 0, warning: 0, amount: 0 };

  const [editing, setEditing] = useState<Penalty | null>(null);
  const revise = useMutation({
    mutationFn: async (row: Penalty) => {
      const {error} = await supabase.from("employee_penalties").update({
        penalty_type:row.penalty_type, penalty_date:row.penalty_date,
        deduction_amount:row.penalty_type==="deduction" ? row.deduction_amount : 0,
        notes:row.notes?.trim() || null,
      }).eq("id",row.id).select("id").single();
      if(error) throw error;
    },
    onError: error => toast.error(error.message),
    onSuccess: () => {
      setEditing(null);
      void qc.invalidateQueries({queryKey:["employee-penalties"]});
      void qc.invalidateQueries({queryKey:["payroll"]});
      void qc.invalidateQueries({queryKey:["employee-profile"]});
      toast.success("حُفظ تعديل العقوبة");
    }
  });

  const addPenalty = useMutation({
    mutationFn: async (payload: {
      employees: Employee[];
      directName: string;
      type: Penalty["penalty_type"];
      date: string;
      amount: number;
      notes: string;
    }) => {
      const chosen = payload.employees.length
        ? payload.employees.map((employee) => ({ employee_id: employee.id, employee_name: employee.full_name }))
        : [{ employee_id: null, employee_name: payload.directName.trim() }];
      const rows = chosen.map((person) => ({
        ...person,
        penalty_type: payload.type,
        penalty_date: payload.date,
        deduction_amount: payload.type === "deduction" ? payload.amount : 0,
        notes: payload.notes.trim() || null,
      }));
      if (payload.type === "deduction" && !canManageFinancialPenalties) {
        throw new Error("صلاحية إنشاء الاستقطاعات المالية مقتصرة على الموارد البشرية ومدير النظام");
      }
      const { error } = await (supabase as any).from("employee_penalties").insert(rows);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employee-penalties"] });
      setOpen(false);
      setSelectedEmployees([]);
      setEmployeePickerOpen(false);
      setEmployeeSearch("");
      setPenaltyType("absence");
      setPenaltyDate(today);
      toast.success(ui("تمت إضافة العقوبة بنجاح"));
    },
    onError: (error: any) =>
      toast.error(
        error.message?.includes("employee_penalties")
          ? ui("جدول العقوبات غير موجود في قاعدة Lovable Cloud. طبّق ملف Migration أولاً.")
          : (ui(error.message) ?? ui("تعذر إضافة العقوبة")),
      ),
  });
  const deletePenalty = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("employee_penalties").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employee-penalties"] });
      toast.success(ui("تم حذف السجل"));
    },
    onError: (error: any) => toast.error(ui(formatErrorMessage(error))),
  });
  const executePenalty = useMutation({
    mutationFn: async (penalty: Penalty) => {
      if (penalty.executed_at) throw new Error("تم تنفيذ هذه العقوبة مسبقاً");
      if (!penalty.employee_id) {
        throw new Error("لا يمكن تنفيذ العقوبة إلا على موظف مرتبط بقاعدة البيانات");
      }
      if (penalty.penalty_type !== "absence")
        throw new Error("تنفيذ سجل الحضور متاح لعقوبة الغياب فقط");
      // The database function locks the penalty and writes attendance plus execution status in one transaction.
      const { error } = await (supabase as any).rpc("execute_absence_penalty", {
        _penalty_id: penalty.id,
      });
      if (error) throw error;
      return { executed: true };
    },
    onSuccess: (_data, penalty) => {
      qc.invalidateQueries({ queryKey: ["employee-penalties"] });
      if (penalty.penalty_type === "absence") {
        toast.success(ui("تم تنفيذ العقوبة وتغييب الموظف في التاريخ المحدد في التقرير الشهري"));
      } else {
        toast.info(ui("تم تسجيل العقوبة في السجل فقط لأن نوعها لا يغيّر يوم الحضور"));
      }
    },
    onError: (error: any) => toast.error(ui(formatErrorMessage(error)) ?? ui("تعذر تنفيذ العقوبة")),
  });

  return (
    <div className="space-y-6">
      {totals.isError && <p role="alert">{ui("تعذر تحميل إجماليات العقوبات الشهرية.")}</p>}
      {penaltiesQuery.error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{ui("تعذر قراءة سجل العقوبات:")}{" "}
          {(penaltiesQuery.error as any).message ?? ui("تحقق من جدول employee_penalties وصلاحيات RLS")}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{ui("العقوبات والتغييب")}</h1>
          <p className="text-muted-foreground mt-1">{ui("سجل شهري منظم للغياب والاستقطاعات والإنذارات مع تواريخها")}</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="w-4 h-4 ml-2" />{ui(" إدخال عقوبة")}</Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <Stat icon={FileWarning} label={ui("كل السجلات")} value={stats.total} color="bg-slate-700" />
        <Stat icon={UserMinus} label={ui("غياب")} value={stats.absence} color="bg-red-600" />
        <Stat
          icon={CircleDollarSign}
          label={ui("استقطاع")}
          value={stats.deduction}
          color="bg-amber-600"
        />
        <Stat icon={AlertTriangle} label={ui("إنذارات")} value={stats.warning} color="bg-orange-600" />
        <Stat
          icon={CircleDollarSign}
          label={ui("إجمالي الاستقطاعات")}
          value={`${stats.amount.toLocaleString()} ${ui("د.ع")}`}
          color="bg-emerald-600"
        />
      </div>
      <Card className="border-primary/20 bg-gradient-to-l from-primary/5 to-transparent">
        <CardContent className="p-5 flex flex-wrap items-end gap-4">
          <div>
            <Label>{ui("شهر التقرير")}</Label>
            <Input type="month" value={month} onChange={(event) => { setMonth(event.target.value || today.slice(0, 7)); setPage(0); }} />
          </div>
          <div className="w-44">
            <Label>{ui("التصنيف")}</Label>
            <Select value={typeFilter} onValueChange={(value) => { setTypeFilter(value); setPage(0); }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{ui("كل التصنيفات")}</SelectItem>
                <SelectItem value="absence">{ui("غياب")}</SelectItem>
                <SelectItem value="deduction">{ui("استقطاع")}</SelectItem>
                <SelectItem value="warning">{ui("إنذار")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="grid gap-1 text-sm">المتابعة
            <select className="h-10 rounded-md border bg-background px-3" value={review}
              onChange={e => { setReview(e.target.value); setPage(0); }}>
              <option value="all">كل السجلات</option>
              <option value="pending">غياب بانتظار التنفيذ</option>
              <option value="executed">تم التنفيذ</option>
              <option value="unlinked">بلا ربط بموظف</option>
            </select>
          </label>
          <div className="min-w-60 flex-1">
            <Label>{ui("بحث باسم الموظف")}</Label>
            <div className="relative">
              <Search className="absolute right-3 top-2.5 w-4 h-4 text-muted-foreground" />
              <Input
                className="pr-9"
                placeholder={ui("ابحث في التقرير...")}
                value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(0); }}
              />
            </div>
          </div>
          <div className="text-sm text-muted-foreground flex items-center gap-2">
            <CalendarDays className="w-4 h-4" /> {count}{ui(" سجل في التقرير")}</div>
          <Button
            type="button"
            variant="outline"
            disabled={exporting || penaltiesQuery.isError || !visiblePenalties.length}
            onClick={exportPenalties}
          >
            <Download className="h-4 w-4" />
            {exporting ? ui("جارٍ التصدير...") : ui("تصدير Excel")}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <HrPrint penalty records={penaltiesQuery.isError ? [] : pick.chosen.map(row => ({
            id: row.id, employee: row.employee_name, date: row.penalty_date, notes: row.notes,
            kind: typeLabel[row.penalty_type],
            amount: row.penalty_type === "deduction" ? row.deduction_amount : undefined,
            state: row.executed_at ? "تم التنفيذ" : !row.employee_id ? "بلا ربط بموظف" :
              row.penalty_type === "absence" ? "بانتظار التنفيذ" : "مسجلة",
            english: [{ absence: "Absence", deduction: "Deduction", warning: "Warning" }[row.penalty_type],
              row.executed_at ? "Executed" : !row.employee_id ? "Unlinked employee" :
                row.penalty_type === "absence" ? "Pending execution" : "Recorded"],
          }))} />
          <CardTitle>{ui("تقرير العقوبات والتغييب — ")}{month}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b text-right">
                  <th className="p-3">{pick.control}</th>
                  <th className="p-3">{ui("الموظف")}</th>
                  <th className="p-3">{ui("نوع العقوبة")}</th>
                  <th className="p-3">{ui("التاريخ")}</th>
                  <th className="p-3">{ui("المبلغ")}</th>
                  <th className="p-3">{ui("الملاحظات")}</th>
                  <th className="p-3">{ui("إجراء")}</th>
                </tr>
              </thead>
              <tbody>
                {visiblePenalties.map((penalty) => (
                  <tr key={penalty.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3"><input type="checkbox" aria-label={"تحديد " + penalty.employee_name}
                      checked={pick.ids.has(penalty.id)} onChange={() => pick.toggle(penalty.id)} /></td>
                    <td className="p-3 font-medium">{penalty.employee_name}
                      {!penalty.employee_id && <Badge variant="outline" className="block w-fit border-amber-500/50 text-amber-700 dark:text-amber-300">بلا ربط بموظف</Badge>}
                    </td>
                    <td className="p-3">
                      <Badge
                        variant={
                          penalty.penalty_type === "absence"
                            ? "destructive"
                            : penalty.penalty_type === "deduction"
                              ? "secondary"
                              : "outline"
                        }
                      >
                        {typeLabel[penalty.penalty_type]}
                      </Badge>
                    </td>
                    <td className="p-3">{penalty.penalty_date}</td>
                    <td className="p-3">
                      {penalty.penalty_type === "deduction" && penalty.deduction_amount != null
                        ? ((Number(penalty.deduction_amount).toLocaleString()) + ui(" د.ع"))
                        : "—"}
                    </td>
                    <td className="p-3 min-w-44 max-w-md [overflow-wrap:anywhere]">{penalty.notes || "—"}</td>
                    <td className="p-3 flex items-center gap-2">
                      <div className="flex flex-col gap-2">
                        {!penalty.executed_at && <Badge variant="outline" className="w-fit whitespace-nowrap">
                          {penalty.penalty_type === "absence" ? penalty.employee_id ? "بانتظار التنفيذ" : "يتطلب الربط" : "مسجلة"}
                        </Badge>}
                        {penalty.executed_at && (
                          <Badge className="bg-success text-success-foreground">{ui("نُفذت ")}{new Date(penalty.executed_at).toLocaleDateString(displayLocale())}
                          </Badge>
                        )}
                        <Button
                          size="sm"
                          variant={penalty.penalty_type === "absence" ? "default" : "secondary"}
                          disabled={
                            !penalty.employee_id ||
                            penalty.penalty_type !== "absence" ||
                            Boolean(penalty.executed_at) ||
                            executePenalty.isPending
                          }
                          onClick={() => executePenalty.mutate(penalty)}
                        >
                          <CheckCircle2 className="w-4 h-4 ml-1" />{" "}
                          {penalty.executed_at ? ui("تم التنفيذ") : ui("تنفيذ")}
                        </Button>
                        {canManageFinancialPenalties && (penalty.executed_at || penalty.source_report_line_id ?
                          <span className="max-w-60 whitespace-normal text-xs">للتصحيح راجع الموارد البشرية لتسوية الدوام أو تعديل التقرير الأصلي.</span> :
                          <Button variant="outline" size="sm" onClick={()=>setEditing(penalty)}>تعديل</Button>)}
                        {!penalty.executed_at && !penalty.source_report_line_id && (canManageFinancialPenalties ||
                          (penalty.penalty_type !== "deduction" && !penalty.executed_at)) && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={(ui("حذف سجل ") + (typeLabel[penalty.penalty_type]) + ui(" للموظف ") + (penalty.employee_name))}
                            onClick={() => {
                              if (
                                confirm(
                                  (ui("حذف سجل ") + (typeLabel[penalty.penalty_type]) + ui(" للموظف ") + (penalty.employee_name) + "؟"),
                                )
                              )
                                deletePenalty.mutate(penalty.id);
                            }}
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!penaltiesQuery.isError && !visiblePenalties.length && (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-muted-foreground">{penaltiesQuery.isLoading ? "جارٍ تحميل السجلات…" : "لا توجد سجلات مطابقة للفلاتر"}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      {(count > pageSize || page > 0) && <div className="flex items-center justify-center gap-3">
        <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{ui("السابق")}</Button>
        <span>{ui("صفحة ")}{page + 1}</span>
        <Button variant="outline" disabled={(page + 1) * pageSize >= count} onClick={() => setPage(page + 1)}>{ui("التالي")}</Button>
      </div>}
      <Dialog open={!!editing} onOpenChange={v=>{if(!v&&!revise.isPending)setEditing(null)}}>
        <DialogContent dir={direction()} className="max-h-[90dvh] overflow-auto">
          <DialogTitle>تعديل عقوبة أو تغيّب</DialogTitle>
          {editing && <form className="grid gap-4" onSubmit={event=>{event.preventDefault();revise.mutate(editing)}}>
            <strong>{editing.employee_name}</strong>
            <label>النوع<select className="block w-full rounded border bg-background p-2" value={editing.penalty_type}
              onChange={e=>setEditing({...editing,penalty_type:e.target.value as Penalty["penalty_type"]})}>
              {Object.entries(typeLabel).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
            <label>التاريخ<Input required type="date" value={editing.penalty_date} onChange={e=>setEditing({...editing,penalty_date:e.target.value})}/></label>
            {editing.penalty_type==="deduction" && <label>المبلغ بالدينار العراقي<Input required type="number" min="1" value={editing.deduction_amount || ""} onChange={e=>setEditing({...editing,deduction_amount:Number(e.target.value)})}/></label>}
            <label>الملاحظات<Input value={editing.notes??""} onChange={e=>setEditing({...editing,notes:e.target.value})}/></label>
            <p className="text-sm text-muted-foreground">عند اعتماد المسير، اطلب من المحاسبة تسجيل تسوية في مسير مفتوح.</p>
            <Button disabled={revise.isPending}>حفظ التعديل</Button>
          </form>}
        </DialogContent>
      </Dialog>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) {
            setSelectedEmployees([]);
            setEmployeePickerOpen(false);
            setEmployeeSearch("");
          }
        }}
      >
        <DialogContent dir={direction()} className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{ui("إدخال عقوبة أو تغيّب")}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const directName = String(form.get("direct_name") || "").trim();
              if (!selectedEmployees.length && !directName)
                return toast.error(ui("اختر موظفاً واحداً على الأقل أو أدخل الاسم مباشرة"));
              const amount = Number(form.get("deduction_amount") || 0);
              if (penaltyType === "deduction" && amount <= 0)
                return toast.error(ui("أدخل مبلغ الاستقطاع"));
              if (!penaltyDate) return toast.error(ui("حدد تاريخ العقوبة"));
              addPenalty.mutate({
                employees: selectedEmployees,
                directName,
                type: penaltyType,
                date: penaltyDate,
                amount,
                notes: String(form.get("notes") || ""),
              });
            }}
            className="space-y-5"
          >
            <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Label>{ui("الموظف المرتبط بالعقوبة")}</Label>
                <Badge variant="outline">{selectedEmployees.length}{ui(" محدد")}</Badge>
              </div>
              <Popover open={employeePickerOpen} onOpenChange={setEmployeePickerOpen}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" className="w-full justify-start min-h-11">
                    <Search className="ml-2 h-4 w-4" />{ui("ابحث واختر موظفاً مسجلاً")}</Button>
                </PopoverTrigger>
                <PopoverContent dir={direction()} align="start" className="w-[min(32rem,calc(100vw-2rem))] p-0">
                  <Command shouldFilter={false}>
                    <CommandInput maxLength={100} value={employeeSearch} onValueChange={setEmployeeSearch} placeholder={ui("ابحث بالاسم أو الرقم الوظيفي أو المسمى...")} />
                    <CommandList className="max-h-64">
                      <CommandEmpty>{employeeSearchMessage}</CommandEmpty>
                      <CommandGroup>
                        {matchingEmployees.map((employee) => {
                          const selected = selectedEmployees.some((item) => item.id === employee.id);
                          return <CommandItem key={employee.id} value={employee.id} onSelect={() => {
                            setSelectedEmployees((current) => selected ? current.filter((item) => item.id !== employee.id) : [...current, employee]);
                          }}>
                            <div className="min-w-0 flex-1 text-right"><p className="font-semibold">{employee.full_name}</p><p className="text-xs text-muted-foreground">{employee.employee_no} · {employee.position || ui("بدون مسمى")}</p></div>
                            {selected && <Check className="h-4 w-4 text-primary" />}
                          </CommandItem>;
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {!!selectedEmployees.length && <div className="flex flex-wrap gap-2">{selectedEmployees.map((employee) => <Badge key={employee.id} variant="secondary" className="gap-2 py-1">{employee.full_name} · {employee.employee_no}<button type="button" aria-label={(ui("إزالة ") + (employee.full_name))} onClick={() => setSelectedEmployees((current) => current.filter((item) => item.id !== employee.id))}>×</button></Badge>)}</div>}
              <div className="text-center text-xs text-muted-foreground">{ui("أو")}</div>
              <div>
                <Label>{ui("إدخال اسم مباشر")}</Label>
                <Input
                  name="direct_name"
                  placeholder={ui("للموظف غير المسجل في قاعدة البيانات")}
                  onChange={() => setSelectedEmployees([])}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label>{ui("نوع العقوبة")}</Label>
                <Select
                  value={penaltyType}
                  onValueChange={(value) => setPenaltyType(value as Penalty["penalty_type"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="absence">{ui("غياب")}</SelectItem>
                    {canManageFinancialPenalties && (
                      <SelectItem value="deduction">{ui("استقطاع")}</SelectItem>
                    )}
                    <SelectItem value="warning">{ui("إنذار")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{ui("تاريخ العقوبة")}</Label>
                <Input
                  name="penalty_date"
                  type="date"
                  value={penaltyDate}
                  onChange={(event) => setPenaltyDate(event.target.value)}
                  required
                />
              </div>
              {canManageFinancialPenalties && (
                <div>
                  <Label>{ui("مبلغ الاستقطاع")}</Label>
                  <Input
                    name="deduction_amount"
                    type="number"
                    min="0"
                    step="1"
                    placeholder={ui("يطبق على الاستقطاع فقط")}
                  />
                </div>
              )}
            </div>
            <div>
              <Label>{ui("الملاحظات والتفاصيل")}</Label>
              <Textarea name="notes" placeholder={ui("سبب العقوبة أو تفاصيل الغياب...")} rows={3} />
            </div>
            <Button type="submit" className="w-full" disabled={addPenalty.isPending}>
              <CheckCircle2 className="w-4 h-4 ml-2" />{" "}
              {addPenalty.isPending ? ui("جارٍ الحفظ...") : ui("تأكيد الإضافة")}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: typeof Users;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        <div className={`rounded-xl p-3 ${color}`}>
          <Icon className="w-5 h-5 text-white" />
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{ui(label)}</p>
          <p className="text-xl font-bold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
