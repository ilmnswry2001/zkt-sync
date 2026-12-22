import { HrPrint, usePageSelection } from "@/components/HrPrint";
import { useServerFn } from "@tanstack/react-start";
import { salaryAdditionsTotal } from "@/lib/salary-additions-total.functions";
import { direction, ui } from "@/lib/ui-language";
import { formatErrorMessage } from "@/lib/error-message";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_REPORT_CATALOG } from "@/lib/report-catalog";
import { currentMonthInBaghdad } from "@/lib/date-time";
import { useAuth } from "@/hooks/use-auth";
import { ErpDataQuality } from "@/components/ErpDataQuality";

export const Route = createFileRoute("/_authenticated/wages")({
  beforeLoad: async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) throw redirect({ to: "/auth" });
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id);
    const { data: formRoles } = await supabase
      .from("form_role_assignments")
      .select("role")
      .eq("user_id", userData.user.id)
      .eq("role", "ceo");
    if (!data?.some((role) => role.role === "admin" || role.role === "hr" || role.role === "accountant") && !formRoles?.length) {
      throw redirect({ to: "/dashboard" });
    }
  },
  head: () => ({
    meta: [
      { title: ui("الأجور") },
      {
        name: "description",
        content: "تحديد أجر كل تخصص وإضافة المكافآت والمهام الإضافية على راتب الموظف.",
      },
      { property: "og:title", content: "الأجور والمكافآت" },
      { property: "og:description", content: "أجور التخصصات والمكافآت والمهام الإضافية." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WagesPage,
});

type Rate = {
  updated_at: string;
  id: string;
  title: string;
  daily_rate: number;
  monthly_rate: number;
  overtime_hour_rate: number;
  currency: string;
  notes: string | null;
};
type Employee = { id: string; employee_no: string; full_name: string };
type AdditionEmployee = { employee_no: string; full_name: string };
type Addition = {
  id: string;
  amount: number;
  kind: string;
  description: string | null;
  employees?: AdditionEmployee | null;
};
type RatePayload = Omit<Rate, "id" | "updated_at">;
type AdditionPayload = {
  employee_id: string;
  month: string;
  kind: string;
  description: string | null;
  amount: number;
};

import { todayInBaghdad } from "@/lib/date-time";

function WagesPage() {
  const qc = useQueryClient();
  const { user, isHR } = useAuth();
  const [qualityOpen, setQualityOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Rate | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [month, setMonth] = useState(currentMonthInBaghdad);
  const [rateRowsLimit, setRateRowsLimit] = useState(50);
  const [additionRowsLimit, setAdditionRowsLimit] = useState(50);

  const { data: rates = [] } = useQuery({
    queryKey: ["wage-rates"],
    queryFn: async () => {
      const { data, error } = await supabase.from("wage_rates").select("*").order("title");
      if (error) throw error;
      return data as Rate[];
    },
  });
  const { data: employeePages, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["emp-list"],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, employee_no, full_name")
        .order("employee_no")
        .range(pageParam, pageParam + 49);
      if (error) throw error;
      return data as Employee[];
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === 50 ? allPages.length * 50 : undefined,
  });
  const emps = employeePages?.pages.flat() ?? [];
  const { data: catalog = [] } = useQuery<string[]>({
    queryKey: ["worker-specialties-for-wages"],
    queryFn: async () => {
      const { data } = await supabase
        .from("report_catalog_items")
        .select("name")
        .eq("kind", "worker_specialty")
        .eq("is_archived", false)
        .order("sort_order");
      return (
        data?.map((item) => item.name) ??
        DEFAULT_REPORT_CATALOG.filter((item) => item.kind === "worker_specialty").map(
          (item) => item.name,
        )
      );
    },
  });
  const [bonusesOnly, setBonusesOnly] = useState(false);
  const [page, setPage] = useState(0);
  const readTotal = useServerFn(salaryAdditionsTotal);
  const total = useQuery({
    queryKey: ["salary-additions", "total", month, bonusesOnly],
    queryFn: () => readTotal({ data: { month, bonusesOnly } }),
  });
  const ledger = useQuery({
    queryKey: ["salary-additions", month, bonusesOnly, page, additionRowsLimit],
    queryFn: async ({ signal }) => {
      let query = supabase.from("salary_additions")
        .select("id, amount, kind, description, employees(employee_no, full_name)", { count: "exact" })
        .eq("month", month + "-01");
      if (bonusesOnly) query = query.eq("kind", "bonus");
      const { data, error, count } = await query.order("created_at", { ascending: false }).order("id")
        .range(page * additionRowsLimit, (page + 1) * additionRowsLimit - 1).abortSignal(signal);
      if (error) throw error;
      return { rows: data as Addition[], count: count ?? 0 };
    },
  });
  const additions = ledger.data?.rows ?? [];
  const count = ledger.data?.count ?? 0;
  useEffect(() => {
    if (ledger.data && page && page * additionRowsLimit >= count) setPage(page - 1);
  }, [ledger.data, count, page, additionRowsLimit]);
  const pick = usePageSelection(additions, JSON.stringify([month, bonusesOnly, page, additionRowsLimit]));


  const saveRate = useMutation({
    mutationFn: async (d: RatePayload) => {
      const { error } = await (supabase as any).rpc("approve_wage_rate", {
        p_id: editing?.id ?? null, p_version: editing?.updated_at ?? null, p_day: todayInBaghdad(), p_values: d,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wage-rates"] });
      setOpen(false);
      setEditing(null);
      toast.success(ui("تم الحفظ"));
    },
    onError: (e: unknown) => toast.error(ui(formatErrorMessage(e))),
  });
  const delRate = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("wage_rates").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wage-rates"] });
      toast.success(ui("تم الحذف"));
    },
    onError: (e: unknown) => toast.error(ui(formatErrorMessage(e))),
  });
  const saveAddition = useMutation({
    mutationFn: async (d: AdditionPayload) => {
      const { error } = await supabase.from("salary_additions").insert(d);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["salary-additions"] });
      setAddOpen(false);
      toast.success(ui("تمت الإضافة"));
    },
    onError: (e: unknown) => toast.error(ui(formatErrorMessage(e))),
  });
  const delAddition = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("salary_additions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["salary-additions"] });
      toast.success(ui("تم الحذف"));
    },
    onError: (e: unknown) => toast.error(ui(formatErrorMessage(e))),
  });

  const specialtyNames = Array.from(new Set(catalog));
  const ratesByTitle = new Map(rates.map((rate) => [rate.title.trim(), rate]));
  const missingSpecialties = specialtyNames.filter((name) => !ratesByTitle.has(name));
  const KINDS: Record<string, string> = {
    bonus: "مكافأة",
    extra_task: "مهمة إضافية",
    overtime: "عمل إضافي",
    allowance: "بدل",
    deduction: "استقطاع",
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{ui("الأجور")}</h1>
        <p className="text-muted-foreground mt-1">{ui("تحديد أجور الكوادر ومعدلات العمل الإضافي")}</p>
        {user && isHR && <Button className="mt-3" variant="outline" onClick={() => setQualityOpen(value => !value)}>
          {ui(qualityOpen ? "إخفاء جودة البيانات" : "جودة البيانات")}
        </Button>}
      </div>
      {user && isHR && qualityOpen && <ErpDataQuality userId={user.id} />}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>{ui("أجور التخصصات")}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">{ui("الأجور الافتراضية أدناه قيم ابتدائية قابلة للتعديل وفق سياسة الشركة والعقد.")}</p>
          </div>
          <div className="flex items-center gap-2">
            <Dialog
              open={open}
              onOpenChange={(o) => {
                setOpen(o);
                if (!o) setEditing(null);
              }}
            >
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="w-4 h-4 ml-2" />{ui(" تخصص جديد")}</Button>
              </DialogTrigger>
              <DialogContent dir={direction()}>
                <DialogHeader>
                  <DialogTitle>{editing ? ui("تعديل أجر تخصص") : ui("أجر تخصص جديد")}</DialogTitle>
                </DialogHeader>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    saveRate.mutate({
                      title: (f.get("title") as string).trim(),
                      daily_rate: Number(f.get("daily_rate") || 0),
                      monthly_rate: Number(f.get("monthly_rate") || 0),
                      overtime_hour_rate: Number(f.get("overtime_hour_rate") || 0),
                      currency: (f.get("currency") as string) || "IQD",
                      notes: (f.get("notes") as string)?.trim() || null,
                    });
                  }}
                  className="grid grid-cols-2 gap-3"
                >
                  <div className="col-span-2">
                    <Label>{ui("التخصص / المسمى الوظيفي")}</Label>
                    <Input name="title" required defaultValue={editing?.title} />
                  </div>
                  <div>
                    <Label>{ui("الأجر اليومي")}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      name="daily_rate"
                      defaultValue={editing?.daily_rate ?? 0}
                    />
                  </div>
                  <div>
                    <Label>{ui("الراتب الشهري")}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      name="monthly_rate"
                      defaultValue={editing?.monthly_rate ?? 0}
                    />
                  </div>
                  <div>
                    <Label>{ui("أجر ساعة العمل الإضافي")}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      name="overtime_hour_rate"
                      defaultValue={editing?.overtime_hour_rate ?? 0}
                    />
                  </div>
                  <div>
                    <Label>{ui("العملة")}</Label>
                    <Select name="currency" defaultValue={editing?.currency ?? "IQD"}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="IQD">{ui("دينار عراقي")}</SelectItem>
                        <SelectItem value="USD">{ui("دولار")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2">
                    <Label>{ui("ملاحظات")}</Label>
                    <Input name="notes" defaultValue={editing?.notes ?? ""} />
                  </div>
                  <label className="col-span-2 flex items-center gap-2">
                    <input type="checkbox" required />
                    {ui("أعتمد القيم المدخلة من تاريخ اليوم")} <bdi>{todayInBaghdad()}</bdi>
                  </label>
                  <Button type="submit" disabled={saveRate.isPending} className="col-span-2">{ui("اعتماد الأجر")}</Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        {missingSpecialties.length > 0 && (
          <CardContent className="border-t bg-amber-50/50 pt-4 text-sm dark:bg-amber-950/20">
            <p className="font-semibold text-amber-900 dark:text-amber-200">{ui("تخصصات بلا أجر مسجل: ")}{missingSpecialties.map(value => ui(value)).join(ui("، "))}
            </p>
            <p className="mt-1 text-muted-foreground">{ui("راجع مقترحات جودة البيانات واعتمد الأجر بعد التحقق. إضافة التخصص لا تعتمد أجراً.")}</p>
          </CardContent>
        )}
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{ui("التخصص")}</TableHead>
                <TableHead>{ui("يومي")}</TableHead>
                <TableHead>{ui("شهري")}</TableHead>
                <TableHead>{ui("ساعة إضافية")}</TableHead>
                <TableHead>{ui("العملة")}</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rates.slice(0, rateRowsLimit).map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.title}</TableCell>
                  <TableCell>{Number(r.daily_rate).toLocaleString()}</TableCell>
                  <TableCell>{Number(r.monthly_rate).toLocaleString()}</TableCell>
                  <TableCell>{Number(r.overtime_hour_rate).toLocaleString()}</TableCell>
                  <TableCell>{r.currency}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          setEditing(r);
                          setOpen(true);
                        }}
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          if (confirm(ui("حذف؟"))) delRate.mutate(r.id);
                        }}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!rates.length && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">{ui("لا توجد تخصصات بعد")}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {rates.length > 50 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <Label htmlFor="wage-rates-row-limit">{ui("عدد الصفوف")}</Label>
              <select
                id="wage-rates-row-limit"
                className="h-9 rounded-md border border-input bg-background px-3"
                value={rateRowsLimit}
                onChange={(event) => setRateRowsLimit(Number(event.target.value))}
              >
                {[50, 100, 250, 500].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
                <option value={rates.length}>{ui("الكل (")}{rates.length})</option>
              </select>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>{ui(bonusesOnly ? "المكافآت — " : "الإضافات على الراتب — ")}{month}{ui(" (المجموع: ")}{total.isError ? "تعذر التحميل" : total.data == null ? "…" : total.data.toLocaleString() + " د.ع"})
          </CardTitle>
          <div className="flex items-center gap-2">
            <Input
              type="month"
              value={month}
              onChange={(e) => { if (e.target.value) { setMonth(e.target.value); setPage(0); } }}
              className="w-40"
            />
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="w-4 h-4 ml-2" />{ui(" إضافة")}</Button>
              </DialogTrigger>
              <DialogContent dir={direction()}>
                <DialogHeader>
                  <DialogTitle>{ui("إضافة على الراتب")}</DialogTitle>
                </DialogHeader>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    saveAddition.mutate({
                      employee_id: f.get("employee_id") as string,
                      month: `${f.get("month")}-01`,
                      kind: f.get("kind") as string,
                      description: (f.get("description") as string)?.trim() || null,
                      amount: Number(f.get("amount") || 0),
                    });
                  }}
                  className="space-y-3"
                >
                  <div>
                    <Label>{ui("الموظف")}</Label>
                    <Select name="employee_id" required>
                      <SelectTrigger>
                        <SelectValue placeholder={ui("اختر موظفاً")} />
                      </SelectTrigger>
                      <SelectContent>
                        {emps.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.employee_no} — {e.full_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {hasNextPage && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-1 w-full"
                        disabled={isFetchingNextPage}
                        onClick={() => void fetchNextPage()}
                      >
                        {isFetchingNextPage ? ui("جارٍ تحميل الموظفين…") : (ui("تحميل 50 موظفاً إضافياً (") + (emps.length) + ui(" محمّل)"))}
                      </Button>
                    )}
                  </div>
                  <div>
                    <Label>{ui("الشهر")}</Label>
                    <Input type="month" name="month" defaultValue={month} required />
                  </div>
                  <div>
                    <Label>{ui("النوع")}</Label>
                    <Select name="kind" defaultValue="bonus">
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(KINDS).map(([k, v]) => (
                          <SelectItem key={k} value={k}>
                            {v}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>{ui("المبلغ")}</Label>
                    <Input type="number" step="0.01" name="amount" required />
                  </div>
                  <div>
                    <Label>{ui("الوصف")}</Label>
                    <Input name="description" />
                  </div>
                  <Button type="submit" className="w-full">{ui("حفظ")}</Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Button variant={bonusesOnly ? "outline" : "default"} aria-pressed={!bonusesOnly}
              onClick={() => { setBonusesOnly(false); setPage(0); }}>كل الإضافات</Button>
            <Button variant={bonusesOnly ? "default" : "outline"} aria-pressed={bonusesOnly}
              onClick={() => { setBonusesOnly(true); setPage(0); }}>المكافآت فقط</Button>
            <HrPrint records={ledger.isError ? [] : pick.chosen.map(a => ({
              id: a.id, date: month, employee: [a.employees?.employee_no, a.employees?.full_name].filter(Boolean).join(" — "),
              kind: KINDS[a.kind] ?? a.kind, amount: a.amount, notes: a.description,
              state: "مسجلة ضمن الإضافات · لا تثبت الصرف",
            }))} />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{pick.control}</TableHead>
                <TableHead>{ui("الموظف")}</TableHead>
                <TableHead>{ui("النوع")}</TableHead>
                <TableHead>{ui("الوصف")}</TableHead>
                <TableHead>{ui("المبلغ")}</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {additions.map((a) => (
                <TableRow key={a.id}>
                  <TableCell><input type="checkbox" aria-label={"تحديد " + (a.employees?.full_name || a.id)}
                    checked={pick.ids.has(a.id)} onChange={() => pick.toggle(a.id)} /></TableCell>
                  <TableCell>
                    {a.employees ? a.employees.employee_no + " — " + a.employees.full_name : "بيانات الموظف غير متاحة"}
                  </TableCell>
                  <TableCell><span className={a.kind === "bonus" ? "rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-primary" : ""}>{KINDS[a.kind] ?? a.kind}</span></TableCell>
                  <TableCell>{a.description ?? "-"}</TableCell>
                  <TableCell className="font-semibold">
                    {Number(a.amount).toLocaleString()}
                  </TableCell>
                  <TableCell>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        if (confirm(ui("حذف؟"))) delAddition.mutate(a.id);
                      }}
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {(ledger.isError || !additions.length) && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">{ledger.isError ? "تعذر تحميل السجل" : ledger.isLoading ? "جارٍ التحميل…" : "لا توجد سجلات مطابقة"}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {count > 50 && (
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 text-sm">
              <Button disabled={!page} onClick={() => setPage(page - 1)}>السابق</Button>
              {page + 1} / {Math.ceil(count / additionRowsLimit)}
              <Button disabled={(page + 1) * additionRowsLimit >= count} onClick={() => setPage(page + 1)}>التالي</Button>
              <Label htmlFor="salary-additions-row-limit">{ui("عدد الصفوف")}</Label>
              <select
                id="salary-additions-row-limit"
                className="h-9 rounded-md border border-input bg-background px-3"
                value={additionRowsLimit}
                onChange={(event) => { setAdditionRowsLimit(Number(event.target.value)); setPage(0); }}
              >
                {[50, 100, 250, 500].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
              </select>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
