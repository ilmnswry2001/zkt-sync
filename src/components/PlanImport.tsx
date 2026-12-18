import { matchSiteId } from "@/lib/plan-import";
import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Cog,
  FileSpreadsheet,
  Truck,
  Upload,
  Users,
  AlertTriangle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { readPlans, type ParsedImportedPlan } from "@/lib/plan-import";
import { extractPlanMeta } from "@/lib/plan-presentation";
import { direction, ui } from "@/lib/ui-language";

type SiteOption = { id: string; name: string; ctr_code?: string | null; status?: string; description?:string|null };

type Props = {
  sites: readonly SiteOption[];
  options: readonly string[];
  existing: (string | null | undefined)[];
  apply?: (siteId: string, plan: ParsedImportedPlan, quantities: Map<string, number>) => void;
  onBatchImport?: (
    items: {
      siteId: string;
      siteName: string;
      plan: ParsedImportedPlan;
      quantities: Map<string, number>;
    }[],
  ) => Promise<void>;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "secondary";
};

export function PlanImport({
  sites,
  options,
  existing,
  apply,
  onBatchImport,
  triggerLabel = "استيراد الخطط",
  triggerVariant = "outline",
}: Props) {
  const [open, setOpen] = useState(false);
  const [plans, setPlans] = useState<ParsedImportedPlan[]>([]);
  const [index, setIndex] = useState(0);
  const [siteByPlan, setSiteByPlan] = useState<Map<string, string>>(new Map());
  const [mapping, setMapping] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [importingBatch, setImportingBatch] = useState(false);
  const [error, setError] = useState("");

  const plan = plans[index];
  const selectedSiteId = plan ? (siteByPlan.get(plan.id) ?? "") : "";
  const jobs = Array.from(plan?.jobs ?? new Map<string, number>());

  const totals = useMemo(() => {
    const map = new Map<string, number>();
    for (const [name, n] of jobs) {
      const target = mapping.get(name) ?? name;
      map.set(target, (map.get(target) ?? 0) + n);
    }
    return map;
  }, [jobs, mapping]);

  const existingIds = useMemo(() => {
    const set = new Set<string>();
    for (const note of existing) {
      if (!note) continue;
      const { meta } = extractPlanMeta(note);
      if (meta?.planNo) set.add(meta.planNo);
      const match = /\[Excel\s+([^\]]+)\]/.exec(note);
      if (match?.[1]) set.add(match[1]);
    }
    return set;
  }, [existing]);

  const duplicate = Boolean(plan && existingIds.has(plan.id));
  const invalid = Array.from(totals).some(([name, n]) => !options.includes(name) || n > 999999999);

  const batchReadyItems = useMemo(() => {
    return plans
      .filter((p) => !existingIds.has(p.id))
      .map((p) => {
        const sId = siteByPlan.get(p.id) ?? "";
        const siteObj = sites.find((s) => s.id === sId);
        if (!siteObj || (siteObj.status && siteObj.status !== "active") || !p.jobs.size || p.notes.length>5000) return null;
        const q = new Map<string, number>();
        for (const [name, n] of p.jobs) {
          const target = mapping.get(name) ?? name;
          q.set(target, (q.get(target) ?? 0) + n);
        }
        if ([...q].some(([name,n])=>!options.includes(name)||n>999999999)) return null;
        return { siteId: siteObj.id, siteName: siteObj.name, plan: p, quantities: q };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [plans, existingIds, siteByPlan, sites, mapping, options]);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError("");
    setPlans([]);
    setIndex(0);
    setMapping(new Map());
    try {
      const parsed = await readPlans(file);
      const autoSites = new Map<string, string>();
      for (const p of parsed) {
        const matched = matchSiteId(p, sites);
        if (matched) autoSites.set(p.id, matched);
      }
      setSiteByPlan(autoSites);
      setPlans(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر قراءة الملف");
    } finally {
      setBusy(false);
    }
  };

  const handleBatch = async () => {
    if (!onBatchImport || !batchReadyItems.length) return;
    setImportingBatch(true);
    try {
      await onBatchImport(batchReadyItems);
      setOpen(false);
      setPlans([]);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر إكمال الدفعة");
    } finally {
      setImportingBatch(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant={triggerVariant} className="min-h-11 gap-2 rounded-xl">
          <FileSpreadsheet className="h-4 w-4 text-primary" />
          {ui(triggerLabel)}
        </Button>
      </DialogTrigger>

      <DialogContent dir={direction()} className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            {ui("استيراد خطط الأعمال من Excel")}
          </DialogTitle>
          <DialogDescription>
            {ui("ارفع ملفاً يحتوي ورقتي «خطط الأعمال» و«تفاصيل البنود». يميّز النظام تلقائياً بين الوظائف، المركبات، والمعدات مع استخراج الأسماء المكلّفة.")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 bg-primary/[0.03] p-5 text-center transition hover:bg-primary/[0.06]">
            <Upload className="h-6 w-6 text-primary" />
            <span className="font-semibold text-foreground">
              {busy ? ui("جارٍ قراءة الملف…") : ui("اختر ملف Excel (.xlsx)")}
            </span>
            <span className="text-xs text-muted-foreground">
              {ui("الحد الأقصى 5 ميغابايت")}
            </span>
            <input
              aria-label={ui("ملف الخطط")}
              type="file"
              accept=".xlsx"
              disabled={busy || importingBatch}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void handleFile(file);
              }}
            />
          </label>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {plans.length > 0 && plan && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/25 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="tabular-nums">
                    {plans.length} {ui("خطة مقروءة")}
                  </Badge>
                  <Badge className="bg-emerald-600 text-white tabular-nums">
                    {batchReadyItems.length} {ui("جاهزة للاستيراد")}
                  </Badge>
                </div>
                {onBatchImport && batchReadyItems.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={importingBatch}
                    onClick={() => void handleBatch()}
                    className="gap-1.5"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {importingBatch
                      ? ui("جارٍ الاستيراد…")
                      : `${ui("إرسال الجاهز للمراجعة")} (${batchReadyItems.length})`}
                  </Button>
                )}
              </div>

              {/* Plan Selector */}
              <div className="flex flex-col gap-2">
                <Label>
                  {ui("معاينة الخطة")} ({index + 1} / {plans.length})
                </Label>
                <Select
                  value={String(index)}
                  onValueChange={(v) => setIndex(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((p, i) => (
                      <SelectItem key={p.id} value={String(i)}>
                        {p.id} · {p.location} · {p.project}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!selectedSiteId && <p role="status" className="text-amber-700 dark:text-amber-300">طابق الموقع والمشروع يدوياً لتضمين الخطة في الدفعة.</p>}
              {(!jobs.length || invalid || plan.notes.length>5000) && <p role="alert">مستبعدة من الدفعة · {!jobs.length ? "الخطة بلا وظائف" : invalid ? "راجع التخصصات" : "التفاصيل تتجاوز حد الطلب"}</p>}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-50/50 p-2.5 text-center dark:bg-cyan-950/20">
                  <div className="flex items-center justify-center gap-1 text-xs font-bold text-cyan-800 dark:text-cyan-200">
                    <Users className="h-3.5 w-3.5" />
                    {ui("الوظائف")}
                  </div>
                  <p className="mt-1 text-lg font-extrabold tabular-nums">{plan.jobItems.length}</p>
                </div>
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-50/50 p-2.5 text-center dark:bg-indigo-950/20">
                  <div className="flex items-center justify-center gap-1 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                    <Truck className="h-3.5 w-3.5" />
                    {ui("المركبات")}
                  </div>
                  <p className="mt-1 text-lg font-extrabold tabular-nums">
                    {plan.vehicleItems.length}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-500/30 bg-amber-50/50 p-2.5 text-center dark:bg-amber-950/20">
                  <div className="flex items-center justify-center gap-1 text-xs font-bold text-amber-800 dark:text-amber-200">
                    <Cog className="h-3.5 w-3.5" />
                    {ui("المعدات والمواد")}
                  </div>
                  <p className="mt-1 text-lg font-extrabold tabular-nums">
                    {plan.equipmentItems.length}
                  </p>
                </div>
              </div>

              {/* Site Mapping */}
              <div className="flex flex-col gap-2">
                <Label>{ui("موقع المشروع داخل النظام")}</Label>
                <Select
                  value={selectedSiteId}
                  onValueChange={(val) =>
                    setSiteByPlan((prev) => new Map(prev).set(plan.id, val))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={ui("اختر الموقع…")} />
                  </SelectTrigger>
                  <SelectContent>
                    {sites.filter(s=>!s.status||s.status==="active").map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.ctr_code ? `${s.ctr_code} · ${s.name}` : s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Specialty Mapping if needed */}
              {jobs.some(([name]) => !options.includes(mapping.get(name) ?? name)) && (
                <div className="space-y-2 rounded-xl border p-3">
                  <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                    {ui("مطابقة التخصصات غير الموجودة في الدليل:")}
                  </p>
                  {jobs
                    .filter(([name]) => !options.includes(mapping.get(name) ?? name))
                    .map(([name, n]) => (
                      <div key={name} className="grid grid-cols-[1fr_1fr] items-center gap-2">
                        <span className="text-xs font-medium">
                          {name} × {n}
                        </span>
                        <Select
                          value={mapping.get(name) ?? ""}
                          onValueChange={(val) =>
                            setMapping((prev) => new Map(prev).set(name, val))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder={ui("اختر الاختصاص…")} />
                          </SelectTrigger>
                          <SelectContent>
                            {options.map((o) => (
                              <SelectItem key={o} value={o}>
                                {o}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                </div>
              )}

              {duplicate && (
                <p role="alert" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {ui("رقم الخطة موجود مسبقاً في السجل الحالي.")}
                </p>
              )}

              {apply && (
                <div className="flex justify-end gap-2 border-t pt-3">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                    {ui("إغلاق")}
                  </Button>
                  <Button
                    type="button"
                    disabled={
                      importingBatch || !jobs.length || plan.notes.length>5000 || !sites.some((s) => s.id === selectedSiteId && (!s.status||s.status==="active")) ||
                      duplicate ||
                      invalid ||
                      !plan.count
                    }
                    onClick={() => {
                      apply(selectedSiteId, plan, totals);
                      setOpen(false);
                    }}
                  >
                    {ui("تعبئة هذه الخطة للمراجعة")}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
