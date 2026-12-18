import type { ReactNode } from "react";
import {
  Check,
  ClipboardList,
  Cog,
  FileCheck2,
  MapPin,
  Printer,
  Search,
  Send,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolvePlanPresentation } from "@/lib/plan-presentation";
import { cn } from "@/lib/utils";
import { direction, displayLocale, ui } from "@/lib/ui-language";

type PlanSpecialtyLike = {
  specialty: string;
  quantity: number;
  notes?: string;
  heavy_equipment?: boolean;
  equipment_name?: string;
  equipment_quantity?: number;
  color?: string;
};

export type ExecutivePlanLike = {
  id: string;
  site_id: string;
  site_name: string;
  requested_by_name: string;
  applicant_name: string;
  request_date: string;
  status: "requested" | "planning_approved" | "management_review" | "finalized";
  request_notes: string | null;
  planning_notes: string | null;
  management_notes: string | null;
  engineer_notes: string | null;
  specialties: PlanSpecialtyLike[];
  assigned_staff: unknown;
  final_plan: {
    title?: string;
    summary?: string;
    notes?: string;
    specialties?: PlanSpecialtyLike[];
  } | null;
};

export type ExecutiveSiteLike = {
  id: string;
  name: string;
  ctr_code?: string | null;
  location?: string | null;
};

const statusLabelMap: Record<ExecutivePlanLike["status"], string> = {
  requested: "بانتظار موافقة التخطيط",
  planning_approved: "موافق عليه من التخطيط · قيد التوزيع",
  management_review: "بانتظار الإصدار النهائي",
  finalized: "موافق عليها من جميع الأقسام · صادرة",
};

const WORKFLOW_STEPS: {
  key: ExecutivePlanLike["status"];
  title: string;
  icon: typeof Send;
  accent: string;
}[] = [
  {
    key: "requested",
    title: "إرسال الخطة",
    icon: Send,
    accent: "border-sky-300/80 bg-sky-50/70 text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/30 dark:text-sky-200",
  },
  {
    key: "planning_approved",
    title: "موافقة التخطيط",
    icon: ShieldCheck,
    accent: "border-emerald-300/80 bg-emerald-50/70 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-emerald-200",
  },
  {
    key: "management_review",
    title: "توزيع الكوادر",
    icon: Users,
    accent: "border-teal-300/80 bg-teal-50/70 text-teal-900 dark:border-teal-700/60 dark:bg-teal-950/30 dark:text-teal-200",
  },
  {
    key: "finalized",
    title: "الإصدار النهائي",
    icon: FileCheck2,
    accent: "border-amber-300/80 bg-amber-50/75 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200",
  },
];

