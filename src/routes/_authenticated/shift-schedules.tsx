import "@/components/operations-workspace.css";
import "@/components/team-workspace.css";
import { CalendarDays, Clock3, Moon, UsersRound, Check, Minus, Save } from "lucide-react";
import { ShiftPrint, shiftTime } from "@/components/OperationsSheet";
import { direction, ui } from "@/lib/ui-language";
import { formatErrorMessage } from "@/lib/error-message";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { loadAllRows } from "@/lib/monthly-report";

export const Route = createFileRoute("/_authenticated/shift-schedules")({
  head: () => ({ meta: [{ title: ui("جداول الورديات") }] }), component: ShiftSchedulesPage,
});
const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
function ShiftSchedulesPage() {
  const { isAdmin, isHR } = useAuth();
  const client = useQueryClient();
  const [targetType, setTargetType] = useState<"employee" | "department" | "all">("employee");
  const [employeeId, setEmployeeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [weekday, setWeekday] = useState("0");
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("16:00");
  const [grace, setGrace] = useState("0");
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 10));
  const employees = useQuery({ queryKey: ["shift-schedule-employees"], queryFn: async () => {
    const { data, error } = await supabase.from("employees").select("id, employee_no, full_name, department_id").eq("status", "active").order("full_name");
    if (error) throw error; return data ?? [];
  }, enabled: isAdmin || isHR });
  const departments = useQuery({ queryKey: ["shift-schedule-departments"], queryFn: async () => {
    const { data, error } = await supabase.from("departments").select("id, name").order("name");
    if (error) throw error; return data ?? [];
  }, enabled: isAdmin || isHR });
  const schedules = useQuery({ queryKey: ["employee-weekly-schedules"], queryFn: async () => {
    return await loadAllRows((from, to) => (supabase as any).from("employee_weekly_schedules")
      .select("id, employee_id, weekday, start_time, end_time, grace_minutes, effective_from, employees(full_name, employee_no)")
      .order("effective_from", { ascending: false }).order("weekday").range(from, to)) as any[];
  }, enabled: isAdmin || isHR });
  const save = async () => {
    const targetEmployees = targetType === "all"
      ? employees.data ?? []
      : targetType === "department"
        ? (employees.data ?? []).filter((employee) => employee.department_id === departmentId)
        : (employees.data ?? []).filter((employee) => employee.id === employeeId);
    if (targetType === "employee" && !employeeId) return toast.error(ui("اختر الموظف"));
    if (targetType === "department" && !departmentId) return toast.error(ui("اختر القسم"));
    if (!targetEmployees.length) return toast.error(ui("لا يوجد موظفون نشطون ضمن النطاق المحدد"));
    const days = weekday === "all" ? weekdays.map((_, index) => index) : [Number(weekday)];
    const rows = targetEmployees.flatMap((employee) => days.map((day) => ({
      employee_id: employee.id, weekday: day, start_time: start, end_time: end,
      grace_minutes: Number(grace), effective_from: from,
    })));
    const { error } = await (supabase as any).from("employee_weekly_schedules")
      .upsert(rows, { onConflict: "employee_id,weekday,effective_from" });
    if (error) return toast.error(ui(formatErrorMessage(error)));
    toast.success((ui("تم تطبيق الوردية على ") + (targetEmployees.length) + ui(" موظف · ") + (days.length) + ui(" يوم")));
    client.invalidateQueries({ queryKey: ["employee-weekly-schedules"] });
  };
  const removeMany = async (ids: string[]) => {
    if (!ids.length || !window.confirm((ui("حذف ") + (ids.length) + ui(" سجل وردية؟")))) return;
    for (let index = 0; index < ids.length; index += 500) {
      const { error } = await (supabase as any).from("employee_weekly_schedules").delete().in("id", ids.slice(index, index + 500));
      if (error) return toast.error(ui(formatErrorMessage(error)));
    }
    toast.success(ui("تم حذف الورديات المحددة"));
    await client.invalidateQueries({ queryKey: ["employee-weekly-schedules"] });
  };
  const groupedSchedules = (() => {
    const bySignature = new Map<string, any[]>();
    for (const item of schedules.data ?? []) {
      const key = [item.start_time, item.end_time, item.grace_minutes, item.effective_from].join("|");
      bySignature.set(key, [...(bySignature.get(key) ?? []), item]);
    }
    return [...bySignature.entries()].map(([key, items]) => {
      const employeeIds = [...new Set(items.map((item) => item.employee_id))].sort();
      const employeeSignature = employeeIds.join(",");
      const days = [...new Set(items.map((item) => item.weekday))].sort((a, b) => a - b);
      return { key: `${key}|${employeeSignature}`, items, days, employeeIds,
        employees: employeeIds.map((id) => items.find((item) => item.employee_id === id)).filter(Boolean) };
    });
  })();
  if (!isAdmin && !isHR) return <p className="p-8 text-center">{ui("هذه الصفحة مخصصة للإدارة والموارد البشرية.")}</p>;
  return <div dir={direction()} className="ops-workspace team-space shift-space">
    <header className="ops-heading"><div className="ops-title"><span className="ops-emblem"><CalendarDays aria-hidden /></span><div><h1>{ui("جداول الورديات الأسبوعية")}</h1><p>{ui("حدد وقت بداية ونهاية دوام كل موظف لكل يوم. تُستخدم أوقات الوردية لحساب التأخير.")}</p></div></div></header>
    <Card className="team-panel"><CardHeader><CardTitle className="ops-caption"><Clock3 />{ui("إضافة أو تعديل وردية")}</CardTitle></CardHeader><CardContent className="shift-fields">
      <div className="shift-scope"><Label>{ui("نطاق التطبيق")}<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={targetType} onChange={(e) => setTargetType(e.target.value as typeof targetType)}><option value="employee">{ui("موظف واحد")}</option><option value="department">{ui("قسم كامل")}</option><option value="all">{ui("جميع الموظفين النشطين")}</option></select></Label>
      {targetType === "employee" && <Label>{ui("الموظف")}<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}><option value="">{ui("اختر موظفاً")}</option>{(employees.data ?? []).map((employee) => <option key={employee.id} value={employee.id}>{employee.employee_no} — {employee.full_name}</option>)}</select></Label>}
      {targetType === "department" && <Label>{ui("القسم")}<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}><option value="">{ui("اختر القسم")}</option>{(departments.data ?? []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></Label>}
      <Label>{ui("اليوم")}<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={weekday} onChange={(e) => setWeekday(e.target.value)}><option value="all">{ui("جميع الأيام")}</option>{weekdays.map((day, i) => <option key={day} value={i}>{ui(day)}</option>)}</select></Label></div>
      <div className="shift-times"><Label>{ui("بداية الدوام")}<Input type="time" dir="ltr" value={start} onChange={(e) => setStart(e.target.value)} /></Label><Label>{ui("نهاية الدوام")}<Input type="time" dir="ltr" value={end} onChange={(e) => setEnd(e.target.value)} /></Label>
      <Label>{ui("سماح التأخير بالدقائق")}<Input type="number" min="0" max="240" value={grace} onChange={(e) => setGrace(e.target.value)} /></Label><Label>{ui("ساري من تاريخ")}<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Label></div>
      <div className="shift-submit"><span className="shift-range"><Clock3 aria-hidden /><bdi dir="ltr">{start || "—"} – {end || "—"}</bdi>{start && end && end < start && <span className="night-tag"><Moon />{ui("خروج في اليوم التالي")}</span>}</span><Button onClick={() => void save()}><Save />{ui("حفظ الوردية")}</Button></div>
    </CardContent></Card>
    <Card className="team-panel"><CardHeader className="team-bar"><CardTitle className="ops-caption"><CalendarDays />{ui("الورديات المسجلة")}{schedules.isSuccess && <span className="ops-pill">{groupedSchedules.length}</span>}</CardTitle><div className="shift-actions">{groupedSchedules.length > 1 && <ShiftPrint groups={groupedSchedules} days={weekdays}/>}<Button variant="outline" className="shift-remove" size="sm" disabled={!schedules.data?.length} onClick={() => void removeMany((schedules.data ?? []).map((item: any) => item.id))}>{ui("حذف جميع الورديات")}</Button></div></CardHeader><CardContent className="space-y-3">
      {groupedSchedules.map((group) => <section key={group.key} className="shift-group"><div className="team-bar"><div className="min-w-0"><h3 className="shift-range"><Clock3 aria-hidden />{ui("وردية ")}<bdi dir="ltr">{shiftTime(group.items[0].start_time)} – {shiftTime(group.items[0].end_time)}</bdi>
        {group.items[0].end_time < group.items[0].start_time && <span className="night-tag"><Moon />{ui("خروج في اليوم التالي")}</span>}</h3><div className="shift-meta"><span><UsersRound />{group.employees.length}{ui(" موظف")}</span><span>{ui("سماح ")}{group.items[0].grace_minutes}{ui(" د")}</span><span>{ui("سارية من ")}<bdi>{group.items[0].effective_from}</bdi></span></div></div><div className="shift-actions"><ShiftPrint groups={[group]} days={weekdays}/><Button variant="outline" className="shift-remove" size="sm" onClick={() => void removeMany(group.items.map((item: any) => item.id))}>{ui("حذف المجموعة")}</Button></div></div>
        <ul className="shift-days" aria-label={ui("أيام المجموعة")}>{weekdays.map((day,index) => <li key={day} data-scheduled={group.days.includes(index)}>{group.days.includes(index) ? <Check aria-hidden /> : <Minus aria-hidden />}<span className="sr-only">{group.days.includes(index) ? ui("مجدول") : ui("غير مجدول")} </span>{ui(day)}</li>)}</ul>
        <details className="mt-3 border-t pt-3"><summary className="cursor-pointer text-sm font-medium text-primary">{ui("عرض الموظفين")}</summary><ul className="mt-2 grid gap-2 sm:grid-cols-2">{group.employees.map((item: any) => <li key={item.employee_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-3 text-sm"><span>{item.employees?.employee_no} — {item.employees?.full_name}
          <span className="mt-2 flex flex-wrap gap-1">
            {group.items.filter(row => row.employee_id === item.employee_id).map(row =>
              <small key={row.id} className="rounded-full border border-primary/30 bg-primary/5 px-2 py-0.5 font-semibold text-primary">{ui(weekdays[row.weekday])}</small>
            )}
          </span>
        </span><Button variant="ghost" size="sm" onClick={() => void removeMany(group.items.filter((row: any) => row.employee_id === item.employee_id).map((row: any) => row.id))}>{ui("حذف الموظف")}</Button></li>)}</ul></details>
      </section>)}
      {schedules.isError ? <p role="alert">{ui("تعذر تحميل الورديات")} <Button variant="outline" onClick={()=>void schedules.refetch()}>{ui("إعادة المحاولة")}</Button></p>
        : schedules.isLoading ? <p role="status">{ui("جارٍ تحميل الورديات…")}</p>
        : !groupedSchedules.length && <p className="team-empty">{ui("لا توجد ورديات مسجلة.")}</p>}
    </CardContent></Card>
  </div>;
}
