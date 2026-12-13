import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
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

export function ProjectCtrComparison({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const [site, setSite] = useState("");
  const [date, setDate] = useState(todayInBaghdad);
  const [override, setOverride] = useState(false);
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
  const rows = comparison.data?.filter(row => row.ctr_qty !== null || row.engineer_qty !== null || row.actual_qty !== null) ?? [];
  const difference = (actual: number | null, target: number | null) =>
    actual === null || target === null ? "—" : actual - target;
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!save.isPending) save.mutate(new FormData(event.currentTarget));
  };
  return (
    <Card dir={direction()}>
      <CardHeader><CardTitle>{ui("مقارنة CTR")}</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <WorkshopSitePicker label={ui("المشروع / الموقع")} emptyLabel={ui("اختر مشروعاً")} sites={sites.data ?? []} value={site} onChange={setSite} />
          <label className="flex flex-col gap-2 text-sm">{ui("تاريخ التشغيل")}
            <Input type="date" value={date} onChange={event => setDate(event.target.value)} required />
          </label>
        </div>
        {sites.isError && <div role="alert">{ui("تعذر تحميل المشاريع")} <Button variant="outline" onClick={() => void sites.refetch()}>{ui("إعادة المحاولة")}</Button></div>}
        {canEdit && site && comparison.data && (
          <form key={site} onSubmit={onSubmit} className="rounded-lg border p-4">
            <fieldset disabled={save.isPending} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <legend className="px-1 font-medium">{ui("دراسة كميات CTR")}</legend>
              <label className="flex flex-col gap-2 text-sm">{ui("التخصص")}
                <select name="specialty" required defaultValue="" className="h-9 rounded-md border bg-background px-2">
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
        )}
        {!site && <p className="text-sm text-muted-foreground">{ui("اختر مشروعاً لعرض المقارنة.")}</p>}
        {comparison.isFetching && <p role="status">{ui("جارٍ تحميل المقارنة…")}</p>}
        {comparison.isError && <div role="alert">{ui(formatErrorMessage(comparison.error, "تعذر تحميل المقارنة"))} <Button variant="outline" onClick={() => void comparison.refetch()}>{ui("إعادة المحاولة")}</Button></div>}
        {comparison.data && (rows.length ? (
          <Table>
            <TableHeader><TableRow>
              {["التخصص", "CTR Qty", "خطة المهندس", "التقارير اليومية", "الفارق عن CTR", "الفارق عن خطة المهندس", "الحالة"].map(heading => <TableHead key={heading}>{ui(heading)}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody showAllRows>
              {rows.map(row => {
                const status = ctrComparisonStatus(row);
                return <TableRow key={row.specialty_id ?? row.specialty}>
                  <TableCell>{row.specialty}{row.specialty_id === null && <p className="text-xs text-muted-foreground">{ui("غير مرتبط بدليل التخصصات")}</p>}</TableCell>
                  <TableCell>{row.ctr_qty ?? "—"}</TableCell>
                  <TableCell>{row.engineer_qty ?? "—"}</TableCell>
                  <TableCell>{row.actual_qty ?? "—"}</TableCell>
                  <TableCell>{difference(row.actual_qty, row.ctr_qty)}</TableCell>
                  <TableCell>{difference(row.actual_qty, row.engineer_qty)}</TableCell>
                  <TableCell className={status.exceedsCtr ? "font-semibold text-destructive" : undefined}>{status.statuses.map(label => ui(label)).join(" · ")}</TableCell>
                </TableRow>;
              })}
              <TableRow className="font-semibold">
                <TableCell>{ui("إجمالي الكميات المسجلة")}</TableCell>
                {(["ctr_qty", "engineer_qty", "actual_qty"] as const).map(field => <TableCell key={field}>{sumAvailableQuantities(rows, field) ?? "—"}</TableCell>)}
                <TableCell>{sumComparableDifference(rows, "ctr_qty") ?? "—"}</TableCell>
                <TableCell>{sumComparableDifference(rows, "engineer_qty") ?? "—"}</TableCell>
                <TableCell className="text-xs font-normal text-muted-foreground">{ui("إجمالي الفارق للصفوف القابلة للمقارنة فقط")}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        ) : <p role="status" className="text-sm text-muted-foreground">{ui("لم تُسجّل كميات لهذا الموقع والتاريخ.")}</p>)}
      </CardContent>
    </Card>
  );
}
