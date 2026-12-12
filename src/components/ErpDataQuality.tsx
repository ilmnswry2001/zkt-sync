import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { formatErrorMessage } from "@/lib/error-message";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { direction, ui } from "@/lib/ui-language";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { iraqiWageProposals, iraqiWageSource } from "@/lib/iraqi-wage-reference";
import { normalizeWageTitle } from "@/lib/employee-pay-type";

type EmployeeIssue = { id: string; full_name: string; employee_no: string; position: string | null };
type WageIssue = { id: string; name: string; issue: "missing" | "currency" | "zero" | "incomplete"; affected: number };
type Action = { mode: "employee"; issue: EmployeeIssue } | { mode: "wage" | "people"; issue: WageIssue };

const gapLabel = { missing: "لا يوجد سجل أجر", currency: "عملة مختلفة", zero: "صفر مسجّل في الوحدتين", incomplete: "قيمة ناقصة أو غير صالحة" };
const pageSize = 50;

async function rpc<T>(name: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return data as unknown as T;
}

export function ErpDataQuality({ userId }: { userId: string }) {
  const [kind, setKind] = useState<"employee" | "wage">("employee");
  const [page, setPage] = useState(0);
  const [action, setAction] = useState<Action>();
  const issues = useQuery({
    queryKey: ["erp-quality", userId, kind, page],
    queryFn: () => rpc<(EmployeeIssue | WageIssue)[]>("read_erp_quality", { p_kind: kind, p_offset: page * pageSize }),
  });
  return <Card dir={direction()}>
    <CardHeader><CardTitle>{ui("جودة البيانات")}</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["employee", "wage"] as const).map(value => <Button key={value} variant={kind === value ? "default" : "outline"}
          onClick={() => { setKind(value); setPage(0); }}>{ui(value === "employee" ? "تخصصات الموظفين" : "فجوات الأجور")}</Button>)}
      </div>
      {issues.isPending ? <p role="status">{ui("جارٍ تحميل النتائج…")}</p> : issues.isError
        ? <p role="alert">{ui(formatErrorMessage(issues.error, "تعذر تحميل المراجعة"))}</p>
        : issues.data.length ? <ul className="divide-y rounded-lg border">{issues.data.slice(0, pageSize).map(issue => (
          <li key={issue.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
            {"position" in issue ? <>
              <div><p className="font-semibold">{issue.full_name} · <bdi>{issue.employee_no}</bdi></p>
                <p className="text-sm text-muted-foreground">{issue.position?.trim() ? ui("تخصص غير مطابق للدليل") + " · " + issue.position : ui("التخصص غير مدخل")}</p></div>
              <Button size="sm" variant="outline" onClick={() => setAction({ mode: "employee", issue })}>{ui("تصحيح التخصص")}</Button>
            </> : <>
              <div><p className="font-semibold">{issue.name}</p><p className="text-sm text-muted-foreground">{ui(gapLabel[issue.issue])} · {issue.affected} {ui("موظف")}</p></div>
              <div className="flex flex-wrap gap-2">
                {!!issue.affected && <Button size="sm" variant="ghost" onClick={() => setAction({ mode: "people", issue })}>{ui("عرض الأسماء")}</Button>}
                {issue.issue === "missing" && <Button size="sm" variant="outline" onClick={() => setAction({ mode: "wage", issue })}>{ui("إدخال أجر واعتماده")}</Button>}
              </div>
            </>}
          </li>
        ))}</ul> : <p>{ui("لا توجد نتائج مطابقة.")}</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(n => n - 1)}>{ui("السابق")}</Button>
        <Button size="sm" variant="outline" disabled={(issues.data?.length ?? 0) <= pageSize} onClick={() => setPage(n => n + 1)}>{ui("التالي")}</Button>
      </div>
      {action && <QualityAction action={action} userId={userId} onClose={() => setAction(undefined)} />}
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-semibold">{ui("المقترحات المرجعية للأجور")}</summary>
        <WageReference />
      </details>
    </CardContent>
  </Card>;
}

function WageReference() {
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const matching = iraqiWageProposals.filter(row => `${row.title} ${row.department}`.toLowerCase().includes(term.trim().toLowerCase()));
  const displayed = matching.slice(page * 15, page * 15 + 15);
  return <div className="mt-3 space-y-3">
    <p className="text-sm text-muted-foreground">{ui("مرجع تقريبي منخفض الثقة لدور بعينه. لا يغيّر مبالغ الرواتب أو التكاليف.")} <a className="text-primary underline" href={iraqiWageSource.url} target="_blank" rel="noreferrer">{iraqiWageSource.title}</a></p>
    <Input type="search" aria-label={ui("بحث في التخصصات المرجعية")} value={term} onChange={event => { setTerm(event.target.value); setPage(0); }} />
    <ul className="divide-y rounded border">{displayed.map(row => <li key={row.row} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
      <div><p className="font-semibold">{row.title}</p><p className="text-muted-foreground"><bdi>{row.department}</bdi></p></div>
      <p>{row.daily === null ? ui("غير مقدّر · يحتاج مراجعة") : `${row.daily.toLocaleString("ar-IQ")} ${ui("د.ع لكل يوم عمل")}`}</p>
    </li>)}</ul>
    {!displayed.length && <p>{ui("لا توجد نتائج مطابقة.")}</p>}
    <div className="flex gap-2">
      <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(n => n - 1)}>{ui("السابق")}</Button>
      <Button size="sm" variant="outline" disabled={matching.length <= (page + 1) * 15} onClick={() => setPage(n => n + 1)}>{ui("التالي")}</Button>
    </div>
  </div>;
}

