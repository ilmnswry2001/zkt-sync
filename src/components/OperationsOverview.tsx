import { useMemo, useState } from "react";
import "./operations-overview.css";
import { Link } from "@tanstack/react-router";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowUpLeft,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  FileSignature,
  Fingerprint,
  HardHat,
  MapPinned,
  Radar,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import type { ExecutiveDashboardSummary } from "@/lib/dashboard-summary";
import { displayLocale, ui } from "@/lib/ui-language";
import { useAuth } from "@/hooks/use-auth";
import { ExecutiveIntelligenceCard } from "@/components/ExecutiveIntelligenceCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const formatCount = (value?: number | null) =>
  value == null ? "—" : value.toLocaleString(displayLocale());

const formatIQD = (value: number) =>
  `${Math.round(value).toLocaleString(displayLocale())} ${ui("د.ع")}`;

const formatBaghdadDateTime = (value: string | number | null | undefined) =>
  value
    ? new Date(value).toLocaleString(displayLocale(), {
        timeZone: "Asia/Baghdad",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : ui("لم تتم المزامنة بعد");

const formatShortDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(displayLocale(), {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });

type Props = {
  summary: ExecutiveDashboardSummary;
  refresh: () => void;
  fetching: boolean;
  historyMessage?: string;
};

export function OperationsOverview({ summary, refresh, fetching, historyMessage }: Props) {
  const { canAccessSection } = useAuth();
  const [selectedDay, setSelectedDay] = useState<string>("");
  const [workshopQuery, setWorkshopQuery] = useState("");

  const trendChartData = useMemo(
    () =>
      summary.trend.map((item) => ({
        ...item,
        day: formatShortDay(item.date),
      })),
    [summary.trend],
  );

  const selectedTrendDay =
    trendChartData.find((item) => item.date === selectedDay) ??
    [...trendChartData].reverse().find((item) => item.hasData) ??
    trendChartData[trendChartData.length - 1];

  const avgSevenDayRate = useMemo(() => {
    const valid = trendChartData.filter((d) => d.hasData && d.rate != null);
    if (!valid.length) return null;
    return Math.round(valid.reduce((sum, d) => sum + (d.rate ?? 0), 0) / valid.length);
  }, [trendChartData]);

  const filteredWorkshops = useMemo(() => {
    const q = workshopQuery.trim().toLowerCase();
    if (!q) return summary.workshops.items;
    return summary.workshops.items.filter((item) => item.name.toLowerCase().includes(q));
  }, [summary.workshops.items, workshopQuery]);

  const sitesCompletionPct = summary.sites.active
    ? Math.round((summary.sites.reported / summary.sites.active) * 100)
    : 0;

  const tasksCompletionPct = summary.tasksToday.total
    ? Math.round((summary.tasksToday.completed / summary.tasksToday.total) * 100)
    : 0;

  const urgentActionCount =
    summary.devices.staleCount +
    summary.sites.missing +
    (summary.attendanceToday.suspiciousCount > 0 ? 1 : 0) +
    (summary.formsPendingCount > 0 ? 1 : 0);

  const [panel, setPanel] = useState("workshops");
  const attendance = summary.attendanceToday;
  const jump = (id: string) => {
    setPanel(id);
    const target = document.getElementById("overview-operations");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  };
  return (
    <div className="overview space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{ui("نظرة عامة")}</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {new Date(`${summary.today}T12:00:00+03:00`).toLocaleDateString(displayLocale(), {
              dateStyle: "full",
              timeZone: "Asia/Baghdad",
            })}
            {" · "}
            {ui("توقيت بغداد")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2 rounded-full bg-emerald-500" />
            {ui("آخر تحديث")} {formatBaghdadDateTime(summary.generatedAt)}
          </span>
          <Button variant="outline" size="sm" onClick={refresh} disabled={fetching}>
            <RefreshCw className={fetching ? "animate-spin" : ""} />
            {ui("تحديث")}
          </Button>
          {canAccessSection("/command-center") && (
            <Button asChild size="sm">
              <Link to="/command-center">
                <Radar />
                {ui("مركز العمليات الحي")}
              </Link>
            </Button>
          )}
        </div>
      </header>
      <section className="overview-stats" aria-label={ui("مؤشرات الأداء الرئيسية")}>
        <article className="overview-stat overview-present">
          <div>
            <UserCheck />
            {ui("حضور اليوم")}
          </div>
          <div className="flex items-center justify-between gap-1">
            <strong>{formatCount(attendance.present)}</strong>
            <div
              className="overview-ring"
              style={{
                background: `conic-gradient(#c7fa85 ${Math.min(100, Math.max(0, attendance.rate ?? 0))}%,#ffffff30 0)`,
              }}
            >
              <b>{formatCount(attendance.rate)}٪</b>
            </div>
          </div>
          <p>
            {ui("غائب")} <b>{formatCount(attendance.absent)}</b> · {ui("متأخر")}{" "}
            <b>{formatCount(attendance.late)}</b> · {ui("غير مكتمل")}{" "}
            <b>{formatCount(attendance.incomplete)}</b>
          </p>
        </article>
        <article className="overview-stat overview-staff">
          <div>
            <Users />
            {ui("الموظفون النشطون")}
          </div>
          <strong>{formatCount(summary.workforce.totalActive)}</strong>
          <p>
            {ui("شهري")} <b>{formatCount(summary.workforce.monthlyCount)}</b> · {ui("أجر يومي")}{" "}
            <b>{formatCount(summary.workforce.dailyCount)}</b>
          </p>
        </article>
        <article className="overview-stat overview-sites">
          <div>
            <MapPinned />
            {ui("تقارير المواقع")}
          </div>
          <strong>
            <bdi>
              {formatCount(summary.sites.reported)} {ui("من")} {formatCount(summary.sites.active)}
            </bdi>
          </strong>
          <div className="space-y-2">
            <Progress
              value={sitesCompletionPct}
              className="h-1.5"
              aria-label={ui("نسبة رفع تقارير المواقع")}
            />
            <p>
              {ui("بانتظار التقرير")} <b>{formatCount(summary.sites.missing)}</b>
            </p>
          </div>
        </article>
        <article className="overview-stat overview-cost">
          <div>
            <CircleDollarSign />
            {ui("التكلفة الشهرية التقديرية")}
          </div>
          <strong>{formatIQD(summary.workforce.monthlySiteCost)}</strong>
          <p>
            {ui("إضافي الشهر")}{" "}
            <b>{historyMessage ?? formatCount(summary.overtimeThisMonth) + " " + ui("ساعة")}</b>
          </p>
        </article>
      </section>
      <nav className="overview-jumps" aria-label={ui("التنقل داخل لوحة التحكم")}>
        {[
          {
            id: "workshops",
            icon: HardHat,
            label: ui("جرد الورش"),
            count:
              formatCount(summary.workshops.savedCount) +
              " " +
              ui("من") +
              " " +
              formatCount(summary.workshops.total),
          },
          {
            id: "devices",
            icon: Fingerprint,
            label: ui("الأجهزة المتصلة"),
            count:
              formatCount(summary.devices.connected) +
              " " +
              ui("من") +
              " " +
              formatCount(summary.devices.total),
          },
          {
            id: "governance",
            icon: ClipboardCheck,
            label: ui("المهام المنجزة"),
            count:
              formatCount(summary.tasksToday.completed) +
              " " +
              ui("من") +
              " " +
              formatCount(summary.tasksToday.total),
          },
        ].map(({ id, icon: Icon, label, count }) => (
          <button key={id} type="button" onClick={() => jump(id)}>
            <Icon />
            {label}
            <bdi>{count}</bdi>
            <ArrowUpLeft className="ms-auto ltr:rotate-90" />
          </button>
        ))}
      </nav>

      {/* Main Asymmetric Analytical & Action Grid */}
      <div className="overview-grid">
        {/* Left/Primary Column */}
        <div className="min-w-0 space-y-5">
          {/* 7-Day Attendance Trend */}
          <Card className="min-w-0">
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="h-5 w-5 text-primary" />
                  {ui("اتجاه الحضور · آخر 7 أيام")}
                </CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  {selectedTrendDay?.hasData
                    ? `${selectedTrendDay.day}: ${formatCount(selectedTrendDay.present)} ${ui("حاضر من")} ${formatCount(selectedTrendDay.total)} ${ui("موظف نشط")} (${formatCount(selectedTrendDay.rate)}٪)`
                    : ui("اختر يوماً لاستعراض تفاصيل الحضور")}
                </p>
              </div>
              {avgSevenDayRate != null && (
                <Badge variant="secondary" className="w-fit tabular-nums">
                  {ui("متوسط الأسبوع: ")}
                  {formatCount(avgSevenDayRate)}٪
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {trendChartData.some((d) => d.hasData) ? (
                <div className="h-52 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={trendChartData}
                      margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="attendanceTrendFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        vertical={false}
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                      />
                      <XAxis
                        dataKey="day"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11 }}
                        stroke="var(--muted-foreground)"
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 12 }}
                        stroke="var(--muted-foreground)"
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const point = payload[0].payload as (typeof trendChartData)[number];
                          return (
                            <div
                              dir="rtl"
                              className="rounded-xl border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
                            >
                              <p className="font-bold">{point.day}</p>
                              <p className="mt-1 text-primary font-semibold tabular-nums">
                                {point.rate != null ? `${formatCount(point.rate)}٪` : "—"}
                              </p>
                              <p className="mt-0.5 text-muted-foreground tabular-nums">
                                {formatCount(point.present)} / {formatCount(point.total)}{" "}
                                {ui("موظف")}
                              </p>
                            </div>
                          );
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="rate"
                        stroke="var(--primary)"
                        strokeWidth={2.5}
                        fill="url(#attendanceTrendFill)"
                        connectNulls={false}
                        dot={{ r: 3.5, fill: "var(--primary)", strokeWidth: 0 }}
                        activeDot={{ r: 5.5, fill: "var(--primary)" }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-48 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
                  {historyMessage ??
                    (fetching
                      ? ui("جارٍ تحميل الحضور…")
                      : ui("لا توجد بيانات حضور مسجلة خلال آخر 7 أيام."))}
                </div>
              )}

              {/* Interactive Day Selector Pills */}
              <div className="overview-days" role="group" aria-label={ui("أيام الأسبوع")}>
                {trendChartData.map((item) => {
                  const active = selectedTrendDay?.date === item.date;
                  return (
                    <button
                      key={item.date}
                      aria-pressed={active}
                      type="button"
                      onClick={() => setSelectedDay(item.date)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        active
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "border-border/70 bg-muted/35 text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      <span>{item.day}</span>
                      <span className="block tabular-nums font-bold">
                        {item.rate != null ? `${formatCount(item.rate)}٪` : "—"}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
                <b>{ui("مصادر الحضور اليوم")}</b>
                {[
                  [ui("البصمة"), attendance.sourceCounts.device, "bg-emerald-500"],
                  [ui("الهاتف"), attendance.sourceCounts.mobile_self, "bg-indigo-500"],
                  [ui("الوكيل"), attendance.sourceCounts.zk_agent, "bg-amber-500"],
                ].map(([name, count, color]) => (
                  <span key={name} className="inline-flex items-center gap-1.5">
                    <span className={`size-2 rounded-full ${color}`} />
                    {name}
                    <b className="text-foreground">{formatCount(Number(count))}</b>
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Unified Operational Tabs (Workshops / Devices / Governance) */}
          <Card id="overview-operations" tabIndex={-1} className="min-w-0 scroll-mt-4">
            <Tabs value={panel} onValueChange={setPanel}>
              <CardHeader className="gap-3 border-b pb-3">
                <CardTitle className="text-base">{ui("التشغيل والانضباط")}</CardTitle>
                <TabsList className="flex w-full flex-wrap h-auto gap-1 [&>button]:flex-1">
                  <TabsTrigger value="workshops" className="gap-1.5 text-xs">
                    <HardHat className="h-3.5 w-3.5" />
                    <span>{ui("الورش")}</span>
                    <Badge variant="secondary" className="px-1.5 py-0 text-[10px] tabular-nums">
                      {formatCount(summary.workshops.savedCount)}/
                      {formatCount(summary.workshops.total)}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger value="devices" className="gap-1.5 text-xs">
                    <Fingerprint className="h-3.5 w-3.5" />
                    <span>{ui("الأجهزة")}</span>
                    <Badge
                      variant={summary.devices.staleCount > 0 ? "destructive" : "secondary"}
                      className="px-1.5 py-0 text-[10px] tabular-nums"
                    >
                      {formatCount(summary.devices.connected)}/{formatCount(summary.devices.total)}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger value="governance" className="gap-1.5 text-xs">
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    <span>{ui("المهام والجزاءات")}</span>
                  </TabsTrigger>
                </TabsList>
              </CardHeader>

              <CardContent className="p-4 sm:p-5">
                {/* Tab 1: Daily Workshops */}
                <TabsContent value="workshops" className="mt-0 space-y-3">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative flex-1 sm:max-w-xs">
                      <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={workshopQuery}
                        onChange={(e) => setWorkshopQuery(e.target.value)}
                        placeholder={ui("ابحث باسم الورشة…")}
                        aria-label={ui("بحث في جرد الورش")}
                        className="pr-9"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>
                        {ui("إجمالي الكادر:")}{" "}
                        <strong className="text-foreground tabular-nums">
                          {formatCount(summary.workshops.totalRoster)}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        {ui("الحاضرون المسجلون:")}{" "}
                        <strong className="text-foreground tabular-nums">
                          {formatCount(summary.workshops.totalPresent)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {filteredWorkshops.length > 0 ? (
                    <div className="max-h-80 overflow-auto rounded-xl border">
                      <table className="w-full text-right text-sm">
                        <thead>
                          <tr>
                            <th>{ui("الورشة")}</th>
                            <th>{ui("الكادر")}</th>
                            <th>{ui("الحاضرون")}</th>
                            <th>{ui("حالة الجرد")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredWorkshops.map((w) => (
                            <tr key={w.id}>
                              <td className="font-medium">
                                {canAccessSection("/attendance") ? (
                                  <Link
                                    to="/attendance"
                                    search={{ workshop: w.id }}
                                    className="text-primary hover:underline"
                                  >
                                    {w.name}
                                  </Link>
                                ) : (
                                  w.name
                                )}
                              </td>
                              <td className="tabular-nums">{formatCount(w.roster)}</td>
                              <td className="tabular-nums">
                                {w.saved ? formatCount(w.present) : "—"}
                              </td>
                              <td>
                                <Badge
                                  variant={w.saved ? "secondary" : "outline"}
                                  className={
                                    w.saved
                                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                                      : "border-amber-400/60 text-amber-800 dark:text-amber-200"
                                  }
                                >
                                  {w.saved ? ui("تم حفظ الجرد") : ui("بانتظار الجرد")}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                      {summary.workshops.total === 0
                        ? ui("لا توجد ورش نشطة")
                        : ui("لا توجد ورش مطابقة للبحث")}
                    </p>
                  )}
                </TabsContent>

                {/* Tab 2: Devices Sync Health */}
                <TabsContent value="devices" className="mt-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                        {ui("متصلة خلال 24 ساعة: ")}
                        {formatCount(summary.devices.connected)}
                      </Badge>
                      <Badge variant={summary.devices.staleCount > 0 ? "destructive" : "outline"}>
                        {ui("متأخرة المزامنة: ")}
                        {formatCount(summary.devices.staleCount)}
                      </Badge>
                      <Badge variant="outline">
                        {ui("غير نشطة: ")}
                        {formatCount(summary.devices.inactive)}
                      </Badge>
                    </div>
                    {canAccessSection("/devices") && (
                      <Link
                        to="/devices"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        {ui("إدارة الأجهزة")}
                        <ArrowUpLeft className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>

                  {summary.devices.items.length > 0 ? (
                    <div className="max-h-80 space-y-2 overflow-y-auto pe-1">
                      {summary.devices.items.map((device) => (
                        <div
                          key={device.id}
                          className={`flex flex-col justify-between gap-2 rounded-xl border p-3 sm:flex-row sm:items-center ${
                            device.stale
                              ? "border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/20"
                              : "bg-card"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Badge variant={device.connected ? "default" : "secondary"}>
                              {device.connected
                                ? ui("متصل")
                                : device.status === "active"
                                  ? ui("غير متصل")
                                  : ui("غير نشط")}
                            </Badge>
                            <span className="truncate font-medium">{device.name}</span>
                          </div>
                          <div className="flex items-center justify-between gap-3 sm:justify-end">
                            <span className="text-xs text-muted-foreground">
                              {ui("آخر مزامنة: ")}
                              {formatBaghdadDateTime(device.last_sync_at)}
                            </span>
                            {device.stale && canAccessSection("/devices") && (
                              <Link
                                to="/devices"
                                hash={`device-${device.id}`}
                                className="shrink-0 text-xs font-semibold text-primary hover:underline"
                              >
                                {ui("فتح")}
                              </Link>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                      {ui("لا توجد أجهزة مسجلة بعد.")}
                    </p>
                  )}
                </TabsContent>

                {/* Tab 3: Forms, Tasks, Overtime & Penalties */}
                <TabsContent value="governance" className="mt-0 space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border bg-muted/25 p-3.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{ui("الوقت الإضافي · الشهر")}</span>
                        <CalendarClock className="h-4 w-4 text-primary" />
                      </div>
                      <p className="mt-2 text-2xl font-bold tabular-nums">
                        {historyMessage ?? (
                          <>
                            {summary.overtimeThisMonth.toLocaleString(displayLocale())} {ui("ساعة")}
                          </>
                        )}
                      </p>
                      {canAccessSection("/monthly") && (
                        <Link
                          to="/monthly"
                          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          {ui("التقرير الشهري")}
                          <ArrowUpLeft className="h-3 w-3" />
                        </Link>
                      )}
                    </div>

                    <div className="rounded-xl border bg-muted/25 p-3.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{ui("الاستمارات والموافقات")}</span>
                        <FileSignature className="h-4 w-4 text-primary" />
                      </div>
                      <p className="mt-2 text-2xl font-bold tabular-nums">
                        {formatCount(summary.formsPendingCount)}
                      </p>
                      <p className="text-xs text-muted-foreground">{ui("بانتظار التنفيذ")}</p>
                      {canAccessSection("/attendance-forms") && (
                        <Link
                          to="/attendance-forms"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          {ui("مراجعة الاستمارات")}
                          <ArrowUpLeft className="h-3 w-3" />
                        </Link>
                      )}
                    </div>

                    <div className="rounded-xl border bg-muted/25 p-3.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{ui("مهام الفريق اليوم")}</span>
                        <ClipboardCheck className="h-4 w-4 text-primary" />
                      </div>
                      <p className="mt-2 text-2xl font-bold tabular-nums">
                        {formatCount(summary.tasksToday.completed)} /{" "}
                        {formatCount(summary.tasksToday.total)}
                      </p>
                      <Progress
                        value={tasksCompletionPct}
                        className="mt-2 h-1.5"
                        aria-label={ui("نسبة إنجاز مهام اليوم")}
                      />
                    </div>
                  </div>

                  {/* Penalties Summary */}
                  <div className="rounded-xl border p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-sm font-bold">
                        <AlertTriangle className="h-4 w-4 text-primary" />
                        {ui("العقوبات والتغييب · هذا الشهر")}
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge className="bg-emerald-600 text-white">
                          {ui("منفذة: ")}
                          {formatCount(summary.penaltiesMonth.executed)}
                        </Badge>
                        <Badge variant="outline">
                          {ui("غير منفذة: ")}
                          {formatCount(summary.penaltiesMonth.pending)}
                        </Badge>
                      </div>
                    </div>

                    {summary.penaltiesMonth.total > 0 ? (
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-muted/50 p-2.5">
                          <p className="text-xs text-muted-foreground">{ui("استقطاع")}</p>
                          <p className="mt-1 text-lg font-bold tabular-nums">
                            {formatCount(summary.penaltiesMonth.deduction)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-muted/50 p-2.5">
                          <p className="text-xs text-muted-foreground">{ui("غياب")}</p>
                          <p className="mt-1 text-lg font-bold tabular-nums">
                            {formatCount(summary.penaltiesMonth.absence)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-muted/50 p-2.5">
                          <p className="text-xs text-muted-foreground">{ui("إنذار")}</p>
                          <p className="mt-1 text-lg font-bold tabular-nums">
                            {formatCount(summary.penaltiesMonth.warning)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {ui("لا توجد عقوبات مسجلة هذا الشهر.")}
                      </p>
                    )}
                  </div>
                </TabsContent>
              </CardContent>
            </Tabs>
          </Card>
        </div>

        {/* Right/Action Column */}
        <div className="min-w-0 space-y-5">
          {/* Action Center */}
          <Card className="min-w-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle
                  className={`h-5 w-5 ${urgentActionCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}
                />
                {ui("يحتاج متابعة فورية")}
              </CardTitle>
              <Badge
                variant={urgentActionCount > 0 ? "secondary" : "outline"}
                className="tabular-nums"
              >
                {formatCount(urgentActionCount)}
              </Badge>
            </CardHeader>
            <CardContent className="max-h-96 space-y-4 overflow-y-auto">
              {urgentActionCount === 0 ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-300/80 bg-emerald-50/70 p-3.5 text-sm text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>{ui("جميع المواقع والأجهزة مستقرة ولا توجد متابعات متأخرة.")}</span>
                </div>
              ) : (
                <>
                  {summary.attendanceToday.suspiciousCount > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-red-300/80 bg-red-50/75 p-3 text-sm dark:border-red-500/30 dark:bg-red-950/25">
                      <div>
                        <p className="font-semibold text-red-900 dark:text-red-200">
                          {ui("محاولات بصمة مشبوهة اليوم")}
                        </p>
                        <p className="text-xs text-red-800/80 dark:text-red-300/80 tabular-nums">
                          {formatCount(summary.attendanceToday.suspiciousCount)}{" "}
                          {ui("حركة بحاجة للتدقيق")}
                        </p>
                      </div>
                      {canAccessSection("/attendance") && (
                        <Button asChild size="sm" variant="outline">
                          <Link to="/attendance">{ui("مراجعة")}</Link>
                        </Button>
                      )}
                    </div>
                  )}

                  {summary.formsPendingCount > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border bg-muted/40 p-3 text-sm">
                      <div>
                        <p className="font-semibold">{ui("استمارات بانتظار التنفيذ")}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {formatCount(summary.formsPendingCount)}{" "}
                          {ui("استمارة معتمدة جاهزة للتنفيذ")}
                        </p>
                      </div>
                      {canAccessSection("/attendance-forms") && (
                        <Button asChild size="sm" variant="outline">
                          <Link to="/attendance-forms">{ui("فتح")}</Link>
                        </Button>
                      )}
                    </div>
                  )}

                  {summary.devices.stale.length > 0 && (
                    <section className="space-y-2">
                      <h3 className="text-xs font-bold text-muted-foreground">
                        {ui("الأجهزة المتأخرة (> 24 ساعة)")}
                      </h3>
                      <div className="space-y-1.5">
                        {summary.devices.stale.map((device) => (
                          <div
                            key={device.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50/60 px-3 py-2 text-sm dark:border-amber-900 dark:bg-amber-950/20"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">{device.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {formatBaghdadDateTime(device.last_sync_at)}
                              </p>
                            </div>
                            {canAccessSection("/devices") && (
                              <Link
                                to="/devices"
                                hash={`device-${device.id}`}
                                className="shrink-0 text-xs font-semibold text-primary hover:underline"
                              >
                                {ui("فتح الجهاز")}
                              </Link>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {summary.sites.outstanding.length > 0 && (
                    <section className="space-y-2">
                      <h3 className="text-xs font-bold text-muted-foreground">
                        {ui("مواقع بانتظار التقرير اليومي")}
                      </h3>
                      <div className="space-y-1.5">
                        {summary.sites.outstanding.map((site) => (
                          <div
                            key={site.id}
                            className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {site.ctr_code ? `${site.ctr_code} · ${site.name}` : site.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {ui("لم يرفع تقرير اليوم")}
                              </p>
                            </div>
                            {canAccessSection("/attendance") && (
                              <Link
                                to="/attendance"
                                search={{ site: site.id }}
                                className="shrink-0 text-xs font-semibold text-primary hover:underline"
                              >
                                {ui("مراجعة")}
                              </Link>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Theme-Adaptive Executive Intelligence Card */}
          <ExecutiveIntelligenceCard surface="theme" />
        </div>
      </div>
    </div>
  );
}