export function ExecutivePlanSheet({
  plan,
  site,
  staffSearch = "",
  onStaffSearchChange,
  onExport,
  issued,
  children,
}: {
  plan: ExecutivePlanLike;
  site?: ExecutiveSiteLike;
  staffSearch?: string;
  onStaffSearchChange?: (value: string) => void;
  onExport?: () => void;
  issued: boolean;
  children?: ReactNode;
}) {
  const { meta, cleanRequestNotes, cleanFinalNotes, jobRows, vehicleRows, equipmentRows } =
    resolvePlanPresentation(plan);

  const query = staffSearch.trim().toLocaleLowerCase("ar");
  const filteredJobRows = query
    ? jobRows.filter((row) =>
        `${row.specialty} ${row.displayChips.join(" ")} ${row.department}`
          .toLocaleLowerCase("ar")
          .includes(query),
      )
    : jobRows;

  const filteredVehicleRows = query
    ? vehicleRows.filter((row) =>
        `${row.name} ${row.supportNotes} ${row.department}`.toLocaleLowerCase("ar").includes(query),
      )
    : vehicleRows;

  const filteredEquipmentRows = query
    ? equipmentRows.filter((row) =>
        `${row.name} ${row.supportNotes} ${row.department}`.toLocaleLowerCase("ar").includes(query),
      )
    : equipmentRows;

  const currentStepIdx = WORKFLOW_STEPS.findIndex((s) => s.key === plan.status);
  const siteBadgeLabel = site?.ctr_code || plan.site_name;
  const projectHeading =
    meta?.projectDescription ||
    plan.final_plan?.title ||
    `${plan.site_name} — ${plan.request_date}`;
  const subHeading = meta?.planNo
    ? `${plan.site_name} · ${meta.planNo}`
    : `${plan.site_name}${site?.location ? ` · ${site.location}` : ""}`;

  const activitiesText = meta?.activities || "";
  const dailyNotesText =
    meta?.dailyNotes ||
    plan.engineer_notes?.trim() ||
    cleanFinalNotes ||
    cleanRequestNotes ||
    "";

  const requiredTotal = jobRows.reduce((sum, r) => sum + r.required, 0);
  const assignedTotal = jobRows.reduce((sum, r) => sum + r.assignedCount, 0);

  return (
    <section
      dir={direction()}
      className="planning-final-print overflow-hidden rounded-2xl border border-emerald-500/30 bg-card shadow-sm"
    >
      {/* Top Executive Centered Header */}
      <header className="relative border-b bg-gradient-to-b from-emerald-500/[0.06] via-card to-card px-5 py-6 text-center sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 sm:absolute sm:inset-x-6 sm:top-4 sm:pb-0">
          <Badge
            variant={issued ? "default" : "outline"}
            className={cn(
              "rounded-full px-3 py-1 text-xs",
              issued
                ? "bg-emerald-600 text-white"
                : "border-amber-400/70 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
            )}
          >
            {issued ? ui("خطة صادرة معتمدة") : ui(statusLabelMap[plan.status])}
          </Badge>
          {onExport && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="planning-final-controls gap-1.5 rounded-xl"
              onClick={onExport}
            >
              <Printer className="h-4 w-4 text-primary" />
              {ui("طباعة / PDF")}
            </Button>
          )}
        </div>

        <div className="mx-auto max-w-3xl space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-amber-500/70 bg-amber-50 px-4 py-1 text-sm font-extrabold text-red-900 shadow-xs dark:bg-amber-950/40 dark:text-amber-200">
            <MapPin className="h-3.5 w-3.5 text-amber-600" />
            {siteBadgeLabel}
          </span>
          <h3 className="text-lg font-extrabold tracking-tight text-foreground sm:text-2xl">
            {projectHeading}
          </h3>
          <p className="text-xs font-medium text-muted-foreground sm:text-sm">{subHeading}</p>
        </div>
      </header>

      <div className="space-y-5 p-4 sm:p-6">
        {/* 4-Stage Workflow Path */}
        <section className="space-y-2">
          <p className="text-xs font-bold text-muted-foreground">{ui("مسار الخطة")}</p>
          <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {WORKFLOW_STEPS.map((step, index) => {
              const Icon = step.icon;
              const done = plan.status === "finalized" || index <= currentStepIdx;
              const isCurrent = index === currentStepIdx && plan.status !== "finalized";
              const actor =
                index === 0
                  ? meta?.creatorName || plan.applicant_name || plan.requested_by_name
                  : index === 1
                    ? "قسم التخطيط"
                    : index === 2
                      ? "توزيع الكوادر"
                      : issued
                        ? "الإدارة المعتمدة"
                        : "قيد المتابعة";
              return (
                <li
                  key={step.key}
                  className={cn(
                    "flex items-start justify-between gap-2 rounded-xl border p-3 transition-colors",
                    done
                      ? step.accent
                      : "border-border/70 bg-muted/25 text-muted-foreground",
                    isCurrent && "ring-2 ring-primary/30",
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{ui(step.title)}</span>
                    </div>
                    <p className="truncate text-[11px] opacity-85">{actor}</p>
                  </div>
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                      done
                        ? "bg-foreground/15 text-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {done && index < currentStepIdx ? <Check className="h-3 w-3" /> : index + 1}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Structured 4-Column Metadata Grid */}
        <section className="overflow-hidden rounded-xl border border-border/90">
          <div className="grid grid-cols-1 text-xs md:grid-cols-4">
            {[
              {
                label: "نوع الخطة",
                value: `${meta?.planType || ui("خطة أساسية")}${meta?.planNo ? ` · ${meta.planNo}` : ""}`,
                tint: "bg-sky-50/60 dark:bg-sky-950/20",
              },
              {
                label: "الوصف",
                value: projectHeading,
                tint: "bg-card",
              },
              {
                label: "الموقع",
                value: `${plan.site_name}${site?.ctr_code ? ` (${site.ctr_code})` : ""}`,
                tint: "bg-amber-50/60 dark:bg-amber-950/20",
              },
              {
                label: "المهندس",
                value: meta?.engineerName || plan.applicant_name || "—",
                tint: "bg-card",
              },
              {
                label: "حالة التقدم",
                value:
                  meta?.progressStatus ||
                  `${assignedTotal.toLocaleString(displayLocale())} / ${requiredTotal.toLocaleString(displayLocale())} ${ui("كادر مكلّف")}`,
                tint: "bg-card",
              },
              {
                label: "منشئ الخطة",
                value: meta?.creatorName || plan.requested_by_name || "—",
                tint: "bg-card",
              },
              {
                label: "تاريخ الخطة",
                value: plan.request_date,
                tint: "bg-card",
              },
              {
                label: "حالة الخطة",
                value: ui(statusLabelMap[plan.status]),
                tint: issued
                  ? "bg-emerald-50/75 font-bold text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                  : "bg-amber-50/80 font-bold text-amber-900 dark:bg-amber-950/30 dark:text-amber-200",
              },
            ].map((cell) => (
              <div
                key={cell.label}
                className="grid grid-cols-[110px_1fr] border-b border-border/70 last:border-b-0 md:col-span-2"
              >
                <div className="border-l border-border/70 bg-muted/45 px-3 py-2.5 font-bold text-muted-foreground">
                  {ui(cell.label)}
                </div>
                <div className={cn("px-3 py-2.5 font-medium text-foreground", cell.tint)}>
                  {cell.value}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Activities & Daily Notes */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-50/20 p-3.5 dark:bg-emerald-950/10">
            <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {ui("فعاليات اليوم")}
            </p>
            <p className="mt-2 whitespace-pre-line text-xs leading-6 text-foreground/90">
              {activitiesText || "—"}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-muted/20 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
              <ClipboardList className="h-3.5 w-3.5 text-primary" />
              {ui("ملاحظات هذا اليوم")}
            </p>
            <p className="mt-2 whitespace-pre-line text-xs leading-6 text-foreground/90">
              {dailyNotesText || "—"}
            </p>
          </div>
        </div>

        {/* Search Filter Bar for Resources */}
        {onStaffSearchChange && (
          <div className="planning-final-controls flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/15 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge className="bg-teal-600 text-white">
                {ui("الوظائف: ")}
                {jobRows.length}
              </Badge>
              <Badge className="bg-indigo-600 text-white">
                {ui("المركبات: ")}
                {vehicleRows.length}
              </Badge>
              <Badge className="bg-amber-600 text-white">
                {ui("المعدات والمواد: ")}
                {equipmentRows.length}
              </Badge>
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-9 rounded-xl pr-9 text-xs"
                value={staffSearch}
                onChange={(e) => onStaffSearchChange(e.target.value)}
                placeholder={ui("ابحث في التخصصات، الأسماء، المركبات، المعدات…")}
              />
            </div>
          </div>
        )}

        {/* 1. JOBS / SPECIALTIES SECTION */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />
            <h4 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
              <Users className="h-4 w-4 text-cyan-600" />
              {ui("الوظائف")}
            </h4>
            <Badge variant="outline" className="rounded-full px-2 py-0 text-xs tabular-nums">
              {filteredJobRows.length}
            </Badge>
          </div>
          <div className="overflow-x-auto rounded-xl border border-cyan-500/25">
            <table className="w-full min-w-[760px] text-right text-xs">
              <thead>
                <tr className="bg-cyan-500/10 text-foreground">
                  <th className="w-[22%] p-3">{ui("العنصر")}</th>
                  <th className="w-16 p-3 text-center">{ui("الكمية")}</th>
                  <th className="w-[18%] p-3">{ui("ملاحظات المهندس")}</th>
                  <th className="w-[22%] p-3 text-center">{ui("حالة الدعم")}</th>
                  <th className="p-3">{ui("ملاحظات الدعم / الكادر المكلّف")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredJobRows.length ? (
                  filteredJobRows.map((row) => (
                    <tr key={row.specialty} className="border-t border-border/70">
                      <td className="p-3">
                        <span className="inline-block rounded-full border border-cyan-500/40 bg-cyan-50 px-3 py-1 font-bold text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200">
                          {row.specialty}
                        </span>
                        {row.ctrLabel && (
                          <div className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            {row.ctrLabel}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center text-sm font-extrabold tabular-nums">
                        {row.required}
                      </td>
                      <td className="whitespace-pre-line p-3 text-muted-foreground">
                        {row.engineerNotes || "—"}
                      </td>
                      <td className="p-3 text-center">
                        <Badge
                          className={
                            row.isApproved
                              ? "bg-blue-600 text-white"
                              : "border border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                          }
                        >
                          {ui(row.supportStatus)}
                        </Badge>
                        {row.department && (
                          <div className="mt-1 text-[10px] text-muted-foreground">
                            {row.department}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        {row.displayChips.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {row.displayChips.map((chip, idx) => (
                              <span
                                key={`${chip}-${idx}`}
                                className="inline-flex items-center rounded-full border border-sky-400/50 bg-sky-50/80 px-2.5 py-0.5 text-[11px] font-semibold text-sky-900 dark:bg-sky-950/40 dark:text-sky-200"
                              >
                                {chip}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-muted-foreground">
                      {ui("لا توجد وظائف مسجلة في هذه الخطة.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 2. VEHICLES SECTION */}
        {filteredVehicleRows.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              <h4 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
                <Truck className="h-4 w-4 text-indigo-600" />
                {ui("المركبات")}
              </h4>
              <Badge variant="outline" className="rounded-full px-2 py-0 text-xs tabular-nums">
                {filteredVehicleRows.length}
              </Badge>
            </div>
            <div className="overflow-x-auto rounded-xl border border-indigo-500/25">
              <table className="w-full min-w-[760px] text-right text-xs">
                <thead>
                  <tr className="bg-indigo-500/10 text-foreground">
                    <th className="w-[22%] p-3">{ui("المركبة")}</th>
                    <th className="w-16 p-3 text-center">{ui("الكمية")}</th>
                    <th className="w-[18%] p-3">{ui("ملاحظات المهندس")}</th>
                    <th className="w-[22%] p-3 text-center">{ui("حالة الدعم")}</th>
                    <th className="p-3">{ui("تفاصيل المركبة / السائق")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVehicleRows.map((item, idx) => (
                    <tr key={`${item.name}-${idx}`} className="border-t border-border/70">
                      <td className="p-3">
                        <span className="inline-block rounded-full border border-indigo-500/40 bg-indigo-50 px-3 py-1 font-bold text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                          {item.name}
                        </span>
                        {item.ctrLabel && (
                          <div className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            {item.ctrLabel}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center text-sm font-extrabold tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="whitespace-pre-line p-3 text-muted-foreground">
                        {item.engineerNotes || "—"}
                      </td>
                      <td className="p-3 text-center">
                        <Badge
                          className={
                            item.supportStatus === "معتمد"
                              ? "bg-blue-600 text-white"
                              : "border border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                          }
                        >
                          {ui(item.supportStatus)}
                        </Badge>
                        {item.department && (
                          <div className="mt-1 text-[10px] text-muted-foreground">
                            {item.department}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-pre-line p-3 font-medium">
                        {item.supportNotes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 3. EQUIPMENT & MATERIALS SECTION */}
        {filteredEquipmentRows.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              <h4 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
                <Cog className="h-4 w-4 text-amber-600" />
                {ui("المعدات والمواد")}
              </h4>
              <Badge variant="outline" className="rounded-full px-2 py-0 text-xs tabular-nums">
                {filteredEquipmentRows.length}
              </Badge>
            </div>
            <div className="overflow-x-auto rounded-xl border border-amber-500/30">
              <table className="w-full min-w-[760px] text-right text-xs">
                <thead>
                  <tr className="bg-amber-500/10 text-foreground">
                    <th className="w-[22%] p-3">{ui("العنصر")}</th>
                    <th className="w-16 p-3 text-center">{ui("الكمية")}</th>
                    <th className="w-[18%] p-3">{ui("ملاحظات المهندس")}</th>
                    <th className="w-[22%] p-3 text-center">{ui("حالة الدعم")}</th>
                    <th className="p-3">{ui("ملاحظات الدعم")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEquipmentRows.map((item, idx) => (
                    <tr key={`${item.name}-${idx}`} className="border-t border-border/70">
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary" className="text-[10px]">
                            {item.category}
                          </Badge>
                          <span className="inline-block rounded-full border border-amber-500/40 bg-amber-50 px-3 py-1 font-bold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                            {item.name}
                          </span>
                        </div>
                        {item.ctrLabel && (
                          <div className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            {item.ctrLabel}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center text-sm font-extrabold tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="whitespace-pre-line p-3 text-muted-foreground">
                        {item.engineerNotes || "—"}
                      </td>
                      <td className="p-3 text-center">
                        <Badge
                          className={
                            item.supportStatus === "معتمد"
                              ? "bg-blue-600 text-white"
                              : "border border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                          }
                        >
                          {ui(item.supportStatus)}
                        </Badge>
                        {item.department && (
                          <div className="mt-1 text-[10px] text-muted-foreground">
                            {item.department}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-pre-line p-3 font-medium">
                        {item.supportNotes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {children ? <div className="planning-final-controls">{children}</div> : null}
      </div>
    </section>
  );
}
