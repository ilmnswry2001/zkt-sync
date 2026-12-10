import { direction, displayLocale, ui } from "@/lib/ui-language";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCheck, Gauge, ShieldAlert, Wrench } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dateKeyInTimeZone } from "@/lib/date-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

type ExecutiveBrief = {
  attendance_percentage: number;
  active_employees: number;
  present_employees: number;
  critical_anomalies: number;
  unresolved_anomalies: number;
  overdue_maintenance: number;
  summary_ar: string;
};

const anomalyLabels: Record<string, string> = {
  SUSPICIOUS_FUEL: "استهلاك وقود مشبوه",
  SUSPICIOUS_FUEL_RATE: "معدل استهلاك وقود مرتفع",
  DRIVER_ABSENT_ON_FUELING: "السائق غائب عند التزود بالوقود",
  ODOMETER_ROLLBACK: "تراجع قراءة عداد المركبة",
  PHANTOM_PRESENCE: "حضور ورشة بلا حركة حضور",
  UNASSIGNED_PRESENCE: "موظف حاضر دون تخصيص لورشة",
  EXCESSIVE_OVERTIME: "إضافي يتجاوز الحد دون تسجيل انصراف",
  DAILY_WAGE_DURING_LEAVE: "حضور وأجر يومي خلال إجازة معتمدة",
  MAINTENANCE_OVERDUE: "صيانة مركبة متجاوزة للاستحقاق",
};

const severityStyles: Record<string, string> = {
  critical: "border-red-500/30 bg-red-500/10 text-red-200",
  high: "border-orange-500/30 bg-orange-500/10 text-orange-200",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-100",
  low: "border-slate-500/30 bg-slate-500/10 text-slate-200",
};

const themeSeverityStyles: Record<string, string> = {
  critical:
    "border-red-300/80 bg-red-50/80 text-red-950 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
  high:
    "border-orange-300/80 bg-orange-50/80 text-orange-950 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-200",
  medium:
    "border-amber-300/80 bg-amber-50/80 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100",
  low:
    "border-border bg-muted/50 text-foreground dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-200",
};