function QualityAction({ action, userId, onClose }: { action: Action; userId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [term, setTerm] = useState("");
  const [specialty, setSpecialty] = useState<{ id: string; name: string }>();
  const [page, setPage] = useState(0);
  const [daily, setDaily] = useState("");
  const search = useDirectorySearch(term);
  const choices = useQuery({
    queryKey: ["quality-specialties", search.term],
    enabled: action.mode === "employee" && !specialty && search.valid && !search.waiting,
    queryFn: async () => {
      const { data, error } = await supabase.from("report_catalog_items").select("id,name")
        .eq("kind", "worker_specialty").eq("is_archived", false)
        .ilike("name", "%" + search.term.replace(/[%_\\]/g, " ") + "%").order("name").limit(20);
      if (error) throw error;
      return data;
    },
  });
  const people = useQuery({
    queryKey: ["quality-affected-employees", userId, action.issue.id, page],
    enabled: action.mode === "people",
    queryFn: () => rpc<{ id: string; full_name: string; employee_no: string }[]>("read_erp_quality_specialty_employees", { p_specialty: action.issue.id, p_offset: page * pageSize }),
  });
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const effective = String(form.get("effective"));
      if (action.mode === "employee" && specialty) {
        return rpc("fix_erp_quality_employee", { p_employee: action.issue.id, p_expected_position: action.issue.position, p_specialty: specialty.id, p_effective: effective });
      }
      if (action.mode === "wage") {
        return rpc("add_erp_quality_wage", {
          p_specialty: action.issue.id, p_daily: Number(form.get("daily")), p_monthly: Number(form.get("monthly")),
          p_effective: effective, p_reason: String(form.get("reason")).trim(),
        });
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["erp-quality", userId] });
      await qc.invalidateQueries({ queryKey: ["wage-rates"] });
      toast.success(ui("تم حفظ التصحيح وإعادة فحص السجل"));
      onClose();
    },
    onError: error => toast.error(ui(formatErrorMessage(error))),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!save.isPending) save.mutate(new FormData(event.currentTarget));
  };
  const title = action.mode === "employee" ? action.issue.full_name : action.issue.name;
  const matches = action.mode === "wage" ? iraqiWageProposals.filter(row => row.title === action.issue.name) : [];
  const reference = matches.length === 1 ? matches[0] : undefined;
  const normalizedTitle = normalizeWageTitle(title);
  const similar = action.mode === "wage" && !reference && normalizedTitle
    ? iraqiWageProposals.filter(row => normalizeWageTitle(row.title) === normalizedTitle)
    : [];
  return <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
    <DialogContent dir={direction()} className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{title}</DialogTitle>
        <DialogDescription>{ui(action.mode === "people" ? "الموظفون النشطون المطابقون لهذا التخصص." : "يُسجّل التصحيح بتاريخ اليوم في بغداد. تستخدم عمليات إعادة الحساب السجل الحالي.")}</DialogDescription></DialogHeader>
      {action.mode === "people" ? <>
        {people.isPending ? <p role="status">{ui("جارٍ تحميل الأسماء…")}</p> : people.isError
          ? <p role="alert">{ui("تعذر تحميل الأسماء")}</p>
          : <ul className="divide-y">{people.data.slice(0, pageSize).map(person => <li key={person.id} className="py-2">{person.full_name} · <bdi>{person.employee_no}</bdi></li>)}</ul>}
        <div className="flex gap-2"><Button size="sm" disabled={!page} onClick={() => setPage(n => n - 1)}>{ui("السابق")}</Button>
          <Button size="sm" disabled={(people.data?.length ?? 0) <= pageSize} onClick={() => setPage(n => n + 1)}>{ui("التالي")}</Button></div>
      </> : <form className="space-y-4" onSubmit={submit}>
        {action.mode === "employee" ? <>
          <label className="flex flex-col gap-2">{ui("التخصص من الدليل")}
            <Input value={specialty?.name ?? term} onChange={event => { setSpecialty(undefined); setTerm(event.target.value); }} />
          </label>
          {!specialty && choices.data?.map(item => <Button key={item.id} className="me-2 mb-1" type="button" variant="outline" onClick={() => setSpecialty(item)}>{item.name}</Button>)}
        </> : <>
          {reference?.daily != null ? <div className="rounded-md border p-3 text-sm">
            <p>{ui("اقتراح البصرة، د.ع لكل يوم عمل")} · {reference.daily.toLocaleString("ar-IQ")}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDaily(String(reference.daily))}>{ui("نسخ إلى مسودة الإدخال")}</Button>
          </div> : <p className="text-sm text-muted-foreground">{ui("لا يوجد اقتراح مطابق صالح. راجع الأسماء المشابهة يدوياً.")}</p>}
          {!!similar.length && <ul className="rounded-md border p-3 text-sm">
            {similar.map(row => <li key={row.row}>{row.title} · <bdi>{row.department}</bdi></li>)}
          </ul>}
          <label className="flex flex-col gap-2">{ui("دينار لكل يوم عمل")}<Input name="daily" type="number" min={0} step="0.01" value={daily} onChange={event => setDaily(event.target.value)} required /></label>
          <label className="flex flex-col gap-2">{ui("دينار لكل شهر")}<Input name="monthly" type="number" min={0} step="0.01" required /></label>
          <label className="flex flex-col gap-2">{ui("سبب اعتماد الأجر")}<Input name="reason" minLength={3} maxLength={500} required /></label>
        </>}
        <label className="flex flex-col gap-2">{ui("تاريخ السريان")}<Input type="date" name="effective" value={todayInBaghdad()} readOnly /></label>
        <Button disabled={save.isPending || (action.mode === "employee" && !specialty)}>{ui(action.mode === "wage" ? "اعتماد الأجر الفعلي" : "حفظ التصحيح")}</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}
