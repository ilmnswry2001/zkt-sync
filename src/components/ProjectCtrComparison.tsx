import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Save, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WorkshopSitePicker } from "@/components/WorkshopManagementFields";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { ctrComparisonStatus, sumAvailableQuantities, sumComparableDifference, type ProjectCtrRow } from "@/lib/project-ctr-comparison";
import { formatErrorMessage } from "@/lib/error-message";
import { loadAllRows } from "@/lib/monthly-report";
import { direction, ui } from "@/lib/ui-language";

type Draft = Record<string, { text: string; expected: number | null }>;

function parseQuantity(text: string) {
  const digits = text.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
  return /^\d+$/.test(digits) && Number(digits) <= 2147483647 ? Number(digits) : null;
}

export function ProjectCtrComparison({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const [site, setSite] = useState("");
  const [date, setDate] = useState(todayInBaghdad);
  const [override, setOverride] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const edited = Object.keys(draft).length;
  const sites = useQuery({
    queryKey: ["project-ctr-sites"],
    queryFn: () => loadAllRows((from, to) =>
      supabase.from("sites").select("id, name, ctr_code").order("name").order("id").range(from, to),
    ),
  });
  const comparison = useQuery({
    queryKey: ["project-ctr-comparison", site, date],
    enabled: Boolean(site && date),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_project_ctr_comparison" as never, {
        p_site: site, p_date: date,
      } as never);
      if (error) throw error;
      return data as unknown as ProjectCtrRow[];
    },
  });
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const start = String(form.get("start"));
      const { error } = await supabase.rpc("save_project_ctr_quantity" as never, {
        p_site: site, p_specialty: String(form.get("specialty")), p_start: start,
        p_end: override ? start : String(form.get("end")),
        p_override: override, p_quantity: Number(form.get("quantity")),
      } as never);
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["project-ctr-comparison", site] }),
        qc.invalidateQueries({ queryKey: ["daily-inventory"] }),
      ]);
      toast.success(ui("تم حفظ كمية CTR"));
    },
    onError: error => toast.error(ui(formatErrorMessage(error, "تعذر حفظ كمية CTR"))),
  });
  const batch = useMutation({
    retry: false,
    mutationFn: async () => {
      const changes = Object.entries(draft).map(([specialty_id, entry]) => ({
        specialty_id, expected: entry.expected, quantity: parseQuantity(entry.text),
      }));
      if (!canEdit || !changes.length || changes.some(change => change.quantity === null)) {
        throw new Error(ui("راجع الكميات قبل الحفظ"));
      }
      const { data, error } = await supabase.rpc("save_ctr_day_quantities" as never, {
        p_site: site, p_day: date, p_changes: changes,
      } as never);
      if (error) throw new Error(error.code === "PGRST202" ? ui("يلزم تطبيق تحديث حفظ كميات CTR") : error.message);
      if (data !== changes.length) throw new Error(ui("تعذر تأكيد عدد القيم المحفوظة. حدّث المقارنة."));
      return changes;
    },
    onSuccess: async (changes) => {
      const quantities = new Map(changes.map(change => [change.specialty_id, change.quantity]));
      qc.setQueryData<ProjectCtrRow[]>(["project-ctr-comparison", site, date], old =>
        old?.map(row => row.specialty_id && quantities.has(row.specialty_id)
          ? { ...row, ctr_qty: quantities.get(row.specialty_id)! } : row),
      );
      setDraft({});
      toast.success(ui("تم حفظ قيم CTR") + " · " + changes.length + " · " + date);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["project-ctr-comparison", site] }),
        qc.invalidateQueries({ queryKey: ["daily-inventory"] }),
      ]);
    },
    onError: error => toast.error(error.message),
  });
  const saving = save.isPending || batch.isPending;
  const invalid = Object.values(draft).some(entry => parseQuantity(entry.text) === null);
  const source = comparison.data ?? [];
  const hasData = (row: ProjectCtrRow) =>
    row.ctr_qty !== null || row.engineer_qty !== null || row.actual_qty !== null;
  const rows = [
    ...source.filter(hasData),
    ...source.filter(row => canEdit && row.active_specialty && !hasData(row)),
  ].map(row => {
    const entry = row.specialty_id && draft[row.specialty_id];
    return entry ? { ...row, ctr_qty: parseQuantity(entry.text) ?? row.ctr_qty } : row;
  });
  const changeQuantity = (id: string, value: string, original: number | null) => {
    batch.reset();
    setDraft(prev => {
      const next = { ...prev };
      const expected = prev[id] ? prev[id].expected : original;
      if (expected === null ? value === "" : parseQuantity(value) === expected) delete next[id];
      else next[id] = { text: value, expected };
      return next;
    });
  };
  const difference = (actual: number | null, target: number | null) =>
    actual === null || target === null ? "—" : actual - target;
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!saving && !edited) save.mutate(new FormData(event.currentTarget));
  };
  return (
    <Card dir={direction()} className="min-w-0">
      <CardHeader><CardTitle>{ui("مقارنة CTR")}</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <fieldset disabled={saving || !!edited} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <WorkshopSitePicker label={ui("المشروع / الموقع")} emptyLabel={ui("اختر مشروعاً")} sites={sites.data ?? []} value={site} onChange={setSite} />
          <label className="flex flex-col gap-2 text-sm">{ui("تاريخ التشغيل")}
            <Input type="date" value={date} onChange={event => setDate(event.target.value)} required />
          </label>
        </fieldset>
        {sites.isError && <div role="alert">{ui("تعذر تحميل المشاريع")} <Button variant="outline" onClick={() => void sites.refetch()}>{ui("إعادة المحاولة")}</Button></div>}
        {canEdit && site && comparison.data && (
          <details key={site + date} className="rounded-xl border bg-muted/20 p-3">
            <summary className="cursor-pointer text-sm font-semibold">{ui("دراسة كميات CTR")} · {ui("إدخال تخصص لفترة أو استثناء")}</summary>
            <form onSubmit={onSubmit} className="mt-3">
              <fieldset disabled={saving || !!edited} className="grid min-w-0 items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <legend className="px-1 font-medium">{ui("دراسة كميات CTR")}</legend>
                <label className="flex flex-col gap-2 text-sm">{ui("التخصص")}
                  <select name="specialty" required defaultValue="" className="h-9 min-w-0 max-w-full rounded-md border bg-background px-2">
                    <option value="" disabled>{ui("اختر التخصص")}</option>
                    {comparison.data.filter(row => row.active_specialty).map(row => (
                      <option key={row.specialty_id} value={row.specialty_id!}>{row.specialty}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-2 text-sm">{ui("من تاريخ")}
                  <Input name="start" type="date" defaultValue={date} required />
                </label>
                {!override && <label className="flex flex-col gap-2 text-sm">{ui("إلى تاريخ")}
                  <Input name="end" type="date" defaultValue={date} required />
                </label>}
                <label className="flex flex-col gap-2 text-sm">{ui("الكمية اليومية")}
                  <Input name="quantity" type="number" min={0} max={2147483647} step={1} required />
                </label>
                <label className="flex min-h-9 items-center gap-2 text-sm">
                  <input type="checkbox" checked={override} onChange={event => setOverride(event.target.checked)} />
                  {ui("استثناء ليوم واحد")}
                </label>
                <Button type="submit">{save.isPending ? ui("جارٍ الحفظ…") : ui("حفظ الكمية")}</Button>
              </fieldset>
            </form>
          </details>
        )}
        {!site && <p className="text-sm text-muted-foreground">{ui("اختر مشروعاً لعرض المقارنة.")}</p>}
        {comparison.isFetching && <p role="status">{ui("جارٍ تحميل المقارنة…")}</p>}
        {comparison.isError && <div role="alert">{ui(formatErrorMessage(comparison.error, "تعذر تحميل المقارنة"))} <Button variant="outline" onClick={() => void comparison.refetch()}>{ui("إعادة المحاولة")}</Button></div>}
        {comparison.data && (rows.length ? (
          <>
          {canEdit && (
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm">
              <strong className="text-primary">{ui("كميات يوم التشغيل")} · <bdi>{date}</bdi></strong>
              <p className="mt-1">{ui("أدخل الكميات في عمود CTR Qty. تُحفظ الخلايا المعدّلة لهذا اليوم فقط. الصفر كمية صريحة.")}</p>
            </div>
          )}
          <div className={canEdit ? "rounded-xl border [&>div]:max-h-[55dvh] [&>div]:scroll-pt-14" : undefined}>
            <Table>
              <TableHeader><TableRow>
                {["التخصص", "CTR Qty", "خطة المهندس", "التقارير اليومية", "الفارق عن CTR", "الفارق عن خطة المهندس", "الحالة"].map(heading => <TableHead key={heading}>{ui(heading)}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody showAllRows>
                {rows.map(row => {
                  const status = ctrComparisonStatus(row);
                  const id = row.specialty_id;
                  const entry = id ? draft[id] : undefined;
                  const invalidCell = !!entry && parseQuantity(entry.text) === null;
                  return <TableRow key={row.specialty_id ?? row.specialty}>
                    <TableCell className="min-w-28 whitespace-normal [overflow-wrap:anywhere]">{row.specialty}{row.specialty_id === null && <p className="text-xs text-muted-foreground">{ui("غير مرتبط بدليل التخصصات")}</p>}</TableCell>
                    <TableCell>
                      {canEdit && row.active_specialty && id ? (
                        <Input
                          aria-label={ui("كمية CTR") + " · " + row.specialty}
                          aria-invalid={invalidCell}
                          dir="ltr" inputMode="numeric" autoComplete="off" placeholder="—"
                          className={`h-9 w-24 text-center font-semibold tabular-nums ${invalidCell
                            ? "border-destructive bg-destructive/10" : entry ? "border-primary bg-primary/10" : "bg-card"}`}
                          disabled={saving}
                          value={entry?.text ?? row.ctr_qty ?? ""}
                          onChange={event => changeQuantity(id, event.target.value, row.ctr_qty)}
                        />
                      ) : row.ctr_qty ?? "—"}
                    </TableCell>
                    <TableCell>{row.engineer_qty ?? "—"}</TableCell>
                    <TableCell>{row.actual_qty ?? "—"}</TableCell>
                    <TableCell>{difference(row.actual_qty, row.ctr_qty)}</TableCell>
                    <TableCell>{difference(row.actual_qty, row.engineer_qty)}</TableCell>
                    <TableCell className={status.exceedsCtr ? "font-semibold text-destructive" : undefined}>{hasData(row) ? status.statuses.map(label => ui(label)).join(" · ") : ui("لا بيانات لهذا اليوم")}</TableCell>
                  </TableRow>;
                })}
                <TableRow className="font-semibold">
                  <TableCell>{edited ? ui("الإجمالي قبل الحفظ") : ui("إجمالي الكميات المسجلة")}</TableCell>
                  {(["ctr_qty", "engineer_qty", "actual_qty"] as const).map(field => <TableCell key={field}>{sumAvailableQuantities(rows, field) ?? "—"}</TableCell>)}
                  <TableCell>{sumComparableDifference(rows, "ctr_qty") ?? "—"}</TableCell>
                  <TableCell>{sumComparableDifference(rows, "engineer_qty") ?? "—"}</TableCell>
                  <TableCell className="text-xs font-normal text-muted-foreground">{ui("إجمالي الفارق للصفوف القابلة للمقارنة فقط")}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 shadow-md">
              <div className="min-w-0 flex-1 basis-48 text-sm" aria-live="polite">
                <strong>{ui("قيم معدّلة")} · {edited}</strong>
                {invalid && <p role="alert" className="text-destructive">{ui("أدخل أعداداً صحيحة من 0 إلى 2147483647. لا تترك كمية محفوظة فارغة.")}</p>}
                {batch.error && <p role="alert" className="break-words text-destructive">{batch.error.message}</p>}
              </div>
              {!!edited && <Button type="button" variant="outline" disabled={saving} onClick={() => {
                setDraft({});
                batch.reset();
                void comparison.refetch();
              }}><RotateCcw />{ui("تراجع عن التعديلات")}</Button>}
              <Button type="button" disabled={saving || !edited || invalid || comparison.isFetching || comparison.isError}
                onClick={() => batch.mutate()}>
                <Save />{batch.isPending ? ui("جارٍ الحفظ…") : ui("حفظ القيم")}
              </Button>
            </div>
          )}
          </>
        ) : <p role="status" className="text-sm text-muted-foreground">{ui("لم تُسجّل كميات لهذا الموقع والتاريخ.")}</p>)}
      </CardContent>
    </Card>
  );
}
