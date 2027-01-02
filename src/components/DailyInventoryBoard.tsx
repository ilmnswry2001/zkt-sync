import {employeeNumbers,reconcileRoster} from "@/lib/day-roster";
import { InventoryPrint } from "@/components/OperationsSheet";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock3,
  FileCheck2,
  FileQuestion,
  Layers,
  ListFilter,
  RefreshCw,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { MetricCard, type MetricTone } from "@/components/MetricCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { todayInBaghdad } from "@/lib/date-time";
import { cn } from "@/lib/utils";
import { direction, displayLocale, ui } from "@/lib/ui-language";
import {
  inventoryRpc,
  type Filter,
  type InventoryRow,
  type InventoryLine,
  type InventoryDetail,
} from "@/lib/daily-inventory";
import { useAuth } from "@/hooks/use-auth";

const states: Record<Filter, { label: string; icon: LucideIcon; tone: MetricTone }> = {
  all: { label: "كل المشاريع", icon: Layers, tone: "info" },
  uploaded: { label: "مرفوع", icon: FileCheck2, tone: "primary" },
  missing: { label: "لا تقرير", icon: FileQuestion, tone: "destructive" },
  incomplete: { label: "ناقص", icon: CircleDashed, tone: "warning" },
  pending: { label: "بانتظار المراجعة", icon: Clock3, tone: "primary" },
  returned: { label: "مُعاد للتصحيح", icon: RotateCcw, tone: "destructive" },
  approved: { label: "معتمد", icon: CheckCircle2, tone: "success" },
};
const issues = {
  identity: "تعارض في التخصص أو الكميات",
  missing_count: "عدد غير مدخل",
  missing_split: "الجرد غير مفصّل",
  missing_ctr: "لا يوجد CTR",
  missing_rate: "لا يوجد أجر يومي صالح",
};
const amount = (n?: number | null) =>
  n == null ? ui("لا بيانات") : n.toLocaleString(displayLocale(), { maximumFractionDigits: 2 });
const money = (n?: number | null) => (n == null ? ui("غير مكتملة") : amount(n) + " " + ui("د.ع"));
const timestamp = (time?: string | null) =>
  time
    ? new Date(time).toLocaleString(displayLocale(), {
        timeZone: "Asia/Baghdad",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
const statuses = Object.keys(states) as Filter[];
function Pill({ state, children, alert = false }: { state: Filter; children?: ReactNode; alert?: boolean }) {
  const { icon: Icon, tone, label } = states[state];
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-5",
        tone === "success"
          ? "border-success/30 bg-success/5 text-success"
          : tone === "warning"
            ? "border-warning/30 bg-warning/5 text-warning"
            : tone === "destructive"
              ? "border-destructive/30 bg-destructive/5 text-destructive dark:text-red-300"
              : "border-primary/30 bg-primary/5 text-primary",
      )}
    >
      {alert ? (
        <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
      ) : (
        <Icon aria-hidden className="size-3.5 shrink-0" />
      )}
      {children ?? ui(label)}
    </span>
  );
}
function Difference({ n }: { n?: number | null }) {
  if (n == null) return <span className="text-muted-foreground">{ui("لا بيانات")}</span>;
  const Icon = n > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-bold",
        n > 0 ? "text-destructive dark:text-red-300" : n < 0 ? "text-primary" : "text-success",
      )}
    >
      {n !== 0 && <Icon aria-hidden className="size-3.5" />}
      {n === 0 ? ui("مطابق") : n > 0 ? ui("أعلى") : ui("أقل")} {amount(Math.abs(n))}
    </span>
  );
}
function StateNotice({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 p-4 text-sm text-destructive dark:text-red-300"
    >
      <span>
        {ui("تعذّر تحميل البيانات")} · {error.message}
      </span>
      <Button variant="outline" onClick={retry}>
        {ui("إعادة المحاولة")}
      </Button>
    </div>
  );
}

