import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  CheckCircle2,
  ExternalLink,
  IdCard,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  EmployeeIdCardPrint,
  type PrintableIdCard,
} from "@/components/EmployeeIdCardPrint";
import { MetricCard } from "@/components/MetricCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { useAuth } from "@/hooks/use-auth";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { supabase } from "@/integrations/supabase/client";
import {
  addCalendarMonths,
  generateCredentialNumber,
  getClearanceHealth,
} from "@/lib/credentials-domain";
import { todayInBaghdad } from "@/lib/date-time";
import { formatErrorMessage } from "@/lib/error-message";
import { direction, displayLocale, ui } from "@/lib/ui-language";
import { readWorkspaceName } from "@/lib/workspace-name";

export const Route = createFileRoute("/_authenticated/employee-ids")({
  head: () => ({ meta: [{ title: ui("الهويات الوظيفية") }] }),
  component: EmployeeIdsPage,
});

type CardRow = {
  id: string;
  card_no: string;
  employee_id: string;
  security_clearance_id: string | null;
  clearance_no_snapshot: string | null;
  company_name: string;
  company_slogan: string;
  full_name_snapshot: string;
  employee_no_snapshot: string;
  position_snapshot: string | null;
  department_snapshot: string | null;
  phone_snapshot: string | null;
  photo_path: string | null;
  issued_at: string;
  expires_at: string;
  status: "active" | "revoked" | "replaced";
  verification_token: string;
  security_clearances?: {
    id: string;
    clearance_no: string;
    clearance_kind: string;
    status: string;
    expires_at: string;
  } | null;
};

type EmployeeDetailOption = {
  id: string;
  full_name: string;
  employee_no: string;
  position: string | null;
  phone1: string | null;
  departments?: { name: string } | null;
};

type TabKey = "active" | "expiring" | "inactive" | "all";

function EmployeeIdsPage() {
  const { user, isAdmin, isHR, loading, permissionsLoading, canAccessSection } = useAuth();
  if (loading || permissionsLoading) return <p role="status">{ui("جارٍ التحميل")}</p>;
  if (!user || (!isAdmin && !isHR) || !canAccessSection("/employee-ids")) {
    return <p role="alert">{ui("ليس لديك صلاحية الوصول إلى هذا القسم.")}</p>;
  }
  return <EmployeeIdsWorkspace userId={user.id} />;
}

