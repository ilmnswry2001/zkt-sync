import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { OperationsOverview } from "@/components/OperationsOverview";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { getExecutiveDashboard, getDashboardHistory } from "@/lib/dashboard.functions";
import { direction, ui } from "@/lib/ui-language";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: ui("لوحة التحكم") }] }),
  beforeLoad: async () => {
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) throw redirect({ to: "/auth" });

    const [rolesResult, formRoleResult] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userData.user.id),
      supabase
        .from("form_role_assignments")
        .select("role")
        .eq("user_id", userData.user.id)
        .eq("role", "ceo"),
    ]);
    const isAdmin = (rolesResult.data ?? []).some((item) => item.role === "admin");
    const isCompanyManager = (formRoleResult.data ?? []).some((item) => item.role === "ceo");
    if (!isAdmin && !isCompanyManager) throw redirect({ to: "/attendance" });
  },
  component: Dashboard,
});

const refreshInterval = 120_000;

function Dashboard() {
  const { user, isAdmin, isCompanyManager, permissionsLoading } = useAuth();
  const canView = isAdmin || isCompanyManager;
  const fetchDashboard = useServerFn(getExecutiveDashboard);

  const day = todayInBaghdad();
  const fetchHistory = useServerFn(getDashboardHistory);
  const dashboardQuery = useQuery({
    queryKey: ["executive-dashboard", "summary", user?.id, day],
    queryFn: () => fetchDashboard(),
    enabled: canView,
    staleTime: 60_000,
    refetchInterval: refreshInterval,
  });

  const history = useQuery({
    queryKey: ["executive-dashboard", "history", user?.id, dashboardQuery.data?.today],
    queryFn: () => fetchHistory(),
    enabled: canView && !!dashboardQuery.data,
    staleTime: 60_000,
    refetchInterval: refreshInterval,
    retry: 1,
  });

  if (permissionsLoading || (canView && dashboardQuery.isLoading)) {
    return (
      <div dir={direction()} className="space-y-5">
        <div className="h-32 animate-pulse rounded-2xl bg-muted/60" />
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="h-36 animate-pulse rounded-2xl border bg-muted/40" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.55fr_1fr]">
          <div className="h-96 animate-pulse rounded-2xl border bg-muted/40" />
          <div className="h-96 animate-pulse rounded-2xl border bg-muted/40" />
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <Card role="alert">
        <CardContent className="p-8 text-center">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-destructive" />
          <h1 className="text-xl font-bold">{ui("غير مصرح بالوصول")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {ui("لوحة التحكم متاحة لمدير النظام ومدير الشركة فقط.")}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <Card role="alert" className="border-destructive/40 bg-destructive/5">
        <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">{ui("تعذر تحميل بيانات لوحة التحكم")}</p>
              <p className="mt-1 text-xs opacity-90">
                {dashboardQuery.error instanceof Error
                  ? dashboardQuery.error.message
                  : ui("تحقق من اتصال قاعدة البيانات والصلاحيات.")}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void dashboardQuery.refetch()}
            className="gap-1.5"
          >
            <RefreshCw className="h-4 w-4" />
            {ui("إعادة المحاولة")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const ready = history.data?.today === dashboardQuery.data.today;
  const summary = ready ? { ...dashboardQuery.data, ...history.data } : dashboardQuery.data;

  return (
    <div dir={direction()} className="space-y-4">
      {summary.warnings.length > 0 && (
        <Card role="alert" className="border-amber-400/60 bg-amber-50/70 dark:bg-amber-950/20">
          <CardContent className="flex items-start gap-2 p-4 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">{ui("تعذر تحميل جزء من بيانات اللوحة:")}</p>
              <p className="mt-0.5 text-xs">{summary.warnings.join(" · ")}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {history.isError && (
        <div role="alert" className="text-sm text-destructive">
          {ui("تعذر تحديث اتجاه الحضور والإضافي الشهري")}{" "}
          <Button variant="outline" onClick={() => void history.refetch()}>
            {ui("إعادة المحاولة")}
          </Button>
        </div>
      )}
      <OperationsOverview
        historyMessage={ready ? undefined : history.isError ? ui("غير متاح") : ui("جارٍ التحميل…")}
        summary={summary}
        refresh={() => {
          void dashboardQuery.refetch();
          void history.refetch();
        }}
        fetching={dashboardQuery.isFetching || history.isFetching}
      />
    </div>
  );
}