type BoardProps = {
  cost?: boolean;
  date?: string;
  onDate?: (date: string) => void;
  onMatch?: (site: string) => void;
  initialState?: Filter;
};
export function DailyInventoryBoard({ cost = false, date, onDate, onMatch, initialState }: BoardProps) {
  const { user } = useAuth();
  const [localDay, setLocalDay] = useState(todayInBaghdad);
  const day = date ?? localDay;
  const [project, setProject] = useState("");
  const [location, setLocation] = useState("");
  const [filters, setFilters] = useState({ project: "", location: "" });
  const [state, setState] = useState<Filter>(initialState ?? "all");
  const [page, setPage] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters({ project: project.trim(), location: location.trim() });
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [project, location]);
  const filter = (key: Filter) => {
    setPage(0);
    setState(key);
  };
  const result = useQuery({
    queryKey: ["daily-inventory", "board", user?.id, cost, day, filters, state, page],
    enabled: Boolean(user && day),
    retry: 1,
    queryFn: () =>
      inventoryRpc("daily_inventory_board", {
        p_day: day,
        p_cost: cost,
        p_project: filters.project,
        p_location: filters.location,
        p_state: state,
        p_page: page,
      }),
  });
  const data = result.isError ? undefined : result.data;
  const open = (row: InventoryRow) => (
    <Button
      className="min-h-10 rounded-xl"
      size="sm"
      variant="outline"
      aria-label={ui("تفاصيل") + " " + row.site_name}
      onClick={() => setSelected(row.site_id)}
    >
      {ui("التفاصيل")}
      <ChevronLeft className="size-4 ltr:rotate-180" aria-hidden />
    </Button>
  );
  const name = (r: InventoryRow) => (
    <div className="min-w-0 space-y-1 text-start whitespace-normal [overflow-wrap:anywhere]">
      <div className="font-bold"><bdi>{r.site_name}</bdi></div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground">
        <bdi dir="ltr" className="min-w-0 max-w-full font-mono font-semibold text-primary">
          {r.ctr_code}
        </bdi>
        {r.location && <bdi className="min-w-0 max-w-full">{r.location}</bdi>}
      </div>
    </div>
  );
  const review = (r: InventoryRow) =>
    r.state === "missing" ? (
      <span className="text-muted-foreground">{ui("لم يُرفع")}</span>
    ) : (
      <Pill state={r.state} />
    );
  return (
    <section dir={direction()} className="daily-publishing min-w-0 space-y-4">
      <div className="space-y-3 rounded-2xl border bg-card p-3 shadow-sm sm:space-y-5 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Layers className="size-5 text-primary" aria-hidden />
              {cost ? ui("اعتماد الجرد والكلفة اليومية") : ui("متابعة النشر")}
            </h2>
            <p className="hidden text-sm leading-6 text-muted-foreground sm:block">
              {cost
                ? ui("مراجعة كلفة أفراد الجرد فقط بالدينار العراقي. لا تشمل الآليات أو المواد أو الرواتب.")
                : ui("كل موقع يمثّل مشروعاً. رفع تقرير الموقع منفصل عن اعتماد التخطيط ومطابقة البصمة.")}
            </p>
          </div>
          <Button
            aria-label={ui("تحديث")}
            className="size-10 shrink-0 p-0 sm:h-10 sm:w-auto sm:px-3"
            variant="outline"
            onClick={() => void result.refetch()}
            disabled={!day || result.isFetching}
          >
            <RefreshCw className={cn("size-4", result.isFetching && "animate-spin")} aria-hidden />
            <span className="hidden sm:inline">{ui("تحديث")}</span>
          </Button>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 text-sm font-medium sm:grid-cols-2 xl:grid-cols-4 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_input]:h-11">
          <label>
            {ui("يوم التشغيل · بغداد")}
            <Input
              type="date"
              required
              value={day}
              onChange={(e) => {
                setPage(0);
                (onDate ?? setLocalDay)(e.target.value);
              }}
            />
          </label>
          <Button
            className="h-11 sm:hidden"
            variant="outline"
            aria-expanded={filterOpen}
            onClick={() => setFilterOpen(!filterOpen)}
          >
            <ListFilter aria-hidden />
            {ui("تصفية")}
            {(project || location || state !== "all") && " •"}
          </Button>
          <div className={cn("col-span-full grid gap-3 sm:contents", !filterOpen && "hidden")}>
            <label>
              {ui("المشروع أو كود CTR")}
              <Input
                type="search"
                maxLength={120}
                value={project}
                placeholder={ui("كل المشاريع")}
                onChange={(e) => setProject(e.target.value)}
              />
            </label>
            <label>
              {ui("الموقع")}
              <Input
                type="search"
                maxLength={120}
                value={location}
                placeholder={ui("الاسم أو الموقع الجغرافي")}
                onChange={(e) => setLocation(e.target.value)}
              />
            </label>
            <label>
              {ui("حالة الرفع أو المراجعة")}
              <select
                value={state}
                className="h-11 rounded-md border bg-background px-3"
                onChange={(e) => filter(e.target.value as Filter)}
              >
                {statuses.map((key) => (
                  <option key={key} value={key}>
                    {ui(states[key].label)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
      {!day ? (
        <p role="status">{ui("اختر يوم التشغيل")}</p>
      ) : result.error ? (
        <StateNotice error={result.error} retry={() => void result.refetch()} />
      ) : !data ? (
        <div role="status" className="animate-pulse rounded-xl bg-muted p-8 text-center">
          {ui("جارٍ تحميل المشاريع…")}
        </div>
      ) : (
        <>
          <div className="daily-status-filters grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {statuses
              .filter((key) => key !== "uploaded")
              .map((key) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={state === key}
                  onClick={() => filter(state === key ? "all" : key)}
                  className="min-w-0 rounded-xl text-start transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary aria-pressed:ring-2 aria-pressed:ring-primary"
                >
                  <MetricCard
                    className="hidden h-full sm:block"
                    title={ui(states[key].label)}
                    tone={states[key].tone}
                    icon={states[key].icon}
                    value={amount(data.counts[key])}
                  />
                  <span className="flex min-h-12 items-center justify-between gap-1 rounded-xl border bg-card px-2.5 text-xs font-semibold sm:hidden">
                    {ui(states[key].label)}
                    <b className="text-base tabular-nums text-primary">{amount(data.counts[key])}</b>
                  </span>
                </button>
              ))}
          </div>
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
              <h3 className="font-semibold">
                {ui("المشاريع")} · {amount(data.total)}
              </h3>
              <span className="text-sm text-muted-foreground">
                {ui("التقارير المرفوعة")} {amount(data.counts.uploaded)} {ui("من")} {amount(data.counts.all)}{" "}
                · <bdi>{day}</bdi>
              </span>
            </div>
            {cost && (
              <p className="border-b bg-muted/25 px-4 py-2 text-xs leading-5 text-muted-foreground">
                {ui("الكلفة محسوبة من الجرد الحالي. المبلغ المثبّت يظهر في سجل القرارات عند الاعتماد.")}
              </p>
            )}
            {data.counts.all > 0 && data.counts.uploaded === 0 && (
              <p className="bg-warning/5 p-3 text-sm text-warning">
                {ui("لم يُرفع أي تقرير ضمن النطاق المحدد.")}
              </p>
            )}
            {!data.rows.length ? (
              <p role="status" className="p-8 text-center text-muted-foreground">
                {ui("لا توجد مشاريع تطابق التصفية.")}
              </p>
            ) : (
              <>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label={ui("جدول متابعة المشاريع")}
                  className="hidden max-h-[65vh] overflow-auto focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary md:block"
                >
                  <table className="w-full min-w-[830px] border-separate border-spacing-0 text-center text-sm tabular-nums [&_td]:border-b [&_td]:p-3 [&_th]:border-b [&_th]:p-3">
                    <caption className="sr-only">
                      {ui("متابعة التقارير حسب المشروع")} {day}
                    </caption>
                    <thead className="sticky top-0 z-20 bg-muted text-foreground">
                      <tr>
                        <th scope="col" className="sticky start-0 min-w-48 bg-muted text-start">
                          {ui("المشروع والموقع")}
                        </th>
                        <th scope="col">{ui("النشر")}</th>
                        <th scope="col">{ui("اعتماد التخطيط")}</th>
                        <th scope="col">{ui("الجرد · فرد")}</th>
                        {cost && <th scope="col">{ui("كلفة الأفراد · د.ع")}</th>}
                        <th scope="col">{ui("آخر رفع · بغداد")}</th>
                        <th scope="col">{ui("التفاصيل")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((r) => (
                        <tr key={r.site_id} className="group even:bg-muted/25 hover:bg-primary/5">
                          <th
                            scope="row"
                            className="sticky start-0 z-10 max-w-72 bg-card group-hover:bg-accent"
                          >
                            {name(r)}
                          </th>
                          <td>
                            <Pill state={r.report_id ? "uploaded" : "missing"} />
                          </td>
                          <td>{review(r)}</td>
                          <td className="font-semibold">{amount(r.actual_qty)}</td>
                          {cost && (
                            <td className="space-y-1">
                              <div className="font-bold">{amount(r.amount)}</div>
                              {r.overrun && (
                                <Pill state="returned" alert>
                                  {ui("تجاوز CTR")}
                                </Pill>
                              )}
                            </td>
                          )}
                          <td className="text-xs text-muted-foreground">{timestamp(r.uploaded_at)}</td>
                          <td>{open(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="divide-y md:hidden">
                  {data.rows.map((r) => (
                    <li key={r.site_id} className="space-y-3 p-4">
                      {name(r)}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="tabular-nums">
                          {cost
                            ? money(r.amount)
                            : r.actual_qty == null
                              ? ui("لا بيانات")
                              : amount(r.actual_qty) + " " + ui("فرد")}
                        </strong>
                        {review(r)}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Pill state={r.report_id ? "uploaded" : "missing"} />
                        {open(r)}
                      </div>
                      {cost && r.overrun && (
                        <p className="text-sm font-semibold text-destructive dark:text-red-300">
                          {ui("الفعلي أعلى من CTR")}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="flex items-center justify-between gap-2 border-t p-3">
              <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
                <ChevronRight aria-hidden />
                {ui("السابق")}
              </Button>
              <span aria-live="polite">
                {page + 1} / {Math.max(1, Math.ceil(data.total / 20))}
              </span>
              <Button
                variant="outline"
                disabled={(page + 1) * 20 >= data.total}
                onClick={() => setPage(page + 1)}
              >
                {ui("التالي")}
                <ChevronLeft aria-hidden />
              </Button>
            </div>
          </div>
        </>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent
          dir={direction()}
          className="max-h-[94dvh] w-[96vw] max-w-[1440px] gap-4 overflow-y-auto p-4 sm:p-6"
        >
          <DialogHeader className="min-w-0 px-7 text-start sm:text-start">
            <DialogTitle className="text-start">
              {cost ? ui("مراجعة جرد الأفراد") : ui("تفاصيل تقرير الموقع")}
            </DialogTitle>
            <DialogDescription className="text-start">
              {ui("يوم التشغيل")} · <bdi>{day}</bdi>
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <ReviewDetail
              key={selected + day}
              day={day}
              site={selected}
              cost={cost}
              userId={user?.id}
              onMatch={onMatch}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ReviewDetail({
  day,
  site,
  cost,
  userId,
  onMatch,
}: {
  day: string;
  site: string;
  cost: boolean;
  userId?: string;
  onMatch?: (site: string) => void;
}) {
  const qc = useQueryClient();
  const detail = useQuery({
    queryKey: ["daily-inventory", "detail", userId, site, day, cost],
    queryFn: () => inventoryRpc("daily_inventory_detail", { p_day: day, p_site: site, p_cost: cost }),
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const [showStock, setShowStock] = useState(false);
  const context = useQuery({
    queryKey: ["daily-inventory", "forecast", userId, site, day],
    enabled: cost && detail.isSuccess,
    retry: false,
    queryFn: () => inventoryRpc("inventory_cost_context", { p_day: day, p_site: site }),
  });
  const stock = useQuery({
    queryKey: ["daily-inventory", "materials", userId, site, day],
    enabled: cost && showStock,
    queryFn: () => inventoryRpc("daily_inventory_materials", { p_day: day, p_site: site }),
  });
  if (detail.error) return <StateNotice error={detail.error} retry={() => void detail.refetch()} />;
  if (!detail.data) return <p role="status">{ui("جارٍ تحميل التفاصيل…")}</p>;
  const data = detail.data;
  const hasReport = !!data.report.id;
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-s-4 border-s-primary bg-gradient-to-l from-primary/5 to-card p-4">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-bold text-primary">{ui(cost ? "مراجعة جرد الأفراد والكلفة" : "تفاصيل النشر")} · <bdi>{data.day}</bdi></p>
          <h3 className="font-bold [overflow-wrap:anywhere]">
            {data.site_name} · <bdi>{data.ctr_code}</bdi>
          </h3>
          <p className="text-sm text-muted-foreground">
            {ui("تقرير المواقع")} · {timestamp(data.report.updated_at)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill state={hasReport ? "uploaded" : "missing"} />
          {hasReport && <Pill state={data.state} />}
          {hasReport && <InventoryPrint data={data} cost={cost} label={states[data.state].label} />}
        </div>
      </div>
      {!hasReport && (
        <p className="rounded-xl border border-dashed p-4 text-sm">
          {ui("لم يُرفع تقرير لهذا اليوم. لا يوجد عدد فعلي أو كلفة معتمدة.")}
        </p>
      )}
      {cost && (
        <>
          <div className="grid gap-2 max-sm:[&_.erp-metric-content]:flex-row max-sm:[&_.erp-metric-content]:items-center max-sm:[&_.erp-metric-content]:justify-between max-sm:[&_.erp-metric-content]:p-3 max-sm:[&_.erp-metric-value]:m-0 max-sm:[&_.erp-metric-value]:text-base max-sm:[&_.erp-metric-content]:gap-1 max-sm:[&_.erp-metric-rule]:hidden sm:grid-cols-3">
            <MetricCard title={ui("حساب الجرد الحالي قبل التثبيت")} value={money(data.amount)} tone="primary" />
            <MetricCard
              title={ui("كلفة كميات CTR بنفس الأجر")}
              value={money(data.reference_amount)}
              tone="info"
            />
            <MetricCard
              title={
                data.amount != null && data.reference_amount != null
                  ? data.amount > data.reference_amount
                    ? ui("أعلى من كلفة CTR")
                    : data.amount < data.reference_amount
                      ? ui("أقل من كلفة CTR")
                      : ui("مطابق لكلفة CTR")
                  : ui("فرق الكلفة عن CTR")
              }
              value={
                data.amount == null || data.reference_amount == null
                  ? "—"
                  : money(Math.abs(data.amount - data.reference_amount))
              }
              tone={
                data.amount != null && data.reference_amount != null && data.amount > data.reference_amount
                  ? "destructive"
                  : "primary"
              }
            />
          </div>
          <div className="grid gap-3 rounded-xl border p-3 text-sm leading-6 sm:grid-cols-2">
            <div>
              <strong>{ui("طلب اليوم")} · </strong>
              {data.request_status
                ? ui(
                    (
                      {
                        requested: "بانتظار التخطيط",
                        planning_approved: "موافق عليه من التخطيط",
                        management_review: "قيد إدراج الكوادر",
                        finalized: "الخطة النهائية",
                      } as Record<string, string>
                    )[data.request_status] ?? "حالة غير معروفة",
                  )
                : ui("لا طلب لهذا اليوم")}
              <p>
                {ui("قرار التخطيط السابق")} ·{" "}
                {data.approval_time
                  ? ui("موافقة") + " · " + timestamp(data.approval_time)
                  : ui("لا قرار مسجلاً")}
              </p>
              {data.planning_notes && <p className="break-words">{data.planning_notes}</p>}
            </div>
            <div>
              <strong>{ui("تاريخ الخطة النهائية السارية")} · </strong>
              <bdi>{data.final_date ?? ui("لا توجد")}</bdi>
              <p className="break-words">
                {ui("سبب تجاوز الطلب")} · {data.request_reason ?? ui("غير مسجل")}
              </p>
            </div>
          </div>
          {((data.start_date && day < data.start_date) || (data.end_date && day > data.end_date)) && (
            <p role="alert" className="text-destructive">
              {ui("التاريخ خارج مدة المشروع.")}
            </p>
          )}
          <p className="text-xs leading-6 text-muted-foreground">
            {ui(
              "الفعلي هو مجموع الموقع والورشة مرة واحدة. الأجر اليومي من سجل الأجور بالدينار، بسعر صالح ليوم التشغيل. لا تُحوّل الأجور الشهرية ولا تدخل التقديرات في القرار.",
            )}
          </p>
        </>
      )}
      {cost && <section className="space-y-2 rounded-xl border p-3">
        <h4 className="font-semibold">{ui("كلفة الأفراد · دينار عراقي")}</h4>
        {context.error ? <StateNotice error={context.error} retry={() => void context.refetch()} /> :
          !context.data ? <p role="status">{ui("جارٍ تحميل التوقع…")}</p> : <>
            <div className="grid gap-2 sm:grid-cols-2">
              <MetricCard title={ui("آخر مبلغ مُعتمد لهذا اليوم")} value={context.data.approved == null ? ui("لا اعتماد") : money(context.data.approved)} />
              <MetricCard title={ui("توقع كميات CTR المتبقية")} value={context.data.remaining == null ? ui("غير مكتمل") : money(context.data.remaining)} />
            </div>
            {data.state !== "approved" && context.data.approved != null && <p className="text-destructive">{ui("المبلغ السابق يخص نسخة أقدم. الجرد الحالي غير معتمد.")}</p>}
            <p className="text-sm text-muted-foreground">{ui("التوقع يشمل كميات CTR المسجلة بأجور يومية موثقة فقط، ولا يدخل في المبلغ المعتمد.")}</p>
            {context.data.finish == null ? ui("تاريخ نهاية المشروع غير محدد") :
              context.data.start > context.data.finish ? ui("لا أيام مستقبلية متبقية") :
              <p className="text-sm"><bdi>{context.data.start} – {context.data.finish}</bdi> · {ui("أيام بلا CTR")} {context.data.missing_days} · {ui("بنود يومية بلا تسعير موثّق")} {context.data.missing_prices}</p>}
          </>}
      </section>}
      <WorkforceTable items={data.items} cost={cost} state={data.state} />
      {cost && data.items.length > 0 && (
        <p className="text-xs leading-5 text-muted-foreground">
          {ui(
            "النهائية هي الكمية الواردة في الخطة السارية. الفروقات بالأفراد مقابل كمية CTR، وليست فرقاً بين الفعلي والطلب.",
          )}
        </p>
      )}
      {hasReport && (
        <details className="rounded-xl border p-3 text-sm">
          <summary className="cursor-pointer font-semibold">
            {ui("مصدر التقرير والملاحظات")} ·{" "}
            <bdi>{data.report_version?.slice(0, 10) ?? data.report.id?.slice(0, 8)}</bdi>
          </summary>
          <p className="mt-3 break-all text-muted-foreground">
            {ui("معرّف التقرير")} · <bdi>{data.report.id}</bdi>
          </p>
          <p className="my-2 whitespace-pre-wrap break-words">
            {data.report.notes || ui("لا توجد ملاحظات.")}
          </p>
          {data.items
            .filter((i) => i.note)
            .map((i, n) => (
              <p key={n} className="break-words">
                {i.specialty} · {i.note}
              </p>
            ))}
          {cost &&
            data.items.map((i, n) => (
              <p key={n} className="border-t py-2">
                {i.specialty} ·{" "}
                {i.reference
                  ? (i.reference.is_override ? ui("استثناء يومي") : ui("فترة CTR")) +
                    " " +
                    i.reference.starts_on +
                    " — " +
                    i.reference.ends_on
                  : ui("لا يوجد CTR")}
                {" · "}
                {ui("آخر تحديث للأجر")} {timestamp(i.wage_updated_at)}
              </p>
            ))}
        </details>
      )}
      <details className="rounded-xl border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          {ui("الآليات")} · {ui("خارج كلفة الأفراد")}
        </summary>
        {data.equipment.length ? (
          data.equipment.map((e, n) => (
            <p key={n} className="mt-2">
              {e.name} · {amount(e.total)} {ui("آلية")} · {ui("عاملة")} {amount(e.working)} · {ui("متوقفة")}{" "}
              {amount(e.idle)}
            </p>
          ))
        ) : (
          <p className="mt-2">{ui("لا توجد بنود آليات في التقرير.")}</p>
        )}
      </details>
      {cost && (
        <details
          onToggle={(e) => setShowStock(e.currentTarget.open)}
          className="rounded-xl border p-3 text-sm"
        >
          <summary className="cursor-pointer font-semibold">
            {ui("مواد الموقع حسب صلاحيات المخزن")} · {ui("خارج كلفة الأفراد")}
          </summary>
          {stock.error ? (
            <StateNotice error={stock.error} retry={() => void stock.refetch()} />
          ) : stock.isLoading ? (
            <p role="status">{ui("جارٍ التحميل…")}</p>
          ) : stock.data?.length ? (
            stock.data.map((m) => (
              <p key={m.item_id} className="mt-2">
                {m.item_name} · {m.unit} · {ui("مصروف")} {amount(m.issued)} · {ui("مرتجع")}{" "}
                {amount(m.returned)}
              </p>
            ))
          ) : (
            <p className="mt-2">{ui("لا توجد حركات مواد متاحة لهذا الحساب واليوم.")}</p>
          )}
        </details>
      )}
      {cost && !!data.history?.length && (
        <details className="rounded-xl border p-3 text-sm" open>
          <summary className="cursor-pointer font-semibold">
            {ui("سجل قرارات التخطيط")} · {data.history.length}
          </summary>
          {data.history.map((d) => (
            <div key={d.id} className="mt-3 flex flex-wrap items-center gap-2 border-t pt-2">
              <Pill state={d.outcome} />
              <bdi>{d.version.slice(0, 10)}</bdi>
              {timestamp(d.at)}
              {d.amount != null && <strong>{money(d.amount)}</strong>}
              <span className="break-all text-xs text-muted-foreground">
                {ui("المنفذ")} · <bdi>{d.actor}</bdi>
              </span>
              {d.reason && <p className="w-full break-words">{d.reason}</p>}
            </div>
          ))}
        </details>
      )}
      {cost && data.token && (
        <Decision
          key={data.token}
          data={data}
          site={site}
          busy={detail.isFetching}
          refresh={async()=>{await qc.invalidateQueries({queryKey:["daily-inventory"]});await qc.invalidateQueries({queryKey:["projects-dashboard"]})}}
        />
      )}
      {!cost && data.state === "returned" && data.return_reason && (
        <p className="rounded-xl border border-destructive/30 p-3 text-sm">
          {ui("سبب الإعادة")} · {data.return_reason}
        </p>
      )}
      {!cost && onMatch && (
        <Button variant="outline" className="min-h-11 w-full whitespace-normal" onClick={() => onMatch(site)}>
          {ui("فتح مقارنة الخطة ومطابقة البصمة")}
        </Button>
      )}
    </div>
  );
}

function Decision({
  data,
  site,
  busy,
  refresh,
}: {
  data: InventoryDetail;
  site: string;
  busy: boolean;
  refresh: () => Promise<void>;
}) {
  const [numbers,setNumbers]=useState<Record<string,string>>({});
  const roster=reconcileRoster(data.items,numbers);
  const candidates=useMutation({
    mutationFn:()=>inventoryRpc("inventory_candidate_numbers",{p_day:data.day,p_site:site}),
    onSuccess:rows=>{
      const next={...numbers};
      let skipped=0;
      for(const row of rows){
        const line=data.items.find(i=>i.specialty===row.specialty);
        if(!line?.cid || !line.actual){skipped++;continue;}
        next[line.cid]=employeeNumbers((next[line.cid]??"")+" "+row.number).join(" ");
      }
      setNumbers(next);
      if(skipped) toast.warning("تحتاج مطابقة يدوية · "+skipped);
      else if(!rows.length) toast.info("لا توجد أرقام مطابقة متاحة. يمكنك إدخالها يدويًا.");
    },
    onError:()=>toast.error("تعذرت المطابقة التلقائية. راجع الأرقام يدويًا.")
  });
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const [reasonRequired, setReasonRequired] = useState(false);
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState("");
  const action = useMutation({
    mutationFn: (outcome: "approved" | "returned") =>
      inventoryRpc("decide_rostered_inventory", {
        p_people: outcome==="approved" ? roster.people : [],
        p_day: data.day,
        p_site: site,
        p_token: data.token,
        p_reason: reason.trim() || null,
        p_outcome: outcome,
      }),
    retry: false,
    onSuccess: async (_, outcome) => {
      toast.success(
        outcome === "approved" ? ui("ثُبّتت كلفة جرد الأفراد لهذا الإصدار") : ui("أُعيد التقرير للتصحيح"),
      );
      await refresh();
    },
    onError: async (error) => {
      toast.error(error.message);
      await refresh();
    },
  });
  if (data.state === "missing" || data.state === "approved" || data.state === "returned") return null;
  const blocked = busy || action.isPending || candidates.isPending;
  const ready = data.state === "pending" && data.amount != null;
  const problems = data.items.flatMap((line) =>
    line.issue ? [`${line.specialty} · ${ui(issues[line.issue])}`] : [],
  );
  if ((data.start_date && data.day < data.start_date) || (data.end_date && data.day > data.end_date)) {
    problems.unshift(ui("التاريخ خارج مدة المشروع."));
  }
  if (!data.items.length) problems.push(ui("أضف جرد التخصصات إلى التقرير اليومي."));
  function submit(outcome: "approved" | "returned") {
    if (blocked || (outcome === "approved" && (!ready || roster.errors.length))) return;
    if ((outcome === "returned" || data.overrun) && !reason.trim()) {
      setReasonRequired(true);
      reasonField.current?.focus();
      return;
    }
    action.mutate(outcome);
  }
  return (
    <section className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
      <h3 className="font-bold">
        {ui("قرار التخطيط")} · <bdi>{data.version?.slice(0, 10)}</bdi>
      </h3>
      {ready && <fieldset className="space-y-3 rounded-xl border bg-card p-3" disabled={blocked}>
        <legend className="px-2 font-bold">مطابقة الأفراد · يوم العمل</legend>
        <div className="flex flex-wrap items-center justify-between gap-2"><strong className="rounded-full border bg-primary/10 px-3 py-1 text-primary">{roster.count} فرد فريد</strong>
        <Button type="button" variant="outline" onClick={()=>candidates.mutate()}>{candidates.isPending?"جارٍ الربط…":"اقتراح من البصمة والورش"}</Button></div>
        <p className="text-xs leading-6">راجع الأرقام الوظيفية الفعلية لكل تخصص، وافصلها بمسافة أو فاصلة. يُحتسب الرقم مرة واحدة مهما تعددت الورديات. الاقتراح لا يثبت حضور الوردية الليلية وحده.</p>
        {data.items.filter(l=>l.actual && l.cid).map(l=><label key={l.cid} className="grid gap-2 border-t pt-2 sm:grid-cols-[1fr_2fr_auto] sm:items-center">
          <span className="break-words">{l.specialty}</span>
          <textarea className="min-w-0 rounded-lg border bg-background p-2 font-mono focus-visible:ring-2 focus-visible:ring-primary" dir="ltr" rows={2} placeholder="1001, 1002" value={numbers[l.cid!]??""} onChange={e=>setNumbers({...numbers,[l.cid!]:e.target.value})}/>
          <bdi className="tabular-nums">{employeeNumbers(numbers[l.cid!]??"").length} / {l.actual}</bdi>
        </label>)}
        <p role="status" className={roster.errors.length?"text-destructive":"text-primary"}>{roster.errors.length?roster.errors.slice(0,3).join(" | "):"العدد مطابق · يتحقق الخادم من الأرقام والتكرار عند الاعتماد"}</p>
      </fieldset>}
      {!ready ? (
        <div role="status" className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="font-semibold">
            {checked && !busy ? ui("ما زالت هناك نواقص تمنع الاعتماد") : ui("نواقص تمنع اعتماد الجرد")}
          </p>
          <ul className="max-h-40 list-inside list-disc overflow-auto [overflow-wrap:anywhere]">
            {problems.length ? problems.map((problem, index) => <li key={index}>{problem}</li>) : (
              <li>{ui("راجع اكتمال الجرد والتسعير لهذا اليوم.")}</li>
            )}
          </ul>
          <p>{ui("صحّح النواقص ثم أعد الفحص، أو أعد التقرير للتصحيح مع ذكر السبب.")}</p>
        </div>
      ) : data.overrun && (
        <p className="flex items-center gap-2 text-sm font-semibold text-destructive dark:text-red-300">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          {ui("الفعلي أعلى من CTR. يلزم توثيق السبب للاعتماد.")}
        </p>
      )}
      <label className="grid gap-2 text-sm font-medium">
        {ui("سبب الإعادة أو اعتماد التجاوز")}
        <Textarea
          ref={reasonField}
          value={reason}
          maxLength={1000}
          onChange={(e) => {
            setReason(e.target.value);
            if (e.target.value.trim()) setReasonRequired(false);
          }}
          aria-invalid={reasonRequired}
          aria-describedby={reasonRequired ? "inventory-reason-error" : undefined}
          className="bg-card"
          disabled={blocked}
        />
      </label>
      {reasonRequired && (
        <p id="inventory-reason-error" role="alert" className="text-sm font-semibold text-destructive dark:text-red-300">
          {ui("اكتب سبباً واضحاً في الحقل أعلاه ثم اضغط الزر مرة أخرى.")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {ready ? (
          <Button type="button" disabled={blocked || roster.errors.length>0} onClick={() => submit("approved")}>
            {action.isPending && action.variables === "approved" ? ui("جارٍ الاعتماد…") : ui("اعتماد جرد اليوم وكلفته")}
          </Button>
        ) : (
          <Button type="button" disabled={blocked} onClick={() => {
            setChecked(true);
            void refresh();
          }}>
            <RefreshCw className={busy ? "animate-spin" : undefined} aria-hidden />
            {busy ? ui("جارٍ الفحص…") : ui("إعادة فحص الجرد والكلفة")}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={blocked} onClick={() => submit("returned")}>
          {action.isPending && action.variables === "returned" ? ui("جارٍ الإعادة…") : ui("إعادة للتصحيح")}
        </Button>
      </div>
      {action.error && (
        <p role="alert" className="break-words text-sm text-destructive">
          {action.error.message}
        </p>
      )}
    </section>
  );
}

function LineState({ item, state }: { item: InventoryLine; state: InventoryDetail["state"] }) {
  if (item.issue) return <Pill state="incomplete">{ui(issues[item.issue])}</Pill>;
  if ((item.actual_delta ?? 0) > 0)
    return (
      <Pill state="returned" alert>
        {state === "approved" ? ui("تجاوز موثّق") : state === "returned" ? ui("تجاوز CTR") : ui("يلزم سبب")}
      </Pill>
    );
  return <Pill state="approved">{ui("مكتمل")}</Pill>;
}

function WorkforceTable({
  items,
  cost,
  state,
}: Pick<InventoryDetail, "items" | "state"> & { cost: boolean }) {
  if (!items.length)
    return (
      <div className="rounded-xl border border-dashed p-4 text-center text-sm">
        {ui("لا توجد بنود جرد أفراد متاحة.")}
      </div>
    );
  const headings = cost
    ? [
        "CTR",
        "المطلوب",
        "النهائية",
        "موقع",
        "ورشة",
        "الفعلي",
        "الطلب عن CTR",
        "الفعلي عن CTR",
        "الأجر اليومي",
        "كلفة الجرد",
        "التحقق",
      ]
    : ["موقع", "ورشة", "الفعلي"];
  return (
    <>
      <div className="space-y-2 md:hidden">
        {items.map((line, n) => (
          <details key={n} className="rounded-xl border bg-card p-3 text-sm">
            <summary className="cursor-pointer font-bold">
              {line.specialty}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {ui("الفعلي")} ·{" "}
                  {line.actual == null ? ui("لا بيانات") : amount(line.actual) + " " + ui("فرد")}
                </span>
                {cost && <LineState item={line} state={state} />}
              </div>
              {cost && (
                <span className="mt-2 block text-primary">
                  {ui("كلفة الجرد")} · {money(line.line_cost)}
                </span>
              )}
            </summary>
            <dl className="mt-3 grid grid-cols-2 gap-3 border-t pt-3 tabular-nums">
              {[
                ["موقع", amount(line.on_site)],
                ["ورشة", amount(line.workshop)],
                ...(cost
                  ? [
                      ["CTR", amount(line.ctr)],
                      ["المطلوب", amount(line.requested)],
                      ["النهائية", amount(line.planned)],
                      ["الأجر اليومي", money(line.rate)],
                      ["الطلب عن CTR", <Difference n={line.request_delta} />],
                      ["الفعلي عن CTR", <Difference n={line.actual_delta} />],
                    ]
                  : []),
              ].map(([label, val]) => (
                <div key={String(label)}>
                  <dt className="text-xs text-muted-foreground">{ui(String(label))}</dt>
                  <dd className="mt-1 font-semibold">{val}</dd>
                </div>
              ))}
            </dl>
            {line.note && <p className="mt-3 break-words">{line.note}</p>}
          </details>
        ))}
      </div>
      <div
        role="region"
        aria-label={ui("تفاصيل جرد الأفراد")}
        tabIndex={0}
        className="hidden max-h-[55vh] overflow-auto rounded-xl border focus-visible:ring-2 focus-visible:ring-primary md:block"
      >
        <table
          className={cn(
            "w-full border-separate border-spacing-0 text-center text-sm tabular-nums [&_td]:border-b [&_td]:px-3 [&_td]:py-4 [&_th]:border-b [&_th]:px-3 [&_th]:py-3",
            cost && "min-w-[1210px]",
          )}
        >
          <caption className="sr-only">{ui("الأعداد بالأفراد والكلفة بالدينار العراقي")}</caption>
          <thead className="sticky top-0 z-20 whitespace-nowrap bg-muted">
            <tr className="bg-primary text-primary-foreground">
              <th rowSpan={2} scope="col" className="sticky start-0 z-10 min-w-40 bg-primary text-start">
                {ui("التخصص · فرد")}
              </th>
              {cost && <th scope="colgroup">{ui("المرجع")}</th>}
              <th scope="colgroup" colSpan={cost ? 5 : 3} className="bg-black/10">
                {cost ? ui("الطلب والتنفيذ") : ui("جرد الأفراد")}
              </th>
              {cost && (
                <>
                  <th scope="colgroup" colSpan={2}>
                    {ui("الفروقات")}
                  </th>
                  <th scope="colgroup" colSpan={2} className="bg-black/10">
                    {ui("الكلفة · د.ع")}
                  </th>
                  <th scope="colgroup">{ui("القرار")}</th>
                </>
              )}
            </tr>
            <tr className="bg-muted text-xs">
              {headings.map((title) => (
                <th key={title} scope="col">
                  {ui(title)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((line, n) => (
              <tr key={n} className="group even:bg-muted/30 hover:bg-primary/5">
                <th
                  scope="row"
                  className="sticky start-0 z-10 max-w-52 break-words bg-card text-start group-hover:bg-accent"
                >
                  {line.specialty}
                </th>
                {cost && (
                  <>
                    <td className="font-bold text-primary">{amount(line.ctr)}</td>
                    <td>{amount(line.requested)}</td>
                    <td>{amount(line.planned)}</td>
                  </>
                )}
                <td>{amount(line.on_site)}</td>
                <td>{amount(line.workshop)}</td>
                <td className="bg-primary/5 font-bold">{amount(line.actual)}</td>
                {cost && (
                  <>
                    <td>
                      <Difference n={line.request_delta} />
                    </td>
                    <td>
                      <Difference n={line.actual_delta} />
                    </td>
                    <td>{amount(line.rate)}</td>
                    <td className="font-bold">{amount(line.line_cost)}</td>
                    <td>
                      <LineState item={line} state={state} />
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
