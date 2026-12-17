import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpCircle,
  Ban,
  CheckCircle2,
  Clock,
  Cog,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { MetricCard } from "@/components/MetricCard";
import {
  SecurityClearancePrint,
  type PrintableClearance,
} from "@/components/SecurityClearancePrint";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { supabase } from "@/integrations/supabase/client";
import {
  defaultClearanceExpiry,
  generateCredentialNumber,
  getClearanceHealth,
  type ClearanceEntityType,
  type ClearanceHealth,
  type ClearanceKind,
} from "@/lib/credentials-domain";
import { todayInBaghdad } from "@/lib/date-time";
import { formatErrorMessage } from "@/lib/error-message";
import { cn } from "@/lib/utils";
import { direction, displayLocale, ui } from "@/lib/ui-language";
import { readWorkspaceName } from "@/lib/workspace-name";

export const Route = createFileRoute("/_authenticated/security-clearances")({
  head: () => ({ meta: [{ title: ui("التصاريح الأمنية") }] }),
  component: SecurityClearancesPage,
});

type ClearanceRow = {
  id: string;
  clearance_no: string;
  entity_type: ClearanceEntityType;
  employee_id: string | null;
  vehicle_id: string | null;
  machinery_id: string | null;
  clearance_kind: ClearanceKind;
  status: "active" | "superseded" | "revoked";
  issued_at: string;
  expires_at: string;
  promoted_from_id: string | null;
  verification_token: string;
  notes: string | null;
  revoked_reason: string | null;
  employees?: {
    id: string;
    full_name: string;
    employee_no: string;
    position: string | null;
    departments?: { name: string } | null;
  } | null;
  vehicles?: {
    id: string;
    name: string;
    vehicle_no: string;
    vehicle_class: string;
  } | null;
  machinery?: {
    id: string;
    name: string;
    code: string;
    asset_number: string | null;
    category: string | null;
  } | null;
};

type TabKey = "all" | "temporary" | "six_months" | "expiring" | "fleet";

const healthBadge: Record<ClearanceHealth, { label: string; className: string }> = {
  active: {
    label: "ساري",
    className: "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  expiring_soon: {
    label: "يوشك على الانتهاء",
    className: "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200",
  },
  expired: {
    label: "منتهي الصلاحية",
    className: "border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300",
  },
  superseded: {
    label: "مُرقّى / مستبدل",
    className: "border-slate-400/40 bg-slate-500/12 text-slate-700 dark:text-slate-300",
  },
  revoked: {
    label: "ملغى",
    className: "border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300",
  },
};

function SecurityClearancesPage() {
  const { user, isAdmin, isHR, loading, permissionsLoading, canAccessSection } = useAuth();
  if (loading || permissionsLoading) return <p role="status">{ui("جارٍ التحميل")}</p>;
  if (!user || (!isAdmin && !isHR) || !canAccessSection("/security-clearances")) {
    return <p role="alert">{ui("ليس لديك صلاحية الوصول إلى هذا القسم.")}</p>;
  }
  return <SecurityClearancesWorkspace userId={user.id} />;
}