export function ExecutiveIntelligenceCard({
  className = "",
  surface = "dark",
}: {
  className?: string;
  surface?: "dark" | "theme";
}) {
  const isTheme = surface === "theme";
  const { isAdmin, isHR, isCompanyManager } = useAuth();
  const queryClient = useQueryClient();
  const today = dateKeyInTimeZone(new Date());
  const query = useQuery({
    queryKey: ["executive-intelligence", today],
    refetchInterval: 60_000,
    queryFn: async () => {
      const [{ data: briefData, error: briefError }, { data: anomalies, error: anomaliesError }] =
        await Promise.all([
          supabase.rpc("get_executive_daily_brief", { p_date: today }),
          supabase
            .from("operational_anomalies")
            .select("id, anomaly_type, severity, entity_type, entity_name, details, created_at")
            .eq("is_resolved", false)
            .order("created_at", { ascending: false })
            .limit(8),
        ]);
      if (briefError) throw briefError;
      if (anomaliesError) throw anomaliesError;
      return {
        brief: briefData as ExecutiveBrief,
        anomalies: anomalies ?? [],
      };
    },
  });
  const resolveMutation = useMutation({
    mutationFn: async (target: string) => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("انتهت جلسة الدخول، أعد تسجيل الدخول");
      let request = supabase
        .from("operational_anomalies")
        .update({
          is_resolved: true,
          resolved_by: authData.user.id,
          resolved_at: new Date().toISOString(),
        })
        .eq("is_resolved", false);
      if (target === "workshops") request = request.eq("entity_type", "workshop");
      else if (target !== "all") request = request.eq("id", target);
      const { error } = await request;
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(ui("تمت تسوية التنبيه"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["executive-intelligence"] }),
        queryClient.invalidateQueries({ queryKey: ["command-center"] }),
      ]);
    },
    onError: (error) => toast.error((ui("تعذر تسوية التنبيه: ") + (error.message))),
  });

  const brief = query.data?.brief;
  const canResolve = isAdmin || isHR;
  const visibleAnomalies = isAdmin || isHR || isCompanyManager ? (query.data?.anomalies ?? []) : [];

  return (
    <Card
      dir={direction()}
      className={
        isTheme
          ? `overflow-hidden border-border bg-card text-card-foreground ${className}`
          : `overflow-hidden border-amber-500/30 bg-gradient-to-br from-slate-950 via-slate-900 to-[#142131] text-slate-100 shadow-[0_12px_42px_rgba(2,8,23,0.28)] ${className}`
      }
    >
      <CardHeader
        className={`gap-3 border-b sm:flex-row sm:items-center sm:justify-between ${isTheme ? "border-border/80" : "border-white/10"}`}
      >
        <div>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldAlert className={`h-5 w-5 ${isTheme ? "text-primary" : "text-amber-300"}`} />{ui("الملخص التنفيذي الذكي")}</CardTitle>
          <p className={`mt-1 text-xs ${isTheme ? "text-muted-foreground" : "text-slate-400"}`}>{ui("مؤشرات الحضور والمخاطر والصيانة · تحديث تلقائي كل دقيقة")}</p>
        </div>
        <Badge
          className={
            isTheme
              ? "border border-primary/25 bg-primary/10 text-primary"
              : "border border-amber-500/30 bg-amber-500/10 text-amber-200"
          }
        >
          {query.isFetching ? ui("جارٍ التحديث") : ui("مباشر")}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-5 p-4 sm:p-5">
        {query.isError ? (
          <div
            role="alert"
            className={`rounded-xl border p-3 text-sm ${isTheme ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-red-500/30 bg-red-500/10 text-red-200"}`}
          >{ui("تعذر تحميل الملخص التنفيذي: ")}{(query.error as Error).message}
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <IntelligenceMetric
                icon={Gauge}
                label={ui("نسبة الحضور اليوم")}
                value={`${Number(brief?.attendance_percentage ?? 0).toLocaleString(displayLocale())}٪`}
                detail={`${Number(brief?.present_employees ?? 0).toLocaleString(displayLocale())}${ui(" من ")}${Number(brief?.active_employees ?? 0).toLocaleString(displayLocale())}`}
                surface={surface}
              />
              <IntelligenceMetric
                icon={AlertTriangle}
                label={ui("تنبيهات حرجة")}
                value={Number(brief?.critical_anomalies ?? 0).toLocaleString(displayLocale())}
                detail={`${Number(brief?.unresolved_anomalies ?? 0).toLocaleString(displayLocale())}${ui(" تنبيه غير مسوّى")}`}
                critical={Number(brief?.critical_anomalies ?? 0) > 0}
                surface={surface}
              />
              <IntelligenceMetric
                icon={Wrench}
                label={ui("صيانة متجاوزة")}
                value={Number(brief?.overdue_maintenance ?? 0).toLocaleString(displayLocale())}
                detail={ui("مركبات بلغت قراءة الاستحقاق")}
                critical={Number(brief?.overdue_maintenance ?? 0) > 0}
                surface={surface}
              />
            </div>
            <Progress
              value={Number(brief?.attendance_percentage ?? 0)}
              className={`h-2 ${isTheme ? "bg-muted" : "bg-white/10"}`}
              aria-label={ui("نسبة الحضور اليوم")}
            />
            <p className={`text-sm leading-7 ${isTheme ? "text-foreground/90" : "text-slate-300"}`}>
              {brief?.summary_ar ?? ui("جارٍ إنشاء الملخص اليومي.")}
            </p>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">{ui("التنبيهات المفتوحة")}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {canResolve && visibleAnomalies.length > 0 && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className={`h-7 text-xs ${isTheme ? "border-border bg-background hover:bg-muted" : "border-current bg-black/10 text-current"}`}
                        disabled={resolveMutation.isPending}
                        onClick={() => confirm(ui("إزالة جميع تنبيهات الورش؟")) && resolveMutation.mutate("workshops")}>{ui("إزالة تنبيهات الورش")}</Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className={`h-7 text-xs ${isTheme ? "border-border bg-background hover:bg-muted" : "border-current bg-black/10 text-current"}`}
                        disabled={resolveMutation.isPending}
                        onClick={() => confirm(ui("إزالة جميع التنبيهات المفتوحة؟")) && resolveMutation.mutate("all")}>
                        <CheckCheck className="ms-1 h-3 w-3" />{ui("إزالة الكل")}</Button>
                    </>
                  )}
                  <span className={`text-xs ${isTheme ? "text-muted-foreground" : "text-slate-400"}`}>
                    {Number(brief?.unresolved_anomalies ?? 0).toLocaleString(displayLocale())}
                  </span>
                </div>
              </div>
              {visibleAnomalies.length ? (
                visibleAnomalies.map((anomaly) => {
                  const palette = isTheme ? themeSeverityStyles : severityStyles;
                  return (
                    <article
                      key={anomaly.id}
                      className={`flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${palette[anomaly.severity] ?? palette.low}`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {ui(anomalyLabels[anomaly.anomaly_type]) ?? ui("تنبيه تشغيلي")}
                        </p>
                        <p className="mt-1 text-xs opacity-80">
                          {anomaly.entity_name || anomaly.entity_type}
                          {typeof anomaly.details === "object" &&
                          anomaly.details !== null &&
                          "work_date" in anomaly.details &&
                          typeof anomaly.details.work_date === "string"
                            ? ` · ${anomaly.details.work_date}`
                            : ""}
                        </p>
                      </div>
                      {canResolve && (
                        <Button
                          size="sm"
                          variant="outline"
                          className={`shrink-0 ${isTheme ? "border-border bg-background/80 hover:bg-muted" : "border-current bg-black/10 text-current hover:bg-black/20"}`}
                          disabled={resolveMutation.isPending}
                          onClick={() => resolveMutation.mutate(anomaly.id)}
                        >
                          <CheckCheck className="ms-2 h-4 w-4" />{ui("تسوية")}</Button>
                      )}
                    </article>
                  );
                })
              ) : (
                <p
                  className={`rounded-xl border p-3 text-sm ${isTheme ? "border-emerald-300/80 bg-emerald-50/80 text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/5 dark:text-emerald-200" : "border-emerald-500/20 bg-emerald-500/5 text-emerald-200"}`}
                >{ui("لا توجد تنبيهات مفتوحة ضمن صلاحيات حسابك.")}</p>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function IntelligenceMetric({
  icon: Icon,
  label,
  value,
  detail,
  critical = false,
  surface = "dark",
}: {
  icon: typeof Gauge;
  label: string;
  value: string;
  detail: string;
  critical?: boolean;
  surface?: "dark" | "theme";
}) {
  const isTheme = surface === "theme";
  return (
    <div
      className={`rounded-xl border p-3 ${
        critical
          ? isTheme
            ? "border-destructive/35 bg-destructive/8"
            : "border-red-500/30 bg-red-500/10"
          : isTheme
            ? "border-border/80 bg-muted/40"
            : "border-white/10 bg-white/[0.04]"
      }`}
    >
      <div className={`flex items-center gap-2 text-xs ${isTheme ? "text-muted-foreground" : "text-slate-400"}`}>
        <Icon
          className={`h-4 w-4 ${
            critical
              ? isTheme
                ? "text-destructive"
                : "text-red-300"
              : isTheme
                ? "text-primary"
                : "text-cyan-300"
          }`}
        />
        {ui(label)}
      </div>
      <p className="mt-2 text-2xl font-black tabular-nums">{value}</p>
      <p className={`mt-1 text-xs ${isTheme ? "text-muted-foreground" : "text-slate-500"}`}>{detail}</p>
    </div>
  );
}
