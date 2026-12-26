import { displayLocale, ui } from "@/lib/ui-language";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Fingerprint } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { StaffAssignmentGroup } from "@/lib/planning-staff";
import { reconcilePlanSite, summarizeBiometricMatch, type BiometricMatchResults, type SiteMatchState } from "@/lib/biometric-match";

type Punch = {
  id: string;
  employee_id: string | null;
  employee_no: string | null;
  verify_time: string;
  device_id: string | null;
  is_suspicious: boolean | null;
};
const stateLabels: Record<SiteMatchState, string> = {
  matched: "حضر في الموقع المكلّف به",
  other_site: "حضر في موقع آخر",
  unknown_site: "بصمة معتمدة · الموقع غير محسوم",
  no_punch: "لم تُسجّل بصمة معتمدة",
};
export type { BiometricMatchResults } from "@/lib/biometric-match";

/** Read-only comparison. Site classification never changes wage/attendance summaries. */
export function PlanBiometricMatch({ planDate, assignments, siteId, autoLoad = false, onMatchChange }: {
  planDate: string;
  assignments: StaffAssignmentGroup[];
  siteId?: string;
  autoLoad?: boolean;
  onMatchChange?: (results: BiometricMatchResults | null) => void;
}) {
  const [enabled, setEnabled] = useState(autoLoad);
  const employees = useMemo(
    () => Array.from(new Map(assignments.flatMap((g) => g.employees.map((e) => [e.id, { ...e, specialty: g.specialty }] as const))).values()),
    [assignments],
  );
  const ids = employees.map((e) => e.id);
  const query = useQuery({
    queryKey: ["plan-biometric-match", planDate, ids.join(","), siteId ?? ""],
    enabled: enabled && (ids.length > 0 || !!siteId),
    queryFn: async ({ signal }) => {
      const start = new Date(`${planDate.slice(0, 10)}T00:00:00+03:00`);
      const end = new Date(start.getTime() + 2 * 86_400_000);
      const data = new Map<string, Punch>();
      const siteDeviceIds: string[] = [];
      if (siteId) {
        for (let from = 0; ; ) {
          const result = await supabase.from("punch_device_sites").select("device_id").eq("site_id", siteId)
            .order("device_id").range(from, from + 999).abortSignal(signal);
          if (result.error) throw result.error;
          if (!result.data.length) break;
          siteDeviceIds.push(...result.data.map((link) => link.device_id));
          from += result.data.length;
        }
      }
      // Continue by actual rows received: the service cap may be lower than 1,000.
      for (const [field, values] of [["employee_id", ids], ["device_id", siteDeviceIds]] as const) {
        for (let offset = 0; offset < values.length; offset += 100) {
          for (let from = 0; ; ) {
            const result = await (supabase as import("@supabase/supabase-js").SupabaseClient).from("reviewed_punches")
              .select("id, employee_id, employee_no, verify_time, device_id, is_suspicious")
              .in(field, values.slice(offset, offset + 100))
              .gte("verify_time", start.toISOString()).lt("verify_time", end.toISOString())
              .eq("work_day", planDate.slice(0, 10)).or("review_state.is.null,review_state.not.in.(pending,rejected)")
              .order("verify_time").order("id").range(from, from + 999).abortSignal(signal);
            if (result.error) throw result.error;
            const rows = result.data as Punch[];
            if (!rows.length) break;
            for (const row of rows) data.set(row.id, row);
            from += rows.length;
          }
        }
      }
      const punches = [...data.values()].sort((a, b) => a.verify_time.localeCompare(b.verify_time) || a.id.localeCompare(b.id));
      const deviceIds = [...new Set(punches.flatMap((p) => p.device_id ? [p.device_id] : []))];
      const names = new Map<string, string>();
      const deviceSites = new Map<string, string[]>();
      for (let offset = 0; offset < deviceIds.length; offset += 100) {
        const subset = deviceIds.slice(offset, offset + 100);
        for (let from = 0; ; ) {
          const result = await supabase.from("devices").select("id, name").in("id", subset)
            .order("id").range(from, from + 999).abortSignal(signal);
          if (result.error) throw result.error;
          if (!result.data.length) break;
          for (const device of result.data) names.set(device.id, device.name);
          from += result.data.length;
        }
        if (siteId) for (let from = 0; ; ) {
          const result = await supabase.from("punch_device_sites").select("device_id, site_id").in("device_id", subset)
            .order("device_id").order("site_id").range(from, from + 999).abortSignal(signal);
          if (result.error) throw result.error;
          if (!result.data.length) break;
          for (const link of result.data) deviceSites.set(link.device_id, [...(deviceSites.get(link.device_id) ?? []), link.site_id]);
          from += result.data.length;
        }
      }
      const first = new Map<string, { time: string; device: string; employeeNo: string | null }>();
      const targetHits = new Set<string>();
      for (const p of punches) {
        if (p.is_suspicious || !p.employee_id) continue;
        const sites = p.device_id ? deviceSites.get(p.device_id) ?? [] : [];
        const atTarget = !!siteId && sites.length === 1 && sites[0] === siteId;
        // Prefer a target-site punch for display, but keep the first accepted punch for totals.
        if (first.has(p.employee_id) && (!atTarget || targetHits.has(p.employee_id))) continue;
        if (atTarget) targetHits.add(p.employee_id);
        first.set(p.employee_id, {
          time: new Date(p.verify_time).toLocaleTimeString(displayLocale(), { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Baghdad" }),
          device: (p.device_id && names.get(p.device_id)) || "جهاز غير معروف",
          employeeNo: p.employee_no,
        });
      }
      const reconciliation = siteId ? reconcilePlanSite(ids, punches, deviceSites, siteId) : null;
      const outsideNames = new Map<string, string>();
      const outsiders = reconciliation?.outsidePlanIds ?? [];
      for (let offset = 0; offset < outsiders.length; offset += 100) {
        for (let from = 0; ; ) {
          const result = await supabase.from("employees").select("id, full_name").in("id", outsiders.slice(offset, offset + 100))
            .order("id").range(from, from + 999).abortSignal(signal);
          if (result.error) throw result.error;
          if (!result.data.length) break;
          for (const person of result.data) outsideNames.set(person.id, person.full_name);
          from += result.data.length;
        }
      }
      return { first, reconciliation, outsideNames };
    },
  });
  useEffect(() => {
    if (!query.data || query.isFetching || query.isError || !employees.length) {
      onMatchChange?.(null);
      return;
    }
    onMatchChange?.(summarizeBiometricMatch(employees, new Set(query.data.first.keys())));
  }, [query.data, query.isFetching, query.isError, employees, onMatchChange]);

  if (!employees.length && !siteId) return null;
  const result = query.data;
  const present = result ? employees.filter((e) => result.first.has(e.id)).length : 0;
  const counts = (state: SiteMatchState) => [...(result?.reconciliation?.states.values() ?? [])].filter((value) => value === state).length;
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold"><Fingerprint className="h-4 w-4 shrink-0 text-primary" />{ui("مطابقة الخطة مع البصمة ليوم ")}{planDate.slice(0, 10)}</div>
        <Button type="button" size="sm" variant={enabled ? "outline" : "default"}
          onClick={() => (enabled ? query.refetch() : setEnabled(true))} disabled={query.isFetching}>
          {query.isFetching ? ui("جارٍ المطابقة...") : enabled ? ui("تحديث المطابقة") : ui("مطابقة مع البصمة")}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{ui("للمراجعة فقط؛ لا تعدّل هذه المطابقة الحضور أو الأجور. تُعرض البصمات المعتمدة المتاحة لصلاحياتك، ولا يُعد غياب البصمة حكماً نهائياً بالغياب.")}</p>
      {query.error && <p role="alert" className="mt-2 text-sm text-destructive">{ui("تعذر قراءة حركات البصمة أو ربط الأجهزة بالمواقع. أعد المحاولة.")}</p>}
      {result && !query.isError && !query.isFetching && <>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {result.reconciliation ? <>
            <Badge>{ui("في الموقع المكلّف: ")}{counts("matched")}</Badge>
            <Badge variant="destructive">{ui("في موقع آخر: ")}{counts("other_site")}</Badge>
            <Badge variant="secondary">{ui("الموقع غير محسوم: ")}{counts("unknown_site")}</Badge>
            <Badge variant="outline">{ui("خارج كادر هذه الخطة: ")}{result.reconciliation.outsidePlanIds.length}</Badge>
          </> : <Badge>{ui("لديه بصمة معتمدة: ")}{present}</Badge>}
          <Badge variant="destructive">{ui("دون بصمة معتمدة: ")}{employees.length - present}</Badge>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {employees.map((e) => {
            const hit = result.first.get(e.id);
            const state = result.reconciliation?.states.get(e.id);
            return <div key={e.id} className={`min-w-0 rounded-lg border p-2 text-sm ${hit ? "border-primary/40 bg-background" : "border-destructive/40 bg-destructive/5"}`}>
              <p className="truncate font-semibold">{e.full_name}</p>
              <p className="text-xs text-muted-foreground">{e.specialty} · {e.employee_no || "—"}</p>
              <p className="mt-1 text-xs font-medium">{ui(state ? stateLabels[state] : hit ? "لديه بصمة معتمدة" : stateLabels.no_punch)}</p>
              {hit && <p className="mt-1 text-xs text-muted-foreground">{hit.time} · {hit.device}</p>}
            </div>;
          })}
        </div>
        {!!result.reconciliation?.outsidePlanIds.length && <div className="mt-3 rounded-lg border bg-background p-3">
          <h4 className="font-semibold">{ui("حضروا في الموقع خارج كادر هذه الخطة")}</h4>
          <p className="text-xs text-muted-foreground">{ui("قد يكونون مكلّفين بخطة أخرى؛ راجع التكليف قبل اتخاذ أي إجراء.")}</p>
          {result.reconciliation.outsidePlanIds.map((id) => <p key={id} className="mt-2 text-sm">{result.outsideNames.get(id) || result.first.get(id)?.employeeNo || ui("موظف مرتبط")}</p>)}
        </div>}
      </>}
    </div>
  );
}