function EmployeeIdsWorkspace({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const today = todayInBaghdad();
  const dir = direction();
  const [tab, setTab] = useState<TabKey>("active");
  const [search, setSearch] = useState("");
  const [issueOpen, setIssueOpen] = useState(false);
  const [printTarget, setPrintTarget] = useState<PrintableIdCard | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<CardRow | null>(null);
  const [revokeReason, setRevokeReason] = useState("");

  // Form state for on-demand ID issuance
  const [empSearch, setEmpSearch] = useState("");
  const [selectedEmpId, setSelectedEmpId] = useState("");
  const [cardNo, setCardNo] = useState("");
  const [companyName, setCompanyName] = useState(() => readWorkspaceName());
  const [companySlogan, setCompanySlogan] = useState("إدارة الموارد والمشاريع");
  const [phoneInput, setPhoneInput] = useState("");
  const [issuedAt, setIssuedAt] = useState(today);
  const [expiresAt, setExpiresAt] = useState(() => addCalendarMonths(today, 6));
  const [selectedClearanceId, setSelectedClearanceId] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const empLookup = useDirectorySearch(empSearch);

  const cardsQuery = useQuery({
    queryKey: ["employee-id-cards"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employee_id_cards")
        .select(
          "id, card_no, employee_id, security_clearance_id, clearance_no_snapshot, company_name, company_slogan, full_name_snapshot, employee_no_snapshot, position_snapshot, department_snapshot, phone_snapshot, photo_path, issued_at, expires_at, status, verification_token, security_clearances(id, clearance_no, clearance_kind, status, expires_at)",
        )
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as CardRow[];
    },
  });

  const employeesQuery = useQuery({
    queryKey: ["employee-id-cards", "employees", empLookup.term],
    enabled: issueOpen && !empLookup.waiting,
    queryFn: async () => {
      let q = supabase
        .from("employees")
        .select("id, full_name, employee_no, position, phone1, departments(name)")
        .eq("status", "active");
      const term = empLookup.valid ? empLookup.term : "";
      for (const word of term.split(" ").filter(Boolean)) {
        q = q.or(`full_name.ilike.%${word}%,employee_no.ilike.%${word}%`);
      }
      const { data, error } = await q.order("full_name").limit(30);
      if (error) throw error;
      return (data ?? []) as EmployeeDetailOption[];
    },
  });

  const selectedEmployee = useMemo(
    () => (employeesQuery.data ?? []).find((emp) => emp.id === selectedEmpId) ?? null,
    [employeesQuery.data, selectedEmpId],
  );

  const empClearancesQuery = useQuery({
    queryKey: ["employee-id-cards", "clearances-for", selectedEmpId],
    enabled: issueOpen && !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("security_clearances")
        .select("id, clearance_no, clearance_kind, status, expires_at")
        .eq("employee_id", selectedEmpId)
        .eq("status", "active")
        .gte("expires_at", today)
        .order("expires_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        clearance_no: string;
        clearance_kind: string;
        status: string;
        expires_at: string;
      }[];
    },
  });

  const enriched = useMemo(() => {
    return (cardsQuery.data ?? []).map((row) => {
      const { health, daysRemaining } = getClearanceHealth(row.expires_at, row.status, today);
      const clearanceNo =
        row.security_clearances?.clearance_no ?? row.clearance_no_snapshot ?? null;
      return { ...row, health, daysRemaining, clearanceNo };
    });
  }, [cardsQuery.data, today]);

  const stats = useMemo(() => {
    let active = 0;
    let expiringSoon = 0;
    let inactive = 0;
    for (const item of enriched) {
      if (item.health === "active" || item.health === "expiring_soon") active++;
      if (item.health === "expiring_soon") expiringSoon++;
      if (item.health === "expired" || item.health === "revoked" || item.status === "replaced")
        inactive++;
    }
    return { active, expiringSoon, inactive };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((item) => {
      if (tab === "active" && item.health !== "active" && item.health !== "expiring_soon")
        return false;
      if (tab === "expiring" && item.health !== "expiring_soon" && item.health !== "expired")
        return false;
      if (
        tab === "inactive" &&
        item.health !== "revoked" &&
        item.health !== "expired" &&
        item.status !== "replaced"
      )
        return false;
      if (!q) return true;
      return `${item.card_no} ${item.full_name_snapshot} ${item.employee_no_snapshot} ${item.clearanceNo ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [enriched, tab, search]);

  const openIssueModal = () => {
    setEmpSearch("");
    setSelectedEmpId("");
    setCardNo(generateCredentialNumber("ID", today.slice(0, 4)));
    setCompanyName(readWorkspaceName());
    setCompanySlogan("إدارة الموارد والمشاريع");
    setPhoneInput("");
    setIssuedAt(today);
    setExpiresAt(addCalendarMonths(today, 6));
    setSelectedClearanceId("");
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    setIssueOpen(true);
  };

  const handleSelectEmployee = (empId: string) => {
    setSelectedEmpId(empId);
    const emp = (employeesQuery.data ?? []).find((item) => item.id === empId);
    setPhoneInput(emp?.phone1 ?? "");
    setSelectedClearanceId("");
  };

  const issueCardMutation = useMutation({
    mutationFn: async () => {
      if (!selectedEmployee) throw new Error("اختر الموظف أولاً");
      if (!cardNo.trim()) throw new Error("أدخل رقم الهوية");
      if (expiresAt < issuedAt) throw new Error("تاريخ الانتهاء يجب أن يكون بعد تاريخ الإصدار");

      let uploadedPath: string | null = null;
      if (photoFile) {
        const ext = photoFile.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${selectedEmployee.id}/${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("employee-id-photos")
          .upload(path, photoFile, { upsert: true, contentType: photoFile.type });
        if (uploadErr) throw uploadErr;
        uploadedPath = path;
      }

      const chosenClearance = (empClearancesQuery.data ?? []).find(
        (c) => c.id === selectedClearanceId,
      );

      const { error } = await (supabase as any).from("employee_id_cards").insert({
        card_no: cardNo.trim(),
        employee_id: selectedEmployee.id,
        security_clearance_id: chosenClearance?.id ?? null,
        clearance_no_snapshot: chosenClearance?.clearance_no ?? null,
        company_name: companyName.trim() || readWorkspaceName(),
        company_slogan: companySlogan.trim() || "إدارة الموارد والمشاريع",
        full_name_snapshot: selectedEmployee.full_name,
        employee_no_snapshot: selectedEmployee.employee_no,
        position_snapshot: selectedEmployee.position ?? null,
        department_snapshot: selectedEmployee.departments?.name ?? null,
        phone_snapshot: phoneInput.trim() || selectedEmployee.phone1 || null,
        photo_path: uploadedPath,
        issued_at: issuedAt,
        expires_at: expiresAt,
        status: "active",
        issued_by: userId,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(ui("تم إصدار الهوية الوظيفية بنجاح"));
      setIssueOpen(false);
      await qc.invalidateQueries({ queryKey: ["employee-id-cards"] });
    },
    onError: (err: Error) => toast.error(formatErrorMessage(err)),
  });

  const openPrintPreview = async (row: CardRow & { clearanceNo: string | null }) => {
    let signedPhotoUrl: string | null = null;
    if (row.photo_path) {
      const { data } = await supabase.storage
        .from("employee-id-photos")
        .createSignedUrl(row.photo_path, 300);
      signedPhotoUrl = data?.signedUrl ?? null;
    }
    setPrintTarget({
      id: row.id,
      card_no: row.card_no,
      company_name: row.company_name,
      company_slogan: row.company_slogan,
      full_name_snapshot: row.full_name_snapshot,
      employee_no_snapshot: row.employee_no_snapshot,
      position_snapshot: row.position_snapshot,
      department_snapshot: row.department_snapshot,
      phone_snapshot: row.phone_snapshot,
      clearance_no: row.clearanceNo,
      issued_at: row.issued_at,
      expires_at: row.expires_at,
      verification_token: row.verification_token,
      photo_url: signedPhotoUrl,
    });
  };

  const revokeMutation = useMutation({
    mutationFn: async () => {
      if (!revokeTarget) return;
      const { error } = await (supabase as any)
        .from("employee_id_cards")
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
      toast.success(ui("تم إلغاء الهوية الوظيفية"));
      setRevokeTarget(null);
      setRevokeReason("");
      await qc.invalidateQueries({ queryKey: ["employee-id-cards"] });
    },
    onError: (err: Error) => toast.error(formatErrorMessage(err)),
  });

  return (
    <div dir={dir} className="space-y-5">
      <header className="operations-banner flex flex-col gap-4 rounded-2xl bg-slate-900 p-5 text-white sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold sm:text-3xl">
            <IdCard className="h-7 w-7 text-primary dark:text-emerald-300" />
            {ui("الهويات الوظيفية")}
          </h1>
          <p className="operations-date mt-1 text-sm text-slate-300">
            {ui("إصدار الهويات للموظفين عند الطلب فقط، وربطها برقم التصريح الأمني وباركود التحقق المباشر")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="gap-2 bg-background/90 text-foreground hover:bg-background">
            <Link to="/security-clearances">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {ui("قسم التصاريح الأمنية")}
            </Link>
          </Button>
          <Button onClick={openIssueModal} className="gap-2">
            <Plus className="h-4 w-4" />
            {ui("إصدار هوية لموظف")}
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <MetricCard
          title={ui("الهويات السارية")}
          tone="success"
          icon={BadgeCheck}
          loading={cardsQuery.isLoading}
          value={stats.active.toLocaleString(displayLocale())}
        />
        <MetricCard
          title={ui("توشك على الانتهاء")}
          tone="warning"
          icon={AlertTriangle}
          loading={cardsQuery.isLoading}
          value={stats.expiringSoon.toLocaleString(displayLocale())}
        />
        <MetricCard
          title={ui("منتهية أو ملغاة")}
          tone="destructive"
          icon={ShieldAlert}
          loading={cardsQuery.isLoading}
          value={stats.inactive.toLocaleString(displayLocale())}
        />
      </section>

      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="gap-3 border-b bg-muted/15 sm:flex-row sm:items-center sm:justify-between">
          <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
            <TabsList>
              <TabsTrigger value="active" className="text-xs">
                {ui("السارية")}
              </TabsTrigger>
              <TabsTrigger value="expiring" className="text-xs">
                {ui("قريبة الانتهاء / منتهية")}
              </TabsTrigger>
              <TabsTrigger value="inactive" className="text-xs">
                {ui("الملغاة")}
              </TabsTrigger>
              <TabsTrigger value="all" className="text-xs">
                {ui("الكل")} ({enriched.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={ui("ابحث برقم الهوية أو الاسم أو التصريح…")}
              className="pr-9"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {cardsQuery.isError ? (
            <div role="alert" className="p-8 text-center text-sm text-destructive">
              {ui("تعذر تحميل الهويات: ")}
              {(cardsQuery.error as Error).message}
            </div>
          ) : cardsQuery.isLoading ? (
            <div className="space-y-2 p-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/40" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-12 text-center text-sm text-muted-foreground">
              {ui("لا توجد هويات صادرة في هذا العرض. استخدم «إصدار هوية لموظف» عند الطلب.")}
            </p>
          ) : (
            <div className="max-h-[580px] overflow-auto">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr>
                    <th>{ui("رقم الهوية")}</th>
                    <th>{ui("الموظف")}</th>
                    <th>{ui("القسم والصفة")}</th>
                    <th>{ui("رقم التصريح الأمني")}</th>
                    <th>{ui("الصلاحية")}</th>
                    <th>{ui("الحالة")}</th>
                    <th>{ui("الإجراءات")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.id}>
                      <td className="font-bold tabular-nums">{row.card_no}</td>
                      <td>
                        <div className="font-semibold">{row.full_name_snapshot}</div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {row.employee_no_snapshot}
                          {row.phone_snapshot ? ` · ${row.phone_snapshot}` : ""}
                        </div>
                      </td>
                      <td>
                        <div>{row.department_snapshot || "—"}</div>
                        <div className="text-xs text-muted-foreground">
                          {row.position_snapshot || "—"}
                        </div>
                      </td>
                      <td className="font-semibold tabular-nums">
                        {row.clearanceNo ? (
                          <Badge variant="outline" className="border-primary/40 text-primary">
                            {row.clearanceNo}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">{ui("غير مرتبط")}</span>
                        )}
                      </td>
                      <td className="text-xs tabular-nums">
                        <div>{row.issued_at}</div>
                        <div className="font-semibold">{row.expires_at}</div>
                      </td>
                      <td>
                        {row.status === "revoked" ? (
                          <Badge variant="destructive">{ui("ملغاة")}</Badge>
                        ) : row.health === "expired" ? (
                          <Badge variant="destructive">{ui("منتهية")}</Badge>
                        ) : row.health === "expiring_soon" ? (
                          <Badge className="bg-amber-500/15 text-amber-800 dark:text-amber-200">
                            {ui("توشك على الانتهاء")}
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="ml-1 h-3 w-3" />
                            {ui("سارية")}
                          </Badge>
                        )}
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => void openPrintPreview(row)}>
                            <Printer className="ml-1.5 h-3.5 w-3.5" />
                            {ui("معاينة وطباعة")}
                          </Button>
                          <Button asChild size="sm" variant="ghost">
                            <a
                              href={`/verify/${row.verification_token}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="ml-1 h-3.5 w-3.5" />
                              {ui("التحقق")}
                            </a>
                          </Button>
                          {row.status === "active" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => {
                                setRevokeTarget(row);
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Issue New Employee ID Dialog */}
      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent dir={dir} className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{ui("إصدار هوية وظيفية جديدة")}</DialogTitle>
            <DialogDescription>
              {ui("تُصدر الهوية عند طلب الموظف مع ربطها بالتصريح الأمني وباركود التحقق المباشر")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="id-emp-search">{ui("بحث عن الموظف")}</Label>
                <Input
                  id="id-emp-search"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder={ui("الاسم أو الرقم الوظيفي…")}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>{ui("اختيار الموظف")}</Label>
                <Select value={selectedEmpId} onValueChange={handleSelectEmployee}>
                  <SelectTrigger>
                    <SelectValue placeholder={ui("اختر الموظف…")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(employeesQuery.data ?? []).map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.employee_no} — {emp.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {selectedEmployee && (
              <div className="rounded-xl border bg-muted/25 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm">{selectedEmployee.full_name}</span>
                  <Badge variant="outline">{selectedEmployee.employee_no}</Badge>
                </div>
                <p className="mt-1 text-muted-foreground">
                  {selectedEmployee.departments?.name ?? ui("بدون قسم")} ·{" "}
                  {selectedEmployee.position ?? ui("بدون صفة")}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="id-card-no">{ui("رقم الهوية")}</Label>
                <Input
                  id="id-card-no"
                  value={cardNo}
                  onChange={(e) => setCardNo(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="id-phone">{ui("رقم الهاتف على الهوية")}</Label>
                <Input
                  id="id-phone"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="07xxxxxxxxx"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label>{ui("ربط التصريح الأمني للدخول")}</Label>
              {selectedEmpId ? (
                empClearancesQuery.data?.length ? (
                  <Select value={selectedClearanceId} onValueChange={setSelectedClearanceId}>
                    <SelectTrigger>
                      <SelectValue placeholder={ui("اختر التصريح الأمني الساري…")} />
                    </SelectTrigger>
                    <SelectContent>
                      {empClearancesQuery.data.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.clearance_no} ({c.clearance_kind === "temporary" ? ui("مؤقت") : ui("6 أشهر")} ·{" "}
                          {ui("ينتهي ")}
                          {c.expires_at})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-50/70 p-3 text-xs text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                    <span>{ui("لا يملك هذا الموظف تصريحاً أمنياً سارياً حالياً.")}</span>
                    <Link to="/security-clearances" className="font-bold text-primary underline">
                      {ui("إصدار تصريح أولاً")}
                    </Link>
                  </div>
                )
              ) : (
                <p className="text-xs text-muted-foreground">
                  {ui("اختر موظفاً لعرض تصاريحه الأمنية السارية.")}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="id-company">{ui("اسم الشركة")}</Label>
                <Input
                  id="id-company"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="id-slogan">{ui("الشعار الفرعي")}</Label>
                <Input
                  id="id-slogan"
                  value={companySlogan}
                  onChange={(e) => setCompanySlogan(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="id-issued">{ui("تاريخ الإصدار")}</Label>
                <Input
                  id="id-issued"
                  type="date"
                  value={issuedAt}
                  onChange={(e) => setIssuedAt(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="id-expires">{ui("تاريخ الانتهاء")}</Label>
                <Input
                  id="id-expires"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="id-photo">{ui("صورة الشخص المعني")}</Label>
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="id-photo"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border bg-muted/40 px-3.5 py-2 text-xs font-semibold hover:bg-muted"
                >
                  <Upload className="h-4 w-4 text-primary" />
                  {photoFile ? photoFile.name : ui("اختيار صورة شخصية (JPG / PNG)")}
                </label>
                <input
                  id="id-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setPhotoFile(file);
                    setPhotoPreviewUrl(file ? URL.createObjectURL(file) : null);
                  }}
                />
                {photoPreviewUrl && (
                  <img
                    src={photoPreviewUrl}
                    alt={ui("معاينة الصورة")}
                    className="h-12 w-12 rounded-full border-2 border-primary object-cover"
                  />
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t pt-3">
              <Button variant="outline" onClick={() => setIssueOpen(false)}>
                {ui("إلغاء")}
              </Button>
              <Button
                onClick={() => issueCardMutation.mutate()}
                disabled={issueCardMutation.isPending}
              >
                {issueCardMutation.isPending ? ui("جارٍ الإصدار…") : ui("حفظ وإصدار الهوية")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Printable ID Card Preview Dialog */}
      <Dialog open={!!printTarget} onOpenChange={(open) => !open && setPrintTarget(null)}>
        <DialogContent dir={dir} className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{ui("طباعة الهوية الوظيفية")}</DialogTitle>
          </DialogHeader>
          {printTarget && <EmployeeIdCardPrint card={printTarget} />}
        </DialogContent>
      </Dialog>

      {/* Revoke Confirmation Dialog */}
      <Dialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <DialogContent dir={dir} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{ui("إلغاء الهوية الوظيفية")}</DialogTitle>
            <DialogDescription>
              {revokeTarget?.card_no} — {ui("سيظهر إشعار الإلغاء فوراً عند مسح الباركود.")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="id-revoke-reason">{ui("سبب الإلغاء")}</Label>
              <Input
                id="id-revoke-reason"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder={ui("مثال: فقدان الهوية أو انتهاء الخدمة")}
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