function SecurityClearancesWorkspace({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const today = todayInBaghdad();
  const [tab, setTab] = useState<TabKey>("all");
  const [search, setSearch] = useState("");
  const [issueOpen, setIssueOpen] = useState(false);
  const [promotingFrom, setPromotingFrom] = useState<ClearanceRow | null>(null);
  const [printTarget, setPrintTarget] = useState<PrintableClearance | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ClearanceRow | null>(null);
  const [revokeReason, setRevokeReason] = useState("");

  // Form state for issuing / upgrading
  const [entityType, setEntityType] = useState<ClearanceEntityType>("employee");
  const [entitySearch, setEntitySearch] = useState("");
  const [selectedEntityId, setSelectedEntityId] = useState("");
  const [clearanceNo, setClearanceNo] = useState("");
  const [clearanceKind, setClearanceKind] = useState<ClearanceKind>("temporary");
  const [issuedAt, setIssuedAt] = useState(today);
  const [expiresAt, setExpiresAt] = useState(() => defaultClearanceExpiry(today, "temporary"));
  const [notes, setNotes] = useState("");

  const dir = direction();
  const entityLookupSearch = useDirectorySearch(entitySearch);

  const clearancesQuery = useQuery({
    queryKey: ["security-clearances"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("security_clearances")
        .select(
          "id, clearance_no, entity_type, employee_id, vehicle_id, machinery_id, clearance_kind, status, issued_at, expires_at, promoted_from_id, verification_token, notes, revoked_reason, employees(id, full_name, employee_no, position, departments(name)), vehicles(id, name, vehicle_no, vehicle_class), machinery(id, name, code, asset_number, category)",
        )
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as ClearanceRow[];
    },
  });

  const entityOptionsQuery = useQuery({
    queryKey: ["security-clearances", "entity-options", entityType, entityLookupSearch.term],
    enabled: issueOpen && !promotingFrom && !entityLookupSearch.waiting,
    queryFn: async () => {
      const term = entityLookupSearch.valid ? entityLookupSearch.term : "";
      if (entityType === "employee") {
        let q = supabase
          .from("employees")
          .select("id, full_name, employee_no, position")
          .eq("status", "active");
        for (const word of term.split(" ").filter(Boolean)) {
          q = q.or(`full_name.ilike.%${word}%,employee_no.ilike.%${word}%`);
        }
        const { data, error } = await q.order("full_name").limit(30);
        if (error) throw error;
        return (data ?? []).map((e) => ({
          id: e.id,
          label: `${e.employee_no} — ${e.full_name}`,
          sub: e.position ?? "",
        }));
      }
      if (entityType === "vehicle") {
        let q = (supabase as any)
          .from("vehicles")
          .select("id, name, vehicle_no, vehicle_class")
          .eq("is_active", true);
        if (term) q = q.or(`name.ilike.%${term}%,vehicle_no.ilike.%${term}%`);
        const { data, error } = await q.order("vehicle_no").limit(30);
        if (error) throw error;
        return ((data ?? []) as { id: string; name: string; vehicle_no: string; vehicle_class: string }[]).map(
          (v) => ({
            id: v.id,
            label: `${v.vehicle_no} — ${v.name}`,
            sub: v.vehicle_class === "light" ? "خفيفة" : "ثقيلة",
          }),
        );
      }
      let q = (supabase as any)
        .from("machinery")
        .select("id, name, code, asset_number, category");
      if (term) q = q.or(`name.ilike.%${term}%,code.ilike.%${term}%,asset_number.ilike.%${term}%`);
      const { data, error } = await q.order("code").limit(30);
      if (error) throw error;
      return (
        (data ?? []) as { id: string; name: string; code: string; asset_number: string | null; category: string | null }[]
      ).map((m) => ({
        id: m.id,
        label: `${m.asset_number || m.code} — ${m.name}`,
        sub: m.category ?? "",
      }));
    },
  });

  const enriched = useMemo(() => {
    return (clearancesQuery.data ?? []).map((row) => {
      const { health, daysRemaining } = getClearanceHealth(row.expires_at, row.status, today);
      const holderName =
        row.employees?.full_name ?? row.vehicles?.name ?? row.machinery?.name ?? "—";
      const identifier =
        row.employees?.employee_no ??
        row.vehicles?.vehicle_no ??
        row.machinery?.asset_number ??
        row.machinery?.code ??
        "—";
      const secondary =
        row.employees?.position ??
        (row.vehicles
          ? row.vehicles.vehicle_class === "light"
            ? "مركبة خفيفة"
            : "مركبة ثقيلة"
          : row.machinery?.category ?? null);
      const department = row.employees?.departments?.name ?? null;
      return {
        ...row,
        health,
        daysRemaining,
        holderName,
        identifier,
        secondary,
        department,
      };
    });
  }, [clearancesQuery.data, today]);

  const stats = useMemo(() => {
    let active = 0;
    let temporaryActive = 0;
    let expiringSoon = 0;
    let expiredOrRevoked = 0;
    for (const item of enriched) {
      if (item.health === "active" || item.health === "expiring_soon") {
        active++;
        if (item.clearance_kind === "temporary") temporaryActive++;
      }
      if (item.health === "expiring_soon") expiringSoon++;
      if (item.health === "expired" || item.health === "revoked") expiredOrRevoked++;
    }
    return { active, temporaryActive, expiringSoon, expiredOrRevoked };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((item) => {
      if (tab === "temporary" && item.clearance_kind !== "temporary") return false;
      if (tab === "six_months" && item.clearance_kind !== "six_months") return false;
      if (
        tab === "expiring" &&
        item.health !== "expiring_soon" &&
        item.health !== "expired"
      )
        return false;
      if (tab === "fleet" && item.entity_type === "employee") return false;
      if (!q) return true;
      return `${item.clearance_no} ${item.holderName} ${item.identifier} ${item.department ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [enriched, tab, search]);

  const openNewIssue = () => {
    const year = today.slice(0, 4);
    setPromotingFrom(null);
    setEntityType("employee");
    setEntitySearch("");
    setSelectedEntityId("");
    setClearanceNo(generateCredentialNumber("SC", year));
    setClearanceKind("temporary");
    setIssuedAt(today);
    setExpiresAt(defaultClearanceExpiry(today, "temporary"));
    setNotes("");
    setIssueOpen(true);
  };

  const openPromoteToSixMonths = (row: ClearanceRow) => {
    const year = today.slice(0, 4);
    setPromotingFrom(row);
    setEntityType(row.entity_type);
    setSelectedEntityId(row.employee_id ?? row.vehicle_id ?? row.machinery_id ?? "");
    setClearanceNo(generateCredentialNumber("SC", year));
    setClearanceKind("six_months");
    setIssuedAt(today);
    setExpiresAt(defaultClearanceExpiry(today, "six_months"));
    setNotes(row.notes ?? "");
    setIssueOpen(true);
  };

  const saveClearance = useMutation({
    mutationFn: async () => {
      if (!clearanceNo.trim()) throw new Error("أدخل رقم التصريح");
      if (!selectedEntityId) throw new Error("اختر المستفيد (موظف أو مركبة أو آلية)");
      if (expiresAt < issuedAt) throw new Error("تاريخ الانتهاء يجب أن يكون بعد تاريخ الإصدار");

      if (promotingFrom) {
        const { error: updateErr } = await (supabase as any)
          .from("security_clearances")
          .update({ status: "superseded", updated_at: new Date().toISOString() })
          .eq("id", promotingFrom.id);
        if (updateErr) throw updateErr;
      }

      const payload: Record<string, unknown> = {
        clearance_no: clearanceNo.trim(),
        entity_type: entityType,
        employee_id: entityType === "employee" ? selectedEntityId : null,
        vehicle_id: entityType === "vehicle" ? selectedEntityId : null,
        machinery_id: entityType === "machinery" ? selectedEntityId : null,
        clearance_kind: clearanceKind,
        status: "active",
        issued_at: issuedAt,
        expires_at: expiresAt,
        promoted_from_id: promotingFrom?.id ?? null,
        issued_by: userId,
        notes: notes.trim() || null,
      };
      const { error } = await (supabase as any).from("security_clearances").insert(payload);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(
        promotingFrom ? ui("تمت ترقية التصريح إلى 6 أشهر بنجاح") : ui("تم إصدار التصريح الأمني"),
      );
      setIssueOpen(false);
      setPromotingFrom(null);
      await qc.invalidateQueries({ queryKey: ["security-clearances"] });
    },
    onError: (err: Error) => toast.error(formatErrorMessage(err)),
  });

  const revokeMutation = useMutation({
    mutationFn: async () => {
      if (!revokeTarget) return;
      const { error } = await (supabase as any)
        .from("security_clearances")
        .update({
          status: "revoked",
          revoked_reason: revokeReason.trim() || "إلغاء إداري",
          revoked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", revokeTarget.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(ui("تم إلغاء التصريح الأمني"));
      setRevokeTarget(null);
      setRevokeReason("");
      await qc.invalidateQueries({ queryKey: ["security-clearances"] });
    },
    onError: (err: Error) => toast.error(formatErrorMessage(err)),
  });

  return (
    <div dir={dir} className="space-y-5">
      <header className="operations-banner flex flex-col gap-4 rounded-2xl bg-slate-900 p-5 text-white sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold sm:text-3xl">
            <ShieldCheck className="h-7 w-7 text-primary dark:text-emerald-300" />
            {ui("التصاريح الأمنية")}
          </h1>
          <p className="operations-date mt-1 text-sm text-slate-300">
            {ui("إصدار التصاريح المؤقتة وتصاريح 6 أشهر للموظفين والمركبات والآليات، مع تتبع الانتهاء الفوري")}
          </p>
        </div>
        <Button onClick={openNewIssue} className="gap-2">
          <Plus className="h-4 w-4" />
          {ui("إصدار تصريح جديد")}
        </Button>
      </header>

      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title={ui("التصاريح السارية")}
          tone="success"
          icon={CheckCircle2}
          loading={clearancesQuery.isLoading}
          value={stats.active.toLocaleString(displayLocale())}
        />
        <MetricCard
          title={ui("التصاريح المؤقتة النشطة")}
          tone="info"
          icon={Clock}
          loading={clearancesQuery.isLoading}
          value={stats.temporaryActive.toLocaleString(displayLocale())}
          detail={ui("جاهزة للترقية إلى 6 أشهر")}
        />
        <MetricCard
          title={ui("توشك على الانتهاء (≤ 30 يوم)")}
          tone="warning"
          icon={AlertTriangle}
          loading={clearancesQuery.isLoading}
          value={stats.expiringSoon.toLocaleString(displayLocale())}
          detail={ui("مميزة للمتابعة والتجديد")}
        />
        <MetricCard
          title={ui("منتهية أو ملغاة")}
          tone="destructive"
          icon={ShieldAlert}
          loading={clearancesQuery.isLoading}
          value={stats.expiredOrRevoked.toLocaleString(displayLocale())}
        />
      </section>

      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="gap-3 border-b bg-muted/15 sm:flex-row sm:items-center sm:justify-between">
          <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="w-full sm:w-auto">
            <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:inline-flex sm:w-auto">
              <TabsTrigger value="all" className="text-xs">
                {ui("الكل")} ({enriched.length})
              </TabsTrigger>
              <TabsTrigger value="temporary" className="text-xs">
                {ui("المؤقتة")}
              </TabsTrigger>
              <TabsTrigger value="six_months" className="text-xs">
                {ui("6 أشهر")}
              </TabsTrigger>
              <TabsTrigger value="expiring" className="gap-1 text-xs">
                {ui("قريبة الانتهاء / منتهية")}
                {stats.expiringSoon > 0 && (
                  <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
                    {stats.expiringSoon}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="fleet" className="text-xs">
                {ui("المركبات والآليات")}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={ui("ابحث برقم التصريح أو الاسم أو اللوحة…")}
              className="pr-9"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {clearancesQuery.isError ? (
            <div role="alert" className="p-8 text-center text-sm text-destructive">
              {ui("تعذر تحميل التصاريح: ")}
              {(clearancesQuery.error as Error).message}
            </div>
          ) : clearancesQuery.isLoading ? (
            <div className="space-y-2 p-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/40" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-12 text-center text-sm text-muted-foreground">
              {ui("لا توجد تصاريح أمنية مطابقة في هذا التبويب.")}
            </p>
          ) : (
            <div className="max-h-[580px] overflow-auto">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr>
                    <th>{ui("رقم التصريح")}</th>
                    <th>{ui("المستفيد")}</th>
                    <th>{ui("الفئة")}</th>
                    <th>{ui("نوع التصريح")}</th>
                    <th>{ui("الإصدار والانتهاء")}</th>
                    <th>{ui("الحالة")}</th>
                    <th>{ui("الإجراءات")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const badge = healthBadge[item.health];
                    const rowHighlight =
                      item.health === "expiring_soon"
                        ? "bg-amber-50/70 dark:bg-amber-950/15"
                        : item.health === "expired"
                          ? "bg-red-50/60 dark:bg-red-950/15"
                          : "";
                    return (
                      <tr key={item.id} className={rowHighlight}>
                        <td className="font-bold tabular-nums">{item.clearance_no}</td>
                        <td>
                          <div className="font-semibold">{item.holderName}</div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {item.identifier}
                            {item.department ? ` · ${item.department}` : ""}
                          </div>
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                            {item.entity_type === "employee" ? (
                              <Users className="h-3.5 w-3.5 text-primary" />
                            ) : item.entity_type === "vehicle" ? (
                              <Truck className="h-3.5 w-3.5 text-primary" />
                            ) : (
                              <Cog className="h-3.5 w-3.5 text-primary" />
                            )}
                            {item.entity_type === "employee"
                              ? ui("موظف")
                              : item.entity_type === "vehicle"
                                ? ui("مركبة")
                                : ui("آلية")}
                          </span>
                        </td>
                        <td>
                          <Badge
                            variant="outline"
                            className={
                              item.clearance_kind === "temporary"
                                ? "border-amber-400/60 text-amber-800 dark:text-amber-200"
                                : "border-primary/40 text-primary"
                            }
                          >
                            {item.clearance_kind === "temporary" ? ui("مؤقت") : ui("6 أشهر")}
                          </Badge>
                        </td>
                        <td className="text-xs tabular-nums">
                          <div>{item.issued_at}</div>
                          <div className="font-semibold text-foreground">{item.expires_at}</div>
                        </td>
                        <td>
                          <div className="space-y-1">
                            <Badge variant="outline" className={badge.className}>
                              {ui(badge.label)}
                            </Badge>
                            {item.health === "expiring_soon" && (
                              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                                {ui("متبقي ")}
                                {item.daysRemaining.toLocaleString(displayLocale())} {ui("يوم")}
                              </div>
                            )}
                            {item.health === "expired" && (
                              <div className="text-[11px] font-semibold text-destructive tabular-nums">
                                {ui("منتهي منذ ")}
                                {Math.abs(item.daysRemaining).toLocaleString(displayLocale())}{" "}
                                {ui("يوم")}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setPrintTarget({
                                  id: item.id,
                                  clearance_no: item.clearance_no,
                                  entity_type: item.entity_type,
                                  clearance_kind: item.clearance_kind,
                                  status: item.status,
                                  issued_at: item.issued_at,
                                  expires_at: item.expires_at,
                                  verification_token: item.verification_token,
                                  holder_name: item.holderName,
                                  identifier: item.identifier,
                                  secondary_label: item.secondary,
                                  department: item.department,
                                  notes: item.notes,
                                })
                              }
                            >
                              <Printer className="ml-1.5 h-3.5 w-3.5" />
                              {ui("طباعة")}
                            </Button>

                            {item.status === "active" && item.clearance_kind === "temporary" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openPromoteToSixMonths(item)}
                              >
                                <ArrowUpCircle className="ml-1.5 h-3.5 w-3.5 text-primary" />
                                {ui("ترقية لـ 6 أشهر")}
                              </Button>
                            )}

                            {item.status === "active" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                onClick={() => {
                                  setRevokeTarget(item);
                                  setRevokeReason("");
                                }}
                              >
                                <Ban className="ml-1 h-3.5 w-3.5" />
                                {ui("إلغاء")}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Issue / Upgrade Dialog */}
      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent dir={dir} className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {promotingFrom
                ? ui("ترقية التصريح المؤقت إلى 6 أشهر")
                : ui("إصدار تصريح أمني جديد")}
            </DialogTitle>
            <DialogDescription>
              {promotingFrom
                ? `${promotingFrom.clearance_no} → ${ui("سيتم استبدال التصريح المؤقت بتصريح 6 أشهر")}`
                : ui("اختر الفئة (موظف، مركبة، أو آلية) وحدد مدة التصريح")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {!promotingFrom && (
              <>
                <div className="flex flex-col gap-2">
                  <Label>{ui("فئة التصريح")}</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ["employee", "موظف", Users],
                        ["vehicle", "مركبة", Truck],
                        ["machinery", "آلية", Cog],
                      ] as const
                    ).map(([val, label, Icon]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setEntityType(val);
                          setSelectedEntityId("");
                          setEntitySearch("");
                        }}
                        className={cn(
                          "flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors",
                          entityType === val
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-card text-muted-foreground hover:bg-muted",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        {ui(label)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="sc-entity-search">{ui("بحث عن المستفيد")}</Label>
                  <Input
                    id="sc-entity-search"
                    value={entitySearch}
                    onChange={(e) => setEntitySearch(e.target.value)}
                    placeholder={ui("اكتب حرفين على الأقل للبحث…")}
                  />
                  <Select value={selectedEntityId} onValueChange={setSelectedEntityId}>
                    <SelectTrigger>
                      <SelectValue placeholder={ui("اختر المستفيد…")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(entityOptionsQuery.data ?? []).map((opt) => (
                        <SelectItem key={opt.id} value={opt.id}>
                          {opt.label}
                          {opt.sub ? ` (${opt.sub})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="sc-no">{ui("رقم التصريح")}</Label>
                <Input
                  id="sc-no"
                  value={clearanceNo}
                  onChange={(e) => setClearanceNo(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label>{ui("نوع التصريح")}</Label>
                <Select
                  value={clearanceKind}
                  disabled={!!promotingFrom}
                  onValueChange={(v) => {
                    const nextKind = v as ClearanceKind;
                    setClearanceKind(nextKind);
                    setExpiresAt(defaultClearanceExpiry(issuedAt, nextKind));
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="temporary">{ui("تصريح مؤقت (30 يوماً)")}</SelectItem>
                    <SelectItem value="six_months">{ui("تصريح 6 أشهر")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="sc-issued">{ui("تاريخ الإصدار")}</Label>
                <Input
                  id="sc-issued"
                  type="date"
                  value={issuedAt}
                  onChange={(e) => {
                    setIssuedAt(e.target.value);
                    if (e.target.value) {
                      setExpiresAt(defaultClearanceExpiry(e.target.value, clearanceKind));
                    }
                  }}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="sc-expires">{ui("تاريخ الانتهاء")}</Label>
                <Input
                  id="sc-expires"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="sc-notes">{ui("ملاحظات / نطاق الدخول")}</Label>
              <Textarea
                id="sc-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={ui("مثال: مصرح بالدخول لجميع المواقع التابعة للشركة")}
              />
            </div>

            <div className="flex justify-end gap-2 border-t pt-3">
              <Button variant="outline" onClick={() => setIssueOpen(false)}>
                {ui("إلغاء")}
              </Button>
              <Button onClick={() => saveClearance.mutate()} disabled={saveClearance.isPending}>
                {saveClearance.isPending ? ui("جارٍ الحفظ…") : ui("حفظ وإصدار")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Print Preview Dialog */}
      <Dialog open={!!printTarget} onOpenChange={(open) => !open && setPrintTarget(null)}>
        <DialogContent dir={dir} className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{ui("طباعة التصريح الأمني")}</DialogTitle>
          </DialogHeader>
          {printTarget && (
            <SecurityClearancePrint
              clearance={printTarget}
              companyName={readWorkspaceName()}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Revoke Confirmation Dialog */}
      <Dialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <DialogContent dir={dir} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{ui("إلغاء التصريح الأمني")}</DialogTitle>
            <DialogDescription>
              {revokeTarget?.clearance_no} — {ui("سيصبح التصريح غير صالح فوراً عند التحقق بالباركود.")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="sc-revoke-reason">{ui("سبب الإلغاء")}</Label>
              <Input
                id="sc-revoke-reason"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder={ui("مثال: انتهاء العقد أو استبدال التصريح")}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRevokeTarget(null)}>
                {ui("تراجع")}
              </Button>
              <Button
                variant="destructive"
                disabled={revokeMutation.isPending}
                onClick={() => revokeMutation.mutate()}
              >
                {revokeMutation.isPending ? ui("جارٍ الإلغاء…") : ui("تأكيد الإلغاء")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
